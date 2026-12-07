/* Password rules and owner (admin) accounts.

   Owner accounts can ONLY be made from the terminal on the computer that runs the server:
       npm run create-admin
   The website itself can never create or promote an owner, so a stranger can't take over the shop
   by signing up with a name like "admin". */
const bcrypt = require('bcryptjs');

const COST = 12;   // bcrypt work factor: higher = slower to guess (about 0.2 s per check)

/* customers: 8+ characters with at least one letter and one number. Owners: 12+ characters. */
function passwordProblem(password, { login = '', owner = false } = {}) {
  const p = String(password || '');
  const min = owner ? 12 : 8;
  if (p.length < min) return `Password must be at least ${min} characters.`;
  if (p.length > 200) return 'Password is too long (200 characters at most).';
  if (!/[a-z]/i.test(p) || !/\d/.test(p)) return 'Password must contain at least one letter and one number.';
  if (login && p.toLowerCase().includes(String(login).toLowerCase().split('@')[0]) && String(login).length >= 3) return 'Password must not contain your name or email.';
  if (/^(password|qwerty|abc|letmein|welcome|admin|gearup|veera)/i.test(p)) return 'That password is too easy to guess. Please choose another.';
  return null;
}

const hashPassword = p => bcrypt.hashSync(String(p), COST);

/* a name or an email address used to sign in */
function loginProblem(login) {
  const l = String(login || '').trim();
  if (!l) return 'Please enter your name or email.';
  if (l.length < 3) return 'Name or email must be at least 3 characters.';
  if (l.length > 80) return 'Name or email is too long.';
  if (l.includes('@') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(l)) return 'That email address doesn’t look right.';
  if (!l.includes('@') && !/^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(l)) return 'Names may use letters, numbers, spaces, dots, dashes and underscores.';
  return null;
}

/* create an owner account, or (promote: true) give an existing account owner rights and a new password */
function createAdmin(db, { login, name, password, promote = false }) {
  const key = String(login || '').trim().toLowerCase();
  const bad = loginProblem(key) || passwordProblem(password, { login: key, owner: true });
  if (bad) throw new Error(bad);
  const existing = db.prepare('SELECT id, is_admin FROM users WHERE login = ?').get(key);
  if (existing) {
    if (!promote) throw new Error(`An account "${key}" already exists. Run again with --promote to make it an owner (its password will be replaced).`);
    db.prepare('UPDATE users SET is_admin = 1, password_hash = ? WHERE id = ?').run(hashPassword(password), existing.id);
    return { id: existing.id, login: key, created: false };
  }
  const email = key.includes('@') ? key : null;
  const display = String(name || (email ? key.split('@')[0] : key)).trim().slice(0, 60);
  const info = db.prepare('INSERT INTO users (name, login, email, password_hash, is_admin) VALUES (?, ?, ?, ?, 1)').run(display, key, email, hashPassword(password));
  const id = Number(info.lastInsertRowid);
  db.prepare('INSERT OR IGNORE INTO profiles (user_id, data) VALUES (?, ?)').run(id, JSON.stringify({ name: display, email: email || '' }));
  return { id, login: key, created: true };
}

const listAdmins = db => db.prepare('SELECT login, name, created_at FROM users WHERE is_admin = 1 ORDER BY id').all();

/* take owner rights away (the account stays as a normal customer). Refuses to remove the last owner. */
function removeAdmin(db, login) {
  const key = String(login || '').trim().toLowerCase();
  const u = db.prepare('SELECT id, is_admin FROM users WHERE login = ?').get(key);
  if (!u || !u.is_admin) throw new Error(`"${key}" is not an owner account.`);
  if (listAdmins(db).length <= 1) throw new Error('This is the only owner account, so it was kept. Create another owner first.');
  db.prepare('UPDATE users SET is_admin = 0 WHERE id = ?').run(u.id);
}

module.exports = { passwordProblem, loginProblem, hashPassword, createAdmin, listAdmins, removeAdmin, COST };
