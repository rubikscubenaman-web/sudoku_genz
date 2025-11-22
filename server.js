const express = require('express');
const fs = require('fs');
const path = require('path');
const bodyParser = require('body-parser');
const bcrypt = require('bcryptjs');

const app = express();
const PORT = 3000;
const USERS_FILE = path.join(__dirname, 'users.json');

app.use(bodyParser.json());
app.use(express.static(__dirname));

function loadUsers() {
    if (!fs.existsSync(USERS_FILE)) return {};
    const data = fs.readFileSync(USERS_FILE);
    return JSON.parse(data);
}
function saveUsers(users) {
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
}

// Register
app.post('/register', (req, res) => {
    const { email, password } = req.body;
    const users = loadUsers();
    if (users[email]) return res.status(400).json({ error: 'User already exists' });
    const hash = bcrypt.hashSync(password, 10);
    users[email] = { password: hash, progress: null };
    saveUsers(users);
    res.json({ message: 'Registered successfully' });
});

// Login
app.post('/login', (req, res) => {
    const { email, password } = req.body;
    const users = loadUsers();
    if (!users[email]) return res.status(400).json({ error: 'User not found' });
    if (!bcrypt.compareSync(password, users[email].password)) return res.status(400).json({ error: 'Incorrect password' });
    res.json({ message: 'Login success', progress: users[email].progress });
});

// Save progress
app.post('/save', (req,res) => {
    const { email, progress } = req.body;
    const users = loadUsers();
    if (!users[email]) return res.status(400).json({ error: 'User not found' });
    users[email].progress = progress;
    saveUsers(users);
    res.json({ message: 'Progress saved' });
});

app.listen(PORT, ()=>console.log(`Server running at http://localhost:${PORT}`));
