/* Veera Gearup backend. Start with:  npm start   then open http://localhost:3000 */
const { openDb } = require('./src/db');
const { createApp } = require('./src/app');
const { connectMongo, closeMongo } = require('./src/mongo');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';

const db = openDb();
const app = createApp(db);

/* MongoDB (being added step by step): connect if MONGODB_URI is set in .env.
   If it fails, the shop keeps running and the reason is printed. */
connectMongo().catch(e => console.error('MongoDB: could not connect:', e.message, '\n  Run "npm run db:check" in the backend folder for help.'));

const server = app.listen(PORT, HOST, () => {
  console.log(`Veera Gearup is running at http://localhost:${PORT}`);
  console.log(`API health check:       http://localhost:${PORT}/api/health`);
  /* Step 6: Razorpay, TEST MODE only (never prints a key or secret) */
  const pay = require('./src/payments').config();
  if (pay.enabled) console.log(`Razorpay: TEST MODE is on (online payment works with test cards and test UPI only).${pay.webhookSecret ? '' : ' Webhook secret not set: payments are still verified by the checkout page.'}`);
  else console.log(`Razorpay: online payment is OFF. ${pay.why}`);
  /* Step 7: owner e-mails (never prints the address in full or the password) */
  const N = require('./src/notify'), mail = N.mailConfig();
  console.log(mail.enabled ? `E-mail: new-order e-mails go to ${N.masked(mail.to)}.` : `E-mail: new-order e-mails are OFF. ${mail.why} Notifications still show in the dashboard.`);
  N(db).startRetries();
});

/* close the databases cleanly on Ctrl+C */
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { server.close(async () => { db.close(); await closeMongo(); process.exit(0); }); });
