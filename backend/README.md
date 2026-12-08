# Veera Gearup – Node.js backend

The backend for the Veera Gearup sports shop. It does three jobs:

- **Accounts:** sign up and sign in, with passwords stored hashed (bcrypt) and a sign-in token (JWT).
- **Saves each shopper's data** in a SQLite database: cart, wishlist, profile, delivery addresses, and orders (including cancellations and ratings).
- **Serves the website** (the HTML pages and images in the folder above) and a JSON API at `/api`.

## Run it

You need Node.js 22.13 or newer. Run these commands inside the `backend` folder:

```
npm install      (first time only)
npm start
```

Then open **http://localhost:3000**. You can also double-click `start.bat` in the website folder.

New customers choose **Create an account** on the sign-in page. Passwords need at least 8 characters, with letters and numbers.
Once signed in, your cart, wishlist, profile, addresses and orders are saved on the server. Sign in again later, or in
another browser, and they come back.

If you open the HTML files straight from disk instead of through the server, the site still works as before. In that
mode it saves to the browser only.

## Commands

| Command | What it does |
|---|---|
| `npm start` | Start the server |
| `npm run dev` | Start the server and restart it whenever you change a file |
| `npm test` | Run the API tests against a temporary in-memory database |
| `npm run db:check` | Test the MongoDB Atlas connection: checks MONGODB_URI for mistakes, then pings, writes, reads and deletes one test document. Never prints the password |
| `npm run db:migrate` | Step 3: back up SQLite to `data/backups/`, then copy products, customers, orders and reviews to MongoDB (same ids, one transaction, safe to run again: no duplicates) and compare every record. Add `-- --dry-run` to only back up and check |
| `npm run delivery:check` | Step 4: run the complete delivery flow (order → Confirmed → Processing → Shipped with courier and tracking → Out for Delivery → Delivered) against MongoDB Atlas, in a separate test database that is emptied afterwards |
| `npm run checkout:check` | Step 5: run a real checkout against MongoDB Atlas (cart → server price check → two "Place order" clicks at once → exactly one Pending, unpaid order in MongoDB, shown in My orders), in a separate test database that is emptied afterwards |
| `npm run payment:check` | Step 6: check your Razorpay TEST keys with the real Razorpay test API (creates a test payment order), show that wrong signatures are refused, and that a correctly signed webhook marks the order Paid and saves the payment record in MongoDB (separate test database, emptied afterwards; no money moves). Add `-- --order VG-12345678` to see a real order's payment in MongoDB next to what Razorpay says (read-only) |
| `npm run dashboard:check` | Steps 7 and 8: against MongoDB Atlas (separate test database, emptied afterwards), a customer orders twice with the same click → exactly one owner notification and one e-mail (caught by a small mail server inside the check, nothing is really sent), dashboard numbers and order search read from MongoDB, delivery to Delivered, a stock change saved in MongoDB |
| `npm run email:check` | Sends ONE test e-mail to `OWNER_EMAIL` with your SMTP settings, to prove new-order e-mails will arrive. Never prints the password |
| `npm run layout:check` | Opens every page in a hidden Google Chrome at desktop (1280px) and mobile (390px) width on a temporary shop: no script errors, no sideways scrolling, no broken images; then uses the owner dashboard (alerts, filters, notifications). Prints where the screenshots are. Add `-- <folder>` to choose the folder |
| `npm run db:verify-site` | Check that the website's product pages, lists, search and categories give identical answers with the products in MongoDB. Add `-- --serve` for a preview shop on http://localhost:3001 using MongoDB products |
| `npm run pages:check` | Checks the app as GitHub Pages hosts it (files in a `/GEARUP/` folder, no backend): installable, service worker scope, every page, offline. Add `-- https://santhiyacse-dev.github.io/GEARUP/` to check the live site (it only opens pages) |
| `npm run pwa:check` | Checks the GEARUP app (PWA) like Chrome on Android: manifest, icons, "Install app" offered, service worker, offline page, and that `/api` is never answered from a copy. Uses a temporary shop on port 3123 |
| `npm run products:add` | Shows the approved rows of `backend/catalog-drafts/new-products.csv` and any problems (changes nothing). Add `-- --apply` to add them to `catalog-data.js` (backup in `backend/catalog-backup/`). See "New products" below |
| `npm run images:fetch` | Finds an HD photo on Pixabay (or Pexels) for every product that has none and downloads it into `backend/image-staging/` for review (the website does not change). Add `-- --ids 4,302` or `-- --ids 350-412` for only some products. See "Product photos" below |
| `npm run images:apply` | Puts the reviewed photos on the website (`images/products/`); photos it replaces are copied to `backend/image-backup/` first |
| `npm run create-admin` | Create the shop owner's account (the only way to get one). Add `-- --list` to see owners, `-- --promote` to make an existing account an owner, `-- --remove <login>` to take owner rights away |

