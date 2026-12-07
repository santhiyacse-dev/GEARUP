/* MongoDB collections (Step 3: database migration).

   Every record keeps the SAME id it has in the SQLite database (backend/data/veera.db),
   so links between records stay correct:
     products   _id = product id (1, 2, ... 198, admin products from 1001)
     users      _id = user id;   profile, addresses, cart and wishlist are stored inside the user
     orders     _id = order number ("VG-123456");  userId -> users._id,  items[].productId -> products._id
                plus delivery: status, courier, trackingNumber and history (every status change with date and time)
     reviews    _id = review id;  productId -> products._id,  userId -> users._id
     payments   _id = Razorpay payment id ("pay_..."); orderId -> orders._id (Step 6, test mode)
     migrations one record per migration run (when, what was copied, the counts)

   Because the ids are kept, running the migration again updates the same records instead of making copies. */
const { mongoose } = require('./mongo');
const { Schema } = mongoose;

const opts = { versionKey: false, strict: true };

const Product = new Schema({
  _id: Number,
  name: { type: String, required: true },
  brand: { type: String, default: '' },
  cat: { type: String, required: true },          // main category, e.g. "Cricket"
  sub: { type: String, required: true },          // sub-category, e.g. "Cricket Bats"
  sport: { type: String, default: '' },
  d: { type: String, default: 'gen' },            // product type: picks the drawing and the options
  c: { type: String, default: null },             // drawing colour
  price: { type: Number, required: true, min: 1 },
  was: { type: Number, default: null },           // MRP (price before discount)
  rate: { type: Number, default: 0 },
  rev: { type: Number, default: 0 },
  info: { type: String, default: '' },            // description
  tag: { type: String, default: null },
  stock: { type: Number, default: null, min: 0 }, // null = not tracked
  active: { type: Boolean, default: true },       // false = removed from the store (kept for old orders)
  images: { small: String, large: String },       // photo paths, when the product has photos
  catalogBase: { price: Number, was: Number, json: String },   // internal: last values filled from catalog-data.js
  updatedAt: { type: String, default: null }
}, { ...opts, collection: 'products' });

const User = new Schema({
  _id: Number,
  name: { type: String, required: true },
  login: { type: String, required: true, unique: true },   // lower-case name or email used to sign in
  email: { type: String, default: null },
  passwordHash: { type: String, required: true },           // bcrypt hash, never the password itself
  isAdmin: { type: Boolean, default: false },
  createdAt: String,
  profile: { type: Schema.Types.Mixed, default: {} },
  addresses: [{ _id: false, id: String, pos: Number, data: Schema.Types.Mixed }],
  cart: [{ _id: false, key: String, qty: Number }],
  wishlist: [{ _id: false, productId: Number, addedAt: String }]
}, { ...opts, collection: 'users', minimize: false });

const Order = new Schema({
  _id: String,                                     // "VG-123456"
  userId: { type: Number, required: true, index: true },
  createdAt: { type: String, required: true },
  sub: Number, ship: Number, total: Number,
  address: { type: Schema.Types.Mixed, default: null },
  payment: { type: Schema.Types.Mixed, required: true },
  cancelled: { type: Schema.Types.Mixed, default: null },
  rating: { type: Schema.Types.Mixed, default: null },
  status: { type: String, default: null },        // Pending, Confirmed, Processing, Shipped, Out for Delivery, Delivered, Cancelled
  courier: { type: String, default: null },        // e.g. "Delhivery"
  trackingNumber: { type: String, default: null },
  checkoutKey: { type: String, default: null },   // one key per checkout: the same key never makes a second order
  items: [{ _id: false, productId: Number, qty: Number, price: Number, opt: Schema.Types.Mixed }],
  history: [{ _id: false, status: String, at: String, by: String, note: String }]   // every status change, with date and time
}, { ...opts, collection: 'orders', minimize: false });

Order.index({ userId: 1, checkoutKey: 1 }, { unique: true, partialFilterExpression: { checkoutKey: { $type: 'string' } } });

const Review = new Schema({
  _id: Number,
  productId: { type: Number, required: true, index: true },
  userId: { type: Number, required: true },
  stars: { type: Number, min: 1, max: 5, required: true },
  comment: { type: String, default: '' },
  createdAt: String
}, { ...opts, collection: 'reviews' });
Review.index({ productId: 1, userId: 1 }, { unique: true });

/* Step 6: one record per Razorpay payment attempt (successful, failed or duplicate). TEST MODE.
   Never holds card numbers, CVV, UPI PINs, e-mail or phone: only what is needed to prove and trace the payment. */
const Payment = new Schema({
  _id: String,                                     // Razorpay payment id, "pay_..."
  orderId: { type: String, required: true, index: true },   // -> orders._id ("VG-12345678")
  userId: { type: Number, required: true },        // -> users._id (the customer who owns the order)
  razorpayOrderId: { type: String, default: null, index: true },
  amount: Number,                                  // rupees
  currency: String,
  status: String,                                  // Razorpay's status: created, authorized, captured, failed, refunded
  method: { type: String, default: null },         // upi, card, netbanking, wallet ...
  outcome: String,                                 // what the shop did: paid, failed, duplicate-refund-needed, wrong-amount-not-paid ...
  error: { type: Schema.Types.Mixed, default: null },   // Razorpay's error code and description for failed payments
  checkedBy: [String],                             // checkout (signature + API), webhook (signed), status-check (API)
  events: [{ _id: false, id: String, type: String, at: String }],   // webhook events received (de-duplicated by id)
  testMode: { type: Boolean, default: true },
  createdAt: String,
  updatedAt: String
}, { ...opts, collection: 'payments', minimize: false });

/* Step 7: owner notifications. One per event: _id = "<type>:<order number>", so the same event can never make two. */
const Notification = new Schema({
  _id: String,                                     // "new-order:VG-12345678" or "paid:VG-12345678"
  type: { type: String, required: true },          // new-order | paid
  orderId: { type: String, required: true, index: true },
  title: String,
  body: String,
  createdAt: String,
  seenAt: { type: String, default: null },         // when the owner opened it in the dashboard
  email: { status: String, at: String, error: String, tries: Number }   // sent | failed | off (not set up) | sending
}, { ...opts, collection: 'notifications', minimize: false });

const Migration = new Schema({
  at: { type: Date, default: Date.now },
  source: String,
  backup: String,
  counts: Schema.Types.Mixed,
  ok: Boolean
}, { ...opts, collection: 'migrations' });

const model = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);
module.exports = {
  Product: model('Product', Product),
  User: model('User', User),
  Order: model('Order', Order),
  Review: model('Review', Review),
  Payment: model('Payment', Payment),
  Notification: model('Notification', Notification),
  Migration: model('Migration', Migration)
};
