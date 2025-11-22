/* script.js — Clean Minimal UI + features
   - account register/login (calls /register, /login)
   - generate puzzles (unique ensured by simple removal with check)
   - editable cells, pencil mode, candidate hints, row/col/block highlight
   - mistakes (user-set, ≤10), timer, save progress
   - number pad (mobile)
*/

/* ---------------- GLOBALS ---------------- */
let solutionGrid = null;
let puzzleGrid = null;
let mistakes = 0;
let mistakeLimit = 5;
let focused = null; // {r,c,el}
let pencilMode = false;
let timerId = null;
let timeLeft = 0;
let currentUserEmail = null;

/* ---------------- HELPERS ---------------- */
const $ = id => document.getElementById(id);
const createEl = (tag, props={}) => { const e = document.createElement(tag); Object.entries(props).forEach(([k,v])=>e.setAttribute(k,v)); return e; };

function deepCopy(grid){ return grid.map(r=>r.slice()); }
function shuffle(arr){ for(let i=arr.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [arr[i],arr[j]]=[arr[j],arr[i]]; } return arr; }

/* ---------- SUDOKU GENERATION & UNIQUE CHECK ---------- */
function createEmpty(){ return Array.from({length:9},()=>Array(9).fill(0)); }

function isValid(grid, r, c, v){
  for(let i=0;i<9;i++){ if(grid[r][i]===v || grid[i][c]===v) return false; }
  const sr = Math.floor(r/3)*3, sc = Math.floor(c/3)*3;
  for(let i=0;i<3;i++) for(let j=0;j<3;j++) if(grid[sr+i][sc+j]===v) return false;
  return true;
}

function fillGrid(grid){
  const nums=[1,2,3,4,5,6,7,8,9];
  function backtrack(pos=0){
    if(pos===81) return true;
    const r=Math.floor(pos/9), c=pos%9;
    if(grid[r][c]!==0) return backtrack(pos+1);
    const shuffled = shuffle(nums.slice());
    for(const n of shuffled){
      if(isValid(grid,r,c,n)){ grid[r][c]=n; if(backtrack(pos+1)) return true; grid[r][c]=0; }
    }
    return false;
  }
  backtrack(0);
}

/* solution counting (limit) for uniqueness */
function findEmpty(grid){
  for(let r=0;r<9;r++) for(let c=0;c<9;c++) if(grid[r][c]===0) return [r,c];
  return null;
}
function countSolutions(grid, limit=2){
  const pos = findEmpty(grid);
  if(!pos) return 1;
  const [r,c]=pos; let count=0;
  for(let n=1;n<=9;n++){
    if(isValid(grid,r,c,n)){
      grid[r][c]=n;
      count += countSolutions(grid, limit);
      grid[r][c]=0;
      if(count>=limit) return count;
    }
  }
  return count;
}

/* remove cells while verifying uniqueness */
function removeCellsUnique(full, difficulty){
  const map={easy:35,medium:45,hard:50,expert:55,impossible:60};
  let toRemove = map[difficulty] ?? 45;
  const positions=[];
  for(let r=0;r<9;r++) for(let c=0;c<9;c++) positions.push([r,c]);
  shuffle(positions);
  const puzzle = deepCopy(full);
  for(const [r,c] of positions){
    if(toRemove<=0) break;
    const saved = puzzle[r][c];
    puzzle[r][c]=0;
    const copy = deepCopy(puzzle);
    if(countSolutions(copy,2) !== 1) puzzle[r][c]=saved;
    else toRemove--;
  }
  return puzzle;
}

