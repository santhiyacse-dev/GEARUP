/* POST /api/auth/register  create a CUSTOMER account (owner accounts are made only with: npm run create-admin)
   POST /api/auth/login     sign in
   GET  /api/auth/me        who am I */
const express = require('express');
const bcrypt = require('bcryptjs');
const { sign, requireAuth, loginLimiter } = require('../auth');
const { passwordProblem, loginProblem, hashPassword } = require('../admins');

/* a real hash to compare against when the account doesn't exist, so a wrong name takes as long as a wrong password
   (otherwise the response time would tell an attacker which names have accounts) */
const DUMMY_HASH = hashPassword('not-a-real-password-0');
const WRONG = 'Wrong name/email or password. Please try again.';

module.exports = db => {
  const r = express.Router();
  const findLogin = db.prepare('SELECT * FROM users WHERE login = ?');
  const insert = db.prepare('INSERT INTO users (name, login, email, password_hash, is_admin) VALUES (?, ?, ?, ?, 0)');
  const addProfile = db.prepare('INSERT INTO profiles (user_id, data) VALUES (?, ?)');
  const byId = db.prepare('SELECT id, name, email, is_admin, created_at FROM users WHERE id = ?');

  const out = u => ({ id: u.id, name: u.name, email: u.email || null, admin: !!u.is_admin });
  const body = req => (req.body && typeof req.body === 'object' ? req.body : {});

  r.post('/register', loginLimiter, (req, res) => {
    const b = body(req);
    const login = String(b.login || b.email || '').trim();
    const password = typeof b.password === 'string' ? b.password : '';
    const bad = loginProblem(login) || passwordProblem(password, { login });
    if (bad) return res.status(400).json({ error: bad });
    const key = login.toLowerCase();
    if (findLogin.get(key)) return res.status(409).json({ error: 'An account with that name or email already exists. Please sign in.', code: 'TAKEN' });
    const email = key.includes('@') ? key : null;
    const name = String(b.displayName || (email ? login.split('@')[0] : login)).trim().slice(0, 60) || 'Customer';
    const info = insert.run(name, key, email, hashPassword(password));   // always a customer: is_admin = 0
    const id = Number(info.lastInsertRowid);
    addProfile.run(id, JSON.stringify({ name, email: email || '' }));
    const user = byId.get(id);
    require('../order-sync').copyUserSoon(db, id, 0);   // Step 8: the new customer is in MongoDB too (password only as a hash)
    res.status(201).json({ token: sign(user), user: out(user) });
  });

  r.post('/login', loginLimiter, (req, res) => {
    const b = body(req);
    const login = String(b.login || b.email || '').trim().toLowerCase();
    const password = typeof b.password === 'string' ? b.password : '';
    if (!login || !password) return res.status(400).json({ error: 'Please enter your name or email and your password.' });
    if (login.length > 80 || password.length > 200) return res.status(401).json({ error: WRONG });
    const u = findLogin.get(login);
    /* the same answer for "no such account" and "wrong password" */
    const ok = bcrypt.compareSync(password, u ? u.password_hash : DUMMY_HASH);
    if (!u || !ok) return res.status(401).json({ error: WRONG });
    res.json({ token: sign(u), user: out(u) });
  });

  r.get('/me', requireAuth, (req, res) => {
    const u = byId.get(req.user.id);
    if (!u) return res.status(404).json({ error: 'Account not found.' });
    res.json({ user: out(u) });
  });

  return r;
};