## Settings (optional)

Copy `.env.example` to `.env` and change the values you need:

| Setting | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | Port the server listens on |
| `HOST` | `127.0.0.1` | Use `0.0.0.0` to open the shop from other devices on your Wi-Fi |
| `JWT_SECRET` | random, saved in `data/.jwt-secret` | Secret used to sign sign-in tokens |
| `TOKEN_EXPIRES` | `7d` | How long a sign-in lasts |
| `MONGODB_URI` | empty | MongoDB Atlas connection string (secret: keep it only in `.env`) |
| `MONGODB_DB` | `veera_gearup` | Database name inside the Atlas cluster |
| `DB_FILE` | `data/veera.db` | Where the database is stored |
| `RAZORPAY_KEY_ID` | empty | Razorpay **test** key id (`rzp_test_…`). A live key (`rzp_live_…`) is refused and online payment stays off |
| `RAZORPAY_KEY_SECRET` | empty | Razorpay test key secret (secret: only in `.env`, never sent to the browser) |
| `RAZORPAY_WEBHOOK_SECRET` | empty | The secret you typed when adding the webhook in the Razorpay Dashboard (not the key secret) |
| `SMTP_HOST` | empty | Mail server for owner e-mails, e.g. `smtp.gmail.com`. Empty = e-mail off (the dashboard alerts still work) |
| `SMTP_PORT` | `587` | `465` for Gmail (secure connection), `587` for most others |
| `SMTP_USER` | empty | The e-mail account that sends the messages |
| `SMTP_PASS` | empty | Its password; for Gmail an **App password** (secret: only in `.env`) |
| `OWNER_EMAIL` | empty | Where new-order e-mails go |
| `SHOP_URL` | `http://localhost:PORT` | Address used for the "Open the dashboard" link in e-mails |
| `PIXABAY_API_KEY` | empty | Free Pixabay key, used only by `npm run images:fetch` (secret: only in `.env`, never sent to the browser). Used first when set |
| `PEXELS_API_KEY` | empty | Free Pexels key, the other photo source for `npm run images:fetch` (secret: only in `.env`) |
| `IMAGES_SOURCE` | empty | `pixabay` or `pexels` to choose the photo source when both keys are set |

## Mobile app (PWA)

The shop can be installed on a phone like an app ("GEARUP", orange ball icon, opens full screen without the browser bar).
Files in the website folder: `manifest.json` (name, icons, start page, standalone mode), `service-worker.js` (service worker,
registered by `api.js`), `offline.html`, `icons/`. Online everything comes from the server as before. Offline, pages
opened before still show, others show `offline.html`, and `/api` (sign-in, prices, stock, cart, orders, payments) is
never answered from a copy, so nothing can be ordered or shown as paid offline.