/* ---------------- UI BUILD ---------------- */
function buildBoard(){
  const board = $('sudoku-board');
  board.innerHTML = '';
  for(let r=0;r<9;r++){
    for(let c=0;c<9;c++){
      const input = document.createElement('input');
      input.type='text'; input.maxLength=1;
      input.dataset.r=r; input.dataset.c=c;
      // thicker box borders via classes
      if((c+1)%3===0) input.classList.add('cell-box-right');
      if(c%3===0) input.classList.add('cell-box-left');
      if((r+1)%3===0) input.classList.add('cell-box-bottom');
      if(r%3===0) input.classList.add('cell-box-top');

      input.addEventListener('focus', ()=>{ onFocusCell(r,c,input); });
      input.addEventListener('input', (e)=> onInputCell(r,c,e.target));
      input.addEventListener('keydown',(e)=> onKeyDown(r,c,e));

      board.appendChild(input);
    }
  }
}

/* render puzzle into inputs and lock given cells */
function renderPuzzle(){
  mistakes = 0; updateMistakeDisplay();
  const board = $('sudoku-board');
  for(let r=0;r<9;r++){
    for(let c=0;c<9;c++){
      const idx = r*9 + c;
      const input = board.children[idx];
      if(puzzleGrid[r][c] !== 0){
        input.value = puzzleGrid[r][c];
        input.classList.add('given'); input.disabled=true;
      } else {
        input.value = '';
        input.classList.remove('given','correct','wrong','highlight');
        input.disabled=false;
      }
    }
  }
}

/* ---------------- FOCUS, HIGHLIGHT, CANDIDATES ---------------- */
function clearAllHighlights(){
  document.querySelectorAll('#sudoku-board input').forEach(inp=>{
    inp.classList.remove('highlight');
  });
}
function highlightRCB(r,c){
  clearAllHighlights();
  const board = $('sudoku-board');
  for(let rr=0;rr<9;rr++) for(let cc=0;cc<9;cc++){
    const idx = rr*9+cc;
    const el = board.children[idx];
    if(rr===r || cc===c || (Math.floor(rr/3)===Math.floor(r/3) && Math.floor(cc/3)===Math.floor(c/3))){
      el.classList.add('highlight');
    }
  }
}

/* show candidates inside focused cell as placeholder style (simple) */
function showCandidates(r,c){
  const el = $('sudoku-board').children[r*9+c];
  if(!el || puzzleGrid[r][c]!==0) return;
  const used = new Set();
  for(let i=0;i<9;i++){
    const v1 = parseInt($(`sudoku-board`).children[r*9+i].value);
    const v2 = parseInt($(`sudoku-board`).children[i*9+c].value);
    if(Number.isInteger(v1)) used.add(v1);
    if(Number.isInteger(v2)) used.add(v2);
  }
  for(let rr=Math.floor(r/3)*3; rr<Math.floor(r/3)*3+3; rr++){
    for(let cc=Math.floor(c/3)*3; cc<Math.floor(c/3)*3+3; cc++){
      const v = parseInt($('sudoku-board').children[rr*9+cc].value);
      if(Number.isInteger(v)) used.add(v);
    }
  }
  // create candidate string
  const candidates = [];
  for(let n=1;n<=9;n++) if(!used.has(n) && isValid(currentGridState(), r, c, n)) candidates.push(n);
  el.placeholder = candidates.join('');
}

/* current grid state from inputs (partial) */
function currentGridState(){
  const g = createEmpty();
  const board = $('sudoku-board');
  for(let r=0;r<9;r++) for(let c=0;c<9;c++){
    const v = parseInt(board.children[r*9+c].value);
    g[r][c] = Number.isInteger(v) ? v : 0;
  }
  return g;
}

