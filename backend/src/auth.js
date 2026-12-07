/* Sign-in tokens (JWT) and the middleware that checks them. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');

/* use JWT_SECRET from .env; otherwise make one random secret and keep it in data/ so tokens survive restarts */
function loadSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const file = path.join(__dirname, '..', 'data', '.jwt-secret');
  try { return fs.readFileSync(file, 'utf8').trim(); } catch {}
  const s = crypto.randomBytes(48).toString('hex');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, s, { mode: 0o600 });
  return s;
}
const SECRET = loadSecret();
const EXPIRES = process.env.TOKEN_EXPIRES || '7d';

const sign = user => jwt.sign({ sub: user.id, name: user.name, admin: !!user.is_admin }, SECRET, { expiresIn: EXPIRES });

function requireAuth(req, res, next) {
  const h = req.get('authorization') || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Please sign in first.' });
  try {
    const p = jwt.verify(token, SECRET);
    req.user = { id: p.sub, name: p.name, admin: p.admin };
    next();
  } catch {
    res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
  }
}

/* the signed-in user if a valid token was sent, otherwise null (for pages anyone may see) */
function userFrom(req) {
  const h = req.get('authorization') || '';
  if (!h.startsWith('Bearer ')) return null;
  try { const p = jwt.verify(h.slice(7), SECRET); return { id: p.sub, name: p.name, admin: p.admin }; } catch { return null; }
}

/* owner check: read the database on every request (not just the sign-in token),
   so taking away someone's owner rights works at once, even if their token is still valid */
let DB = null;
const useDb = db => { DB = db; };
function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    const u = DB && DB.prepare('SELECT is_admin FROM users WHERE id = ?').get(req.user.id);
    if (!u || !u.is_admin) return res.status(403).json({ error: 'Store reports are for the shop owner only.' });
    req.user.admin = true;
    next();
  });
}

/* limit on FAILED sign-in and sign-up attempts, kept in memory for 15 minutes:
   - 10 failures for one account name (stops someone guessing one person's password)
   - 30 failures from one internet address (stops someone trying many names)
   Successful sign-ins don't count, so real customers are never locked out by their own use. */
const WINDOW = 15 * 60 * 1000, PER_ACCOUNT = 10, PER_ADDRESS = 30;
const fails = new Map();
const recent = (key, now) => (fails.get(key) || []).filter(t => now - t < WINDOW);
function loginLimiter(req, res, next) {
  const now = Date.now();
  const who = String((req.body && (req.body.login || req.body.email)) || '').trim().toLowerCase().slice(0, 80);
  const keys = ['ip:' + req.ip, 'acct:' + who];
  if (recent(keys[0], now).length >= PER_ADDRESS || (who && recent(keys[1], now).length >= PER_ACCOUNT)) {
    return res.status(429).json({ error: 'Too many failed attempts. Please wait 15 minutes and try again.' });
  }
  res.on('finish', () => {
    if (res.statusCode < 400 || res.statusCode === 429) return;
    for (const k of keys) { const t = recent(k, Date.now()); t.push(Date.now()); fails.set(k, t); }
    if (fails.size > 10000) for (const [k] of fails) { if (!recent(k, Date.now()).length) fails.delete(k); }   // keep memory small
  });
  next();
}

module.exports = { sign, requireAuth, requireAdmin, loginLimiter, userFrom, useDb };
