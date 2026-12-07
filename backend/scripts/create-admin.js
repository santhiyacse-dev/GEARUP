/* Create the shop owner's (admin) account from the terminal. The website can never do this.

     npm run create-admin                       asks for the sign-in name/email and a password (typed hidden)
     npm run create-admin -- --promote          give an existing account owner rights and a new password
     npm run create-admin -- --list             show the owner accounts
     npm run create-admin -- --remove <login>   take owner rights away (never the last owner)

   The password is never shown on screen, never saved in a file, and only its bcrypt hash goes into the database. */
const readline = require('node:readline');
const { openDb } = require('../src/db');
const A = require('../src/admins');

const args = process.argv.slice(2);
const db = openDb();

/* ask a question; hidden = true shows nothing while typing (for passwords).
   Typed lines wait in "typed" until a question takes them, so answers piped in all at once are not lost. */
const typed = [], waiting = [];
let rl, ended = false;
function ask(question, hidden) {
  return new Promise((resolve, reject) => {
    if (!rl) {
      rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: !!process.stdin.isTTY });
      rl.on('line', l => { const w = waiting.shift(); if (w) w.ok(l); else typed.push(l); });
      rl.on('close', () => { ended = true; while (waiting.length) waiting.shift().no(new Error('No answer was typed.')); });
    }
    process.stdout.write(question);
    const tty = process.stdin.isTTY;
    if (hidden && tty) rl._writeToOutput = s => { if (s.includes('\n') || s.includes('\r')) rl.output.write('\n'); };
    const ok = answer => { if (tty) rl._writeToOutput = s => rl.output.write(s); else process.stdout.write('\n'); resolve(answer); };
    if (typed.length) ok(typed.shift());
    else if (ended) reject(new Error('No answer was typed.'));
    else waiting.push({ ok, no: reject });
  });
}

async function main() {
  if (args.includes('--list')) {
    const list = A.listAdmins(db);
    console.log(list.length ? 'Owner accounts:\n' + list.map(a => `  ${a.login}  (${a.name}, created ${a.created_at})`).join('\n') : 'There are no owner accounts yet. Run: npm run create-admin');
    return;
  }
  const r = args.indexOf('--remove');
  if (r >= 0) { A.removeAdmin(db, args[r + 1]); console.log(`Owner rights removed from "${args[r + 1]}".`); return; }

  const promote = args.includes('--promote');
  console.log(promote ? 'Give an existing account owner rights.' : 'Create the GEARUP owner (admin) account.');
  const login = (await ask('Sign-in name or email: ')).trim();
  const bad = A.loginProblem(login);
  if (bad) throw new Error(bad);
  const name = promote ? '' : (await ask('Display name (press Enter to use the sign-in name): ')).trim();
  console.log('Password rules: at least 12 characters, with letters and numbers.');
  const password = await ask('Password (hidden): ', true);
  const pwBad = A.passwordProblem(password, { login, owner: true });
  if (pwBad) throw new Error(pwBad);
  if ((await ask('Type the password again (hidden): ', true)) !== password) throw new Error('The two passwords are different. Nothing was saved.');
  const res = A.createAdmin(db, { login, name, password, promote });
  console.log(res.created ? `Done. Owner account "${res.login}" created. Sign in with it on the website, then open Store reports.`
                          : `Done. "${res.login}" is now an owner, with the new password.`);
}

main()
  .catch(e => { console.error('Not saved: ' + e.message); process.exitCode = 1; })
  .finally(() => { if (rl) rl.close(); db.close(); });