/* ---------------- INPUT HANDLERS ---------------- */
function onFocusCell(r,c,inputEl){
  focused = {r,c,el:inputEl};
  highlightRCB(r,c);
  showCandidates(r,c);
  // enable number pad highlight (mobile)
}
function onInputCell(r,c,inputEl){
  const raw = inputEl.value.trim();
  if(raw === '') { inputEl.classList.remove('correct','wrong'); return; }
  // pencil mode: toggles small notes in value (not perfect UX but usable)
  if($('pencilToggle').checked){
    // toggle single-digit note inside input (append/remove)
    const ch = raw[raw.length-1];
    if(!/^[1-9]$/.test(ch)){ inputEl.value = ''; return; }
    // maintain sorted unique digits
    const prev = inputEl.value.split('').filter(x=>/^[1-9]$/.test(x));
    if(prev.includes(ch)){
      inputEl.value = prev.filter(x=>x!==ch).sort().join('');
    } else {
      const arr = Array.from(new Set(prev.concat(ch))).sort();
      inputEl.value = arr.join('');
    }
    return;
  }

  // otherwise validate final single-digit
  if(!/^[1-9]$/.test(raw)){
    inputEl.value='';
    return;
  }
  const v = parseInt(raw);
  if(v === solutionGrid[r][c]){
    inputEl.classList.add('correct'); inputEl.classList.remove('wrong');
    // update puzzleGrid to allow win check
    puzzleGrid[r][c] = v;
    if(checkWin()){ $('status').innerText = 'Completed — you win!'; stopTimer(); lockInputs(true); }
  } else {
    inputEl.classList.add('wrong'); inputEl.classList.remove('correct');
    mistakes++; updateMistakeDisplay();
    if(mistakes >= mistakeLimit){
      $('status').innerText = 'Game over — mistakes limit';
      stopTimer(); lockInputs(true); alert('You reached the maximum allowed mistakes.');
    }
  }
}

/* keyboard shortcuts for convenience */
function onKeyDown(r,c,e){
  if(e.key === 'Backspace' || e.key === 'Delete'){ e.target.value=''; e.target.classList.remove('wrong','correct'); }
  if(/^([1-9])$/.test(e.key)){
    // letting input event handle logic
  }
}

/* lock/unlock editing of non-given cells */
function lockInputs(lock){
  const board = $('sudoku-board');
  for(let i=0;i<81;i++){
    const el = board.children[i];
    if(!el.classList.contains('given')) el.disabled = lock;
  }
}

/* ---------------- MISTAKES & TIMER ---------------- */
function updateMistakeDisplay(){ $('mistakeCount').innerText = `${mistakes} / ${mistakeLimit}`; }

function startTimer(){
  const mins = Math.max(0, parseInt($('timerInput').value || 0));
  timeLeft = mins * 60;
  if(timerId) clearInterval(timerId);
  timerId = setInterval(()=>{
    if(timeLeft <= 0){ clearInterval(timerId); $('status').innerText = 'Time up'; lockInputs(true); alert('Time is up'); return; }
    timeLeft--;
    const mm = String(Math.floor(timeLeft/60)).padStart(2,'0');
    const ss = String(timeLeft%60).padStart(2,'0');
    $('timeLeft').innerText = `${mm}:${ss}`;
  },1000);
}
function pauseTimer(){ if(timerId) clearInterval(timerId); }
function resetTimer(){ if(timerId) clearInterval(timerId); $('timeLeft').innerText='--:--'; }

/* ---------------- HINT / SOLVER ---------------- */
function giveHint(){
  for(let r=0;r<9;r++) for(let c=0;c<9;c++){
    if(puzzleGrid[r][c] === 0){
      puzzleGrid[r][c] = solutionGrid[r][c];
      renderPuzzle();
      return;
    }
  }
  alert('No empty cells');
}
function solveAll(){
  copyGrid(solutionGrid, puzzleGrid);
  renderPuzzle();
  $('status').innerText = 'Solved';
  lockInputs(true);
}

/* ---------------- UTILS ---------------- */
function copyGrid(src,dst){ for(let r=0;r<9;r++) for(let c=0;c<9;c++) dst[r][c]=src[r][c]; }
function checkWin(){
  for(let r=0;r<9;r++) for(let c=0;c<9;c++) if(puzzleGrid[r][c] !== solutionGrid[r][c]) return false;
  return true;
}

