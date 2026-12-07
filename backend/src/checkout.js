/* Checkout rules (Step 5). Everything about money and stock is decided HERE, on the server:
   - prices come from the product catalogue, never from the browser
   - quantities are checked, and each product's stock is checked across all lines (different sizes or colours)
   - the delivery address is checked field by field
   - Cash on delivery, or online payment with Razorpay (Step 6, test mode); no order is ever marked paid here */
const C = require('./catalog');

const STATES = ['Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand',
  'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim',
  'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands', 'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry'];

/* payment methods the checkout accepts right now */
const PAYMENTS = { cod: { label: 'Cash on delivery' } };
const ONLINE = ['upi', 'card', 'net'];

const MAX_QTY = 10, MAX_LINES = 30;
const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);

/* the delivery address: returns {address} or {error, field} */
function checkAddress(a) {
  if (!a || typeof a !== 'object') return { error: 'Please enter a delivery address.', field: 'name' };
  const x = {
    name: clip(a.name, 60), phone: clip(a.phone, 15).replace(/\D/g, ''), pin: clip(a.pin, 6), city: clip(a.city, 60),
    line1: clip(a.line1, 150), area: clip(a.area, 100), mark: clip(a.mark, 100), state: clip(a.state, 60),
    type: ['Home', 'Work', 'Other'].includes(a.type) ? a.type : 'Home'
  };
  if (a.id) x.id = clip(a.id, 40);
  if (x.name.length < 2 || !/\p{L}/u.test(x.name)) return { error: 'Please enter the full name (at least 2 letters).', field: 'name' };
  if (!/^[6-9]\d{9}$/.test(x.phone)) return { error: 'Mobile number must be 10 digits starting with 6, 7, 8 or 9.', field: 'phone' };
  if (!/^[1-9]\d{5}$/.test(x.pin)) return { error: 'Pincode must be 6 digits and cannot start with 0.', field: 'pin' };
  if (x.city.length < 2) return { error: 'Please enter the city or town.', field: 'city' };
  if (x.line1.length < 3) return { error: 'Please enter the house number and street.', field: 'line1' };
  if (!STATES.includes(x.state)) return { error: 'Please choose the state from the list.', field: 'state' };
  for (const k of ['area', 'mark']) if (!x[k]) delete x[k];
  return { address: x };
}

/* the items: [{id, qty, opt}] -> lines with the server's prices, the totals and any stock problems.
   Never uses a price, total or discount sent by the browser. */
function quote(items) {
  if (!Array.isArray(items) || !items.length) return { error: 'Your order has no items.' };
  if (items.length > MAX_LINES) return { error: `Too many different items in one order (most is ${MAX_LINES}).` };
  const lines = [], problems = [];
  for (const it of items) {
    const p = C.byId(it && it.id), qty = Number(it && it.qty);
    if (!p || p.retired) return { error: `A product in your cart (#${it && it.id}) is no longer sold. Please remove it.`, code: 'GONE', productId: it && it.id };
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) return { error: `Quantity must be 1 to ${MAX_QTY}.` };
    lines.push({ p, qty, opt: C.cleanOpt(p, it.opt) });
  }
  const perProduct = new Map();
  for (const l of lines) perProduct.set(l.p, (perProduct.get(l.p) || 0) + l.qty);
  for (const [p, qty] of perProduct) {
    const why = C.sellable(p, qty);
    if (why) problems.push({ productId: p.id, name: p.name, stock: C.stockOf(p), wanted: qty, message: why });
  }
  const sub = lines.reduce((s, l) => s + l.p.price * l.qty, 0);
  const mrp = lines.reduce((s, l) => s + (l.p.was || l.p.price) * l.qty, 0);
  const ship = sub >= C.FREE_SHIP ? 0 : C.SHIP_FEE;
  return {
    lines, perProduct, problems,
    view: {
      lines: lines.map(l => ({ id: l.p.id, name: l.p.name, qty: l.qty, opt: l.opt, price: l.p.price, mrp: l.p.was || l.p.price, lineTotal: l.p.price * l.qty, stock: C.stockOf(l.p) })),
      items: lines.reduce((s, l) => s + l.qty, 0), mrp, discount: mrp - sub, sub, ship, total: sub + ship, freeShippingFrom: C.FREE_SHIP,
      problems: problems.map(x => x.message), ok: problems.length === 0
    }
  };
}

/* the payment method: returns {payment} or {error}. Nothing is ever marked paid here:
   an online order starts "awaiting" payment and only src/payments.js marks it paid, after Razorpay confirms it (Step 6). */
function checkPayment(pay) {
  const method = pay && pay.method;
  if (ONLINE.includes(method)) {
    const P = require('./payments');
    const cfg = P.config();
    if (!cfg.enabled) return { error: 'Online payment (UPI, card, net banking) is not available right now. Please choose Cash on delivery.' };
    return { payment: { method: 'online', via: method, label: `${P.LABELS[method]} (Razorpay)`, paid: false, state: 'awaiting', mode: 'test' } };
  }
  if (!PAYMENTS[method]) return { error: 'Please choose a payment method.' };
  return { payment: { method, label: PAYMENTS[method].label, paid: false } };
}

/* the browser's one-time key for this checkout: the same key twice means the same order (no duplicates) */
const okKey = k => typeof k === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(k);

module.exports = { STATES, checkAddress, quote, checkPayment, okKey, MAX_QTY };