Try it on your computer: open http://localhost:3000 in Chrome or Edge → the install icon in the address bar.
On an Android phone it needs **https://** (browsers allow apps only on https or on localhost), so for phones:
1. Put the shop online on a host with HTTPS (e.g. Render, Railway, a VPS with Let's Encrypt), with the same
   `backend/.env` settings entered in the host's settings page (never upload `.env` itself).
2. In MongoDB Atlas → Network Access, allow the host's address.
3. Set `SHOP_URL=https://<your address>` and set the Razorpay webhook to that address.
4. Open the address in Chrome on Android → menu → **Install app** (or the install banner).
On GitHub Pages (https://santhiyacse-dev.github.io/GEARUP/) the same files work as they are: every path in
`manifest.json` and `service-worker.js` is relative, so the app stays inside `/GEARUP/`. GitHub Pages has no Node.js
backend, so there the shop runs its offline demo (no real accounts, orders or payments).
After changing `service-worker.js`, raise `VERSION` at its top so installed apps drop old copies.

## Product photos

Every page shows product photos in the same 10:7 frame. A photo is two files: `images/products/p<id>-1100.jpg`
(1100 × 770, product page) and `p<id>-600.jpg` (600 × 420, lists and phones). A product without them shows a drawing.

To add photos from Pixabay (free licence, no payment, photographer and page kept in `images/products/credits.json`):
1. Sign up at pixabay.com, then open https://pixabay.com/api/docs/ while signed in: your key is shown in the
   "Parameters" table (next to `key`). Copy it.
2. Open `backend/.env` in your editor and add a line `PIXABAY_API_KEY=` with the key pasted after it (no quotes). Save.
   Never paste the key into a chat, a web page or GitHub.
3. `npm run images:fetch -- --ids 350-412` (only those products; without `--ids`, every product without a photo).
   It downloads the photos and cuts them from the centre to exactly 1100 × 770 and 600 × 420 (in a hidden Chrome or
   Edge, nothing stretched) into `backend/image-staging/`. Pixabay allows 100 searches a minute; if it stops, wait and
   run the same command again.
   (Pexels works the same way with `PEXELS_API_KEY` from pexels.com/api.)
4. Open `backend/image-staging/review.html` in a browser. For a wrong photo, write a better one's number (or new search
   words) in `backend/image-staging/picks.json`, e.g. `{"302": 3, "56": {"q": "gym bag", "i": 0}}`, and run step 3 again.
5. `npm run images:apply`. The photos are live at once (refresh the page; no restart needed).

Without any key, `IMAGES_SOURCE=commons` uses **Wikimedia Commons** (no sign-up). Only photos whose licence allows shop
use are taken (CC0, public domain, CC BY, CC BY-SA; never "NC" or "ND"). CC BY / BY-SA require a credit, so the product
page shows "Photo: author · licence · Wikimedia Commons" under the main photo, read from `credits.json`.
In Git Bash: `IMAGES_SOURCE=commons node scripts/product-images.js fetch --ids 350,351`.

Stock photos show the **kind** of product (a running shoe, a cricket bat), not the exact brand model. Reject any photo
with another brand's logo, a team or competition crest, a famous person's name, or a recognisable private person. For exact brand photos, use the pictures your supplier or the brand gives shops, or your own
photos: save them with the same two names and sizes.

## New products (marketplace)

New products are first written as a **draft** in `backend/catalog-drafts/new-products.csv` (opens in Excel). The draft
is not on the website. Each row is a real product with a **suggested** price.
1. Open the file. For each product you really sell: check the price against the brand's current MRP and your cost,
   type how many you have in `stock`, and type `yes` in `approve`. Leave `approve` empty for products you don't sell.
   An empty `stock` is added as 0, shown as "Out of stock" (nobody can order it until you set the real number).
2. `npm run products:add` lists what would be added and any problem. Nothing changes yet.
3. `npm run products:add -- --apply` adds them to `catalog-data.js` (only sports categories; old products, prices and
   ids are never changed; a backup is saved in `backend/catalog-backup/`). If any row has a problem, nothing is added.
4. Restart the server (`npm start`) so the shop database gets them, then `npm run db:migrate` to copy them to MongoDB.
5. Photos: `npm run images:fetch -- --ids 350-412`, review, `npm run images:apply` (see "Product photos").

### Coming Soon (show products before you sell them)

`npm run products:add -- --coming-soon --apply` adds **every** draft row (no `approve`, no stock needed) as a
**Coming Soon** preview: the product line in `catalog-data.js` ends with `,soon:true` and stock is 0. The shop shows it
with an orange "Coming Soon" label and a disabled "Coming Soon" button. It can never be bought: not added to the cart,
checkout blocked, and the server refuses the order even if stock is set by mistake. Coming Soon products are listed
after products you can buy. The dashboard shows them as "Coming soon", not as low stock.

The 63 products 350–412 are Coming Soon now. Their prices are **suggested** and unchecked.

To start selling one: check its price, delete `,soon:true` from its line in `catalog-data.js`, set `stock:` to the
real number, restart the server (`npm start`) and run `npm run db:migrate`.

## Owner e-mails (Step 7)

When an order is placed (and again when an online payment is confirmed by Razorpay) the owner gets one alert in the
dashboard (the **Alerts** bell, checked every 30 seconds) and one e-mail. Each order has one notification id
(`new-order:VG-…`), so pressing "Place order" twice, restarting the server or retrying never sends a second one. A
failed e-mail is retried every 5 minutes, at most 5 times; the dashboard shows "e-mail failed" so you know.

Gmail set-up (your Gmail password is never used or needed):
1. Turn on 2-Step Verification at myaccount.google.com → Security.
2. Open myaccount.google.com/apppasswords, type a name such as `GEARUP shop`, press **Create**, copy the 16 letters.
3. Open `backend/.env` in your editor and add (no quotes):
   ```
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=465
   SMTP_USER=<the Gmail address that sends>
   SMTP_PASS=<the 16-letter app password, without spaces>
   OWNER_EMAIL=<where you want the alerts>
   ```
4. Run `npm run email:check`, look in that inbox (and spam), then restart the server. It prints `E-mail: new-order e-mails go to …`.

## Razorpay test keys (Step 6, online payment in TEST MODE)

1. Sign in at dashboard.razorpay.com and switch the mode to **Test Mode** (menu ribbon at the top).
2. **Account & Settings → API Keys → Generate Key**. Copy the Key Id (starts with `rzp_test_`) and download the Key Secret.
3. Open `backend/.env` in your editor and fill in (no quotes, no spaces):
   ```
   RAZORPAY_KEY_ID=rzp_test_...
   RAZORPAY_KEY_SECRET=...
   RAZORPAY_WEBHOOK_SECRET=...   (any long random text you choose; type the same text in step 4)
   ```
4. Webhook (optional on your own computer, needed once the shop is online): **Account & Settings → Webhooks → + Add New
   Webhook**. URL: `https://<your-public-address>/api/payments/razorpay/webhook`. Secret: the same text as
   `RAZORPAY_WEBHOOK_SECRET`. Events: `payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`.
   Razorpay cannot reach `localhost`, so on your own computer payments are confirmed by the checkout page and by the
   status check instead; `npm run payment:check` tests the webhook code with your secret.
5. Restart the server. It prints `Razorpay: TEST MODE is on`. Then run `npm run payment:check`.

Test payments (no real money): UPI `success@razorpay` (succeeds) or `failure@razorpay` (fails); card
`4100 2800 0000 1007` (succeeds) or `4100 2800 0006 0003` (declined), any future expiry, any CVV. Razorpay's full list:
razorpay.com/docs/payments/payments/test-card-details/

## Folders

```
backend/
├── server.js              starts the server
├── src/
│   ├── app.js             Express app: API routes and website files
│   ├── db.js              SQLite tables (node:sqlite, built into Node)
│   ├── catalog.js         products from the database (first filled from ../store.js), search, filters, sorting
│   ├── orders.js          order status and stock rules shared by shoppers and admins
│   ├── checkout.js        checkout rules: server prices, stock, address, payment method (Step 5)
│   ├── payments.js        Razorpay test-mode payments: signatures, webhook, "mark as paid" rules (Step 6)
│   ├── notify.js          owner notifications: one per order, dashboard alerts and e-mail, retries (Step 7)
│   ├── auth.js            sign-in tokens, login rate limit
│   └── routes/
│       ├── auth.js        register, login, me
│       ├── products.js    products, categories, search suggestions, live catalogue script
│       ├── account.js     cart, wishlist, profile, addresses, orders
│       ├── payments.js    online payment routes and the Razorpay webhook (Step 6)
│       └── admin.js       admin dashboard: sales, products, stock, orders, order status
├── test/                  automatic tests (npm test): shop API, admin, checkout, delivery, payments, notifications
├── scripts/               the npm run … checks and tools listed under Commands
└── data/                  database file (created on first start)
```

There is one product list. The server loads the website's `store.js`, so names, prices, variants and the smart search
are always the same in the browser and on the server.

## API

Every route sends and receives JSON. Routes marked 🔒 need the header `Authorization: Bearer <token>`. You get the
token from the register and login routes.

### Accounts
| Method | Route | Body | Result |
|---|---|---|---|
| POST | `/api/auth/register` | `{login, password}` | `{token, user}`. Always a customer account. Password: 8+ characters with letters and numbers |
| POST | `/api/auth/login` | `{login, password}` | `{token, user}`. A wrong name and a wrong password get the same 401 answer |
| GET 🔒 | `/api/auth/me` | | `{user}` |

### Products (public)
| Method | Route | Notes |
|---|---|---|
| GET | `/api/products` | Query parameters: `q`, `category`, `sub`, `brand`, `size` (comma-separated lists), `minPrice`, `maxPrice`, `minRating`, `minDiscount`, `color`, `sort` (`low`, `high`, `pop`, `new`, `rate`, `disc`), `page`, `limit`. If the search words were misspelled, `correctedQuery` shows the corrected words |
| GET | `/api/products/:id` | One product, plus similar products |
| GET | `/api/categories` | 16 categories with their sub-categories and brands, with counts |
| GET | `/api/search/suggest?q=` | Suggestions while typing: matching categories and the top 6 products |

### Shopper data 🔒
| Method | Route | Body |
|---|---|---|
| GET | `/api/state` | Gets the cart, wishlist, orders, profile and addresses at once |
| GET / PUT | `/api/cart` | PUT `{items: {"productId~model~colour~design": qty}}` |
| POST | `/api/cart` | `{id, qty, opt: {m, c, d}}` |
| DELETE | `/api/cart/:key` | |
| GET / PUT | `/api/wishlist` | PUT `{ids: [1, 2]}` |
| POST | `/api/wishlist/:id` | Adds the product if it's not in the wishlist, removes it if it is |
| GET / PUT | `/api/profile` | `{name, email, phone, city, sport, shoe, ...}` |
| GET / PUT / POST | `/api/addresses` | PUT `{addresses: [...]}`; POST adds one address |
| DELETE | `/api/addresses/:id` | |
| GET | `/api/orders` | Order history, newest first, each with a `status` |
| POST | `/api/orders` | `{items: [{id, qty, opt}], address, payment: {method: "upi"/"card"/"net"/"cod"}, clearCart}` |
| POST | `/api/orders/:id/cancel` | `{reason}`. Only while Pending, Confirmed or Processing. An order paid online is cancelled by the shop (it refunds in the Razorpay Dashboard) |
| POST | `/api/orders/:id/rate` | `{stars: 1-5, comment}` |
| POST | `/api/payments/start` | `{orderId}` → `{keyId, razorpayOrderId, amount, currency}` for the customer's own unpaid online order |
| POST | `/api/payments/verify` | `{orderId, razorpay_order_id, razorpay_payment_id, razorpay_signature}`: signature checked with the key secret, then the payment is read from Razorpay; only a captured payment for the full amount marks the order paid |
| POST | `/api/payments/failed` | `{orderId, razorpay_payment_id}`: the failure is read from Razorpay and recorded; never marks paid |
| GET | `/api/payments/status/:orderId` | Asks Razorpay about the order's payments again |
| GET (public) | `/api/payments/config` | `{enabled, mode: "test"}`; never a key or secret |
| POST (Razorpay only) | `/api/payments/razorpay/webhook` | Checked with `RAZORPAY_WEBHOOK_SECRET` on the exact bytes received |

The server sets order prices and delivery charges from the catalogue. Any price sent by the browser is ignored.
Delivery is free from ₹2,999; below that it costs ₹99.

### Admin dashboard 🔒 (admin only)

Open **http://localhost:3000/dashboard.html** signed in as an admin. It has three tabs: Sales, Products & stock, and
Customer orders. Every figure comes from the database; nothing is generated.

| Method | Route | Body / result |
|---|---|---|
| GET | `/api/admin/stats` | `source` (MongoDB or SQLite), verified sales (online orders confirmed paid by Razorpay + cash orders delivered), not paid yet, new / pending / delivered orders, products (total, low, out of stock), revenue, customers, rating, sales by category, top products, last 30 days, orders by status, low stock |
| GET | `/api/admin/notifications` | `{unseen, newOrders, email: {enabled, to (partly hidden)}, items}` |
| POST | `/api/admin/notifications/seen` | `{all: true}` or `{ids: ["new-order:VG-…"]}` |
| GET | `/api/admin/meta` | Categories, product types, statuses and brands for the forms |
| GET | `/api/admin/products` | Every product, removed ones too, with stock and units sold |
| POST | `/api/admin/products` | `{name, cat, sub, brand, d, price, was, stock, tag, info}` adds a product |
| PUT | `/api/admin/products/:id` | Any of those fields; `{active: true}` restores a removed product |
| DELETE | `/api/admin/products/:id` | Removes it from the shop (kept for past orders) |
| GET | `/api/admin/orders` | Every customer's orders with customer name and item names (from MongoDB when connected). Filters: `status`, `payment=paid/unpaid/cod`, `from`, `to` (YYYY-MM-DD), `new=1`, `q` (order number, name, e-mail, phone) |
| PUT | `/api/admin/orders/:id/status` | `{status: "Processing" / "Shipped" / "Delivered" / "Cancelled"}`. Cancelling records a refund for paid orders and returns the stock |

Owner accounts are made only from the terminal: `npm run create-admin`. The website can never create one.

### Products, prices and stock

Products live in the `products` table. On first start it is filled from the 60 products in `../store.js`; after that
the admin dashboard changes it, and editing prices in `store.js` no longer changes them. Shop pages load
`/api/catalog.js` right after `store.js`, so new prices, stock, and added or removed products show everywhere.

Stock left empty (`null`) means it isn't tracked, so the product is always available. When it is tracked, placing an order
takes stock, cancelling gives it back, and an order for more than is left is refused (`409`, `code: "STOCK"`).

## Try it from PowerShell

```powershell
$r = Invoke-RestMethod -Method Post http://localhost:3000/api/auth/login -ContentType 'application/json' -Body '{"login":"Muthu","password":"secret12"}'
Invoke-RestMethod "http://localhost:3000/api/products?q=shoes&sort=low" | Select-Object -Expand products | Format-Table name, price, discount
Invoke-RestMethod http://localhost:3000/api/orders -Headers @{ Authorization = "Bearer $($r.token)" }
```
