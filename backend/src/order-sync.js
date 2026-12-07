/* Saves orders (with their delivery status, courier, tracking number and history) in MongoDB.

   The website still reads orders from SQLite (backend/data/veera.db) while the move to MongoDB happens
   step by step, so every order lives in both. The rules:

   saveFirst(db, id, apply)  for DELIVERY UPDATES (owner changes the status, customer cancels).
                             The updated order is saved in MongoDB FIRST. Only if MongoDB accepted it does the caller
                             change SQLite. If MongoDB is down, the update is refused (503) and nothing changes anywhere.
   copyAfter(db, id)         for new orders and ratings: SQLite first (stock is checked there), then a copy to MongoDB.
                             If MongoDB is down at that moment, the server says so in its log, and "npm run db:migrate"
                             copies the order later (no duplicates).

   When MONGODB_URI is not set (for example in "npm test"), orders are kept in SQLite only and the answer says so. */
const { mongoose, scrub } = require('./mongo');
const { orderDocs, userDocs, productDocs } = require('./migrate');

let testWriter = null;   // tests replace the MongoDB writer with a fake one
const configured = () => !!(testWriter || process.env.MONGODB_URI);
const connected = () => !!testWriter || mongoose.connection.readyState === 1;

async function mongoWrite(orders, users) {
  const M = require('./models');
  const ops = list => list.map(doc => ({ replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true } }));
  if (users.length) await M.User.bulkWrite(ops(users), { ordered: true });
  if (orders.length) await M.Order.bulkWrite(ops(orders), { ordered: true });
}
const write = (orders, users) => (testWriter || mongoWrite)(orders, users);

class MongoDown extends Error {
  constructor(why) {
    super('The delivery update could not be saved in MongoDB, so nothing was changed. Please try again in a minute.');
    this.status = 503; this.why = why;
  }
}

/* save the order as it WILL be after the change in MongoDB, before SQLite is changed */
async function saveFirst(db, orderId, apply) {
  if (!configured()) return { mongodb: false };
  if (!connected()) throw new MongoDown('not connected');
  const [doc] = orderDocs(db, [orderId]);
  apply(doc);
  try { await write([doc], userDocs(db, [doc.userId])); }
  catch (e) { throw new MongoDown(scrub(e.message)); }
  return { mongodb: true };
}

/* copy an order that SQLite already has */
async function copyAfter(db, orderId) {
  if (!configured()) return { mongodb: false };
  try {
    if (!connected()) throw new Error('not connected');
    const [doc] = orderDocs(db, [orderId]);
    await write([doc], userDocs(db, [doc.userId]));
    return { mongodb: true };
  } catch (e) {
    console.warn(`MongoDB: order ${orderId} was saved in SQLite but not copied to MongoDB yet (${scrub(e.message)}). Run "npm run db:migrate" to copy it.`);
    return { mongodb: false };
  }
}

/* a NEW order (Step 5 checkout): insert it in MongoDB. Throws if MongoDB did not save it, so the caller can undo the
   order in SQLite and tell the customer. insertOne fails if the order number already exists, so nothing is overwritten. */
async function createInMongo(db, orderId) {
  if (!configured()) return { mongodb: false };
  if (!connected()) throw new MongoDown('not connected');
  const [doc] = orderDocs(db, [orderId]);
  try {
    if (testWriter) await testWriter([doc], userDocs(db, [doc.userId]), 'create');
    else {
      const M = require('./models');
      await M.Order.init();                                     // makes sure the "one order per checkout key" index exists
      const [user] = userDocs(db, [doc.userId]);
      await M.User.replaceOne({ _id: user._id }, user, { upsert: true });
      await M.Order.create(doc);
    }
  } catch (e) {
    const err = new MongoDown(scrub(e.message));
    err.message = 'Your order could not be saved in our database, so it was NOT placed and nothing was taken from stock. Please try again in a minute.';
    throw err;
  }
  return { mongodb: true };
}

/* the customer's account (cart, wishlist, addresses, profile) is copied to MongoDB a moment after it changes */
const userTimers = new Map();
function copyUserSoon(db, userId, ms = 1500) {
  if (!configured()) return;
  clearTimeout(userTimers.get(userId));
  const t = setTimeout(async () => {
    userTimers.delete(userId);
    try {
      if (!connected()) throw new Error('not connected');
      const users = userDocs(db, [userId]);
      if (users.length) await write([], users);
    } catch (e) { console.warn(`MongoDB: customer #${userId}'s cart could not be copied yet (${scrub(e.message)}). It is copied again on the next change.`); }
  }, ms);
  t.unref?.();
  userTimers.set(userId, t);
}

/* Step 8: other records kept in MongoDB too (products after a stock or dashboard change, notifications).
   writeDocs replaces each record by its _id (inserting it if new), so writing twice never makes a duplicate. */
async function writeDocs(collection, docs) {
  if (!docs.length) return;
  if (testWriter) return testWriter([], [], collection, docs);
  if (!connected()) throw new Error('not connected');
  const M = require('./models');
  const model = { products: M.Product, notifications: M.Notification }[collection];
  await model.bulkWrite(docs.map(d => ({ replaceOne: { filter: { _id: d._id }, replacement: d, upsert: true } })), { ordered: true });
}
/* products whose stock changed (order placed or cancelled): copied right after; a failure is only logged */
async function copyProducts(db, ids) {
  if (!configured() || !ids.length) return { mongodb: false };
  try { await writeDocs('products', productDocs(db, ids)); return { mongodb: true }; }
  catch (e) { console.warn(`MongoDB: product stock for #${ids.join(', #')} not copied yet (${scrub(e.message)}). Run "npm run db:migrate" to copy it.`); return { mongodb: false }; }
}
/* a product changed by the owner: MongoDB must take it, or the caller undoes the change in SQLite */
async function saveProducts(db, ids) {
  if (!configured()) return { mongodb: false };
  try { await writeDocs('products', productDocs(db, ids)); return { mongodb: true }; }
  catch (e) { const err = new MongoDown(scrub(e.message)); err.message = 'The product could not be saved in MongoDB, so nothing was changed. Please try again in a minute.'; throw err; }
}

/* one update at a time per order, so two quick clicks cannot both pass the checks */
const busy = new Set();
async function oneAtATime(orderId, fn) {
  if (busy.has(orderId)) { const e = new Error('This order is being updated right now. Please try again.'); e.status = 409; throw e; }
  busy.add(orderId);
  try { return await fn(); } finally { busy.delete(orderId); }
}

module.exports = { saveFirst, copyAfter, createInMongo, copyUserSoon, oneAtATime, configured, connected, MongoDown, writeDocs, copyProducts, saveProducts, setTestWriter: fn => { testWriter = fn; } };
