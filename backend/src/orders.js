/* Order and delivery rules shared by the shopper routes (routes/account.js) and the admin routes (routes/admin.js).

   Delivery statuses, in order. A new order starts as Pending. Only the shop owner moves it forward
   (there is NO automatic change based on the order's age). Customers can cancel until the order is shipped;
   the owner can cancel until it is delivered. Every change is kept in the order's history with date and time. */

const FLOW = ['Pending', 'Confirmed', 'Processing', 'Shipped', 'Out for Delivery', 'Delivered'];
const STATUSES = [...FLOW, 'Cancelled'];
const CUSTOMER_CAN_CANCEL = ['Pending', 'Confirmed', 'Processing'];
const NEEDS_TRACKING = ['Shipped', 'Out for Delivery'];   // the customer needs a courier and tracking number from here on
const json = s => { try { return s == null ? null : JSON.parse(s); } catch { return null; } };

/* the order's status: Cancelled wins, otherwise the stored status (Pending until the owner changes it) */
const statusOf = o => (o.cancelled ? 'Cancelled' : (STATUSES.includes(o.status) ? o.status : 'Pending'));
/* customers cannot cancel an order they already paid online: the shop refunds it (Razorpay Dashboard), so they contact the shop */
const paidOnline = o => !!(o.payment && o.payment.method === 'online' && o.payment.paid);
const canCancel = o => CUSTOMER_CAN_CANCEL.includes(statusOf(o)) && !paidOnline(o);

const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const TRACKING_RE = /^[A-Za-z0-9-]{4,30}$/;

/* checks an owner's delivery update. Returns {error, code} or {change}.
   current = {status, courier, trackingNumber}; body = {status, courier, trackingNumber, note} */
function checkUpdate(current, body) {
  const to = String((body && body.status) || '');
  if (!STATUSES.includes(to)) return { code: 400, error: `Status must be one of: ${STATUSES.join(', ')}.` };
  const from = current.status;
  if (from === 'Cancelled') return { code: 409, error: 'This order was cancelled. A cancelled order cannot be changed.' };
  if (from === 'Delivered') return { code: 409, error: 'This order was delivered. A delivered order cannot be changed.' };
  const courier = body.courier === undefined ? current.courier : (clip(body.courier, 40) || null);
  const tracking = body.trackingNumber === undefined ? current.trackingNumber : (clip(body.trackingNumber, 30).toUpperCase() || null);
  if (courier && courier.length < 2) return { code: 400, error: 'Courier name is too short.' };
  if (tracking && !TRACKING_RE.test(tracking)) return { code: 400, error: 'Tracking number must be 4 to 30 letters, numbers or dashes.' };
  if (to !== 'Cancelled' && FLOW.indexOf(to) < FLOW.indexOf(from)) return { code: 409, error: `This order is already ${from}. It cannot go back to ${to}.` };
  if (NEEDS_TRACKING.includes(to) && (!courier || !tracking)) return { code: 400, error: `Please enter the courier name and tracking number before marking the order ${to}.` };
  const trackingChanged = courier !== current.courier || tracking !== current.trackingNumber;
  if (to === from && !trackingChanged) return { code: 400, error: `This order is already ${from}. Change the status, courier or tracking number.` };
  const note = clip(body.note, 200) || (to === from ? 'Tracking details updated' : '');
  return { change: { status: to, courier, trackingNumber: tracking, note } };
}

module.exports = db => {
  const items = db.prepare('SELECT product_id, qty, price, opt FROM order_items WHERE order_id = ? ORDER BY rowid');
  const events = db.prepare('SELECT status, at, actor, note FROM order_events WHERE order_id = ? ORDER BY at, id');
  const addEventSql = db.prepare('INSERT INTO order_events (order_id, status, at, actor, note) VALUES (?, ?, ?, ?, ?)');
  const stockDown = db.prepare('UPDATE products SET stock = stock - ?, updated_at = datetime(\'now\') WHERE id = ? AND stock IS NOT NULL AND stock >= ?');
  const stockLeft = db.prepare('SELECT stock FROM products WHERE id = ?');
  const stockUp = db.prepare('UPDATE products SET stock = stock + ?, updated_at = datetime(\'now\') WHERE id = ? AND stock IS NOT NULL');

  /* a database row -> the order object the website uses */
  function orderOut(row) {
    const o = {
      id: row.id, date: row.created_at, sub: row.sub, ship: row.ship, total: row.total,
      address: json(row.address), payment: json(row.payment),
      items: items.all(row.id).map(i => ({ id: i.product_id, qty: i.qty, price: i.price, opt: json(i.opt) || { m: 0, c: 0, d: 0 } }))
    };
    if (row.cancelled) o.cancelled = json(row.cancelled);
    if (row.rating) o.rating = json(row.rating);
    o.status = statusOf({ cancelled: o.cancelled, status: row.status });
    o.delivery = {
      courier: row.courier || null, trackingNumber: row.tracking || null,
      history: events.all(row.id).map(e => ({ status: e.status, at: e.at, by: e.actor, note: e.note }))
    };
    return o;
  }

  /* one line in the order's history */
  const addEvent = (orderId, status, at, by, note = '') => addEventSql.run(orderId, status, at, by, note);

  /* stock moves with orders: down when placed, back up when cancelled (only for products whose stock is tracked) */
  /* takes stock only if enough is left; otherwise throws code STOCK (inside tx() everything is undone). This also
     catches a product that sold out a moment ago, e.g. two customers buying the last one at the same time. */
  function takeStock(lines) {
    for (const l of lines) {
      if (stockDown.run(l.qty, l.id, l.qty).changes) continue;
      const row = stockLeft.get(l.id);
      if (row && row.stock !== null) throw Object.assign(new Error('Not enough stock'), { code: 'STOCK', productId: l.id, stock: row.stock });
    }
  }
  function returnStock(order) { for (const i of order.items) stockUp.run(i.qty, i.id); }

  return { orderOut, addEvent, takeStock, returnStock, statusOf, canCancel, checkUpdate, STATUSES, FLOW };
};
Object.assign(module.exports, { STATUSES, FLOW, CUSTOMER_CAN_CANCEL, NEEDS_TRACKING, statusOf, canCancel, paidOnline, checkUpdate, json });