/* ---------------- NUM PAD (mobile) ---------------- */
function buildNumPad(){
  const pad = $('numPad'); pad.innerHTML='';
  for(let n=1;n<=9;n++){
    const btn = createEl('button'); btn.textContent = String(n);
    btn.className='btn';
    btn.addEventListener('click', ()=> {
      if(!focused) return;
      const {r,c,el} = focused;
      if($('pencilToggle').checked){
        // toggle note
        const prev = el.value.split('').filter(x=>/^[1-9]$/.test(x));
        const ch = String(n);
        if(prev.includes(ch)) el.value = prev.filter(x=>x!==ch).join('');
        else { prev.push(ch); el.value = prev.sort().join(''); }
      } else {
        el.value = String(n); onInputCell(r,c,el);
      }
    });
    pad.appendChild(btn);
  }
  // clear and ok buttons
  const clearBtn = createEl('button'); clearBtn.textContent='C'; clearBtn.className='btn ghost';
  clearBtn.addEventListener('click', ()=> { if(focused) focused.el.value=''; });
  pad.appendChild(clearBtn);
  const okBtn = createEl('button'); okBtn.textContent='OK'; okBtn.className='btn ghost';
  okBtn.addEventListener('click', ()=> { if(focused) focused.el.blur(); });
  pad.appendChild(okBtn);
}

/* ---------------- BUILD & HOOKS ---------------- */
function generateNew(difficulty){
  solutionGrid = createEmpty();
  fillGrid(solutionGrid);
  puzzleGrid = removeCellsUnique(solutionGrid, difficulty);
  buildBoard();
  renderPuzzle();
  buildNumPad();
  $('status').innerText = `Puzzle generated (${difficulty})`;
  mistakes = 0; mistakeLimit = Math.min(10, Math.max(1, parseInt($('mistakeLimit').value||5)));
  updateMistakeDisplay();
  resetTimer();
}

/* ---------------- AUTH (frontend) ---------------- */
$('registerBtn').addEventListener('click', async ()=>{
  const email = $('email').value.trim(); const password = $('password').value.trim();
  if(!email||!password) { $('authStatus').innerText = 'Enter email & password'; return; }
  const res = await fetch('/register', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({email,password})});
  const data = await res.json();
  $('authStatus').innerText = data.message || data.error;
});

$('loginBtn').addEventListener('click', async ()=>{
  const email = $('email').value.trim(); const password = $('password').value.trim();
  if(!email||!password) { $('authStatus').innerText = 'Enter email & password'; return; }
  const res = await fetch('/login', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({email,password})});
  const data = await res.json();
  if(data.error){ $('authStatus').innerText = data.error; return; }
  currentUserEmail = email;
  $('auth').style.display='none'; $('mainGame').style.display='block';
  if(data.progress){ loadProgress(data.progress); } else generateNew($('difficulty').value);
});

/* LOAD / SAVE progress endpoints */
$('saveProgressBtn').addEventListener('click', async ()=>{
  if(!currentUserEmail){ alert('Not logged in'); return; }
  const progress = { puzzleGrid, solutionGrid, mistakes, mistakeLimit };
  await fetch('/save', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ email: currentUserEmail, progress })});
  alert('Progress saved');
});
function loadProgress(progress){
  solutionGrid = progress.solutionGrid;
  puzzleGrid = progress.puzzleGrid;
  mistakes = progress.mistakes;
  mistakeLimit = progress.mistakeLimit;
  buildBoard(); renderPuzzle(); buildNumPad();
  $('status').innerText = 'Progress loaded';
}

/* BUTTON HOOKS */
$('generateBtn').addEventListener('click', ()=> generateNew($('difficulty').value));
$('hintBtn').addEventListener('click', giveHint);
$('solveBtn').addEventListener('click', solveAll);
$('eraseBtn').addEventListener('click', ()=> { if(focused) focused.el.value=''; });

$('startTimer').addEventListener('click', startTimer);
$('pauseTimer').addEventListener('click', pauseTimer);
$('resetTimer').addEventListener('click', resetTimer);

/* INIT */
window.addEventListener('load', ()=>{
  $('mistakeLimit').value = 5;
  buildBoard(); buildNumPad();
  // hide main until login; if you want to skip auth in dev, you can show mainGame
});
