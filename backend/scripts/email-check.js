/* Sends ONE test e-mail to OWNER_EMAIL with the SMTP settings in backend/.env:   npm run email:check
   Shows whether new-order e-mails will work. Never prints the password; the address is shown partly hidden. */
const { mailConfig, masked } = require('../src/notify');
const { scrub } = require('../src/mongo');

(async () => {
  const cfg = mailConfig();
  if (!cfg.enabled) { console.log('✖ ' + cfg.why + '\n  See "Owner e-mails" in backend/README.md.'); process.exitCode = 1; return; }
  console.log(`Sending a test e-mail through ${cfg.host}:${cfg.port} to ${masked(cfg.to)} …`);
  const t = require('nodemailer').createTransport({ host: cfg.host, port: cfg.port, secure: cfg.secure, auth: cfg.user ? { user: cfg.user, pass: cfg.pass } : undefined, connectionTimeout: 15000 });
  try {
    await t.verify();
    const info = await t.sendMail({ from: cfg.from, to: cfg.to, subject: 'GEARUP: test e-mail (new-order notifications work)', text: 'This is a test from your Veera Gearup shop. New orders and confirmed online payments will be e-mailed to this address.' });
    console.log(`✔ Sent (server answer: ${scrub(String(info.response || 'OK')).slice(0, 80)}). Check the inbox of ${masked(cfg.to)}, and the spam folder.`);
  } catch (e) {
    const why = scrub(String(e.response || e.message));
    console.log('✖ Could not send: ' + why);
    if (/535|Username and Password not accepted|Invalid login|BadCredentials/i.test(why)) console.log('  The user name or password was refused. For Gmail, SMTP_PASS must be a 16-letter App password, not your Gmail password.');
    process.exitCode = 1;
  }
})();
