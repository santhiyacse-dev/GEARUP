/* Adds the new products you approved in backend/catalog-drafts/new-products.csv to catalog-data.js.
     npm run products:add              shows what would be added and any problems (changes nothing)
     npm run products:add -- --apply   adds them (a backup of catalog-data.js is saved first)
     npm run products:add -- --coming-soon --apply   adds EVERY row as "Coming Soon" (approve and stock not needed):
                                       shown in the shop with its photo, stock 0, can never be ordered
   Only rows with "yes" in the approve column are used. Fill in "stock" with how many you really have; an empty stock
   is added as 0, which the shop shows as "Out of stock" (nobody can order it until you set real stock).
   Only sports categories are accepted. If any approved row has a problem, nothing is added.
   The server copies new catalogue products into the database the next time it starts. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..');
const CATALOG = process.env.CATALOG_FILE || path.join(ROOT, 'catalog-data.js');
const DRAFT = process.env.DRAFT_FILE || path.join(__dirname, '..', 'catalog-drafts', 'new-products.csv');
const BACKUP = process.env.CATALOG_BACKUP || path.join(__dirname, '..', 'catalog-backup');
const APPLY = process.argv.includes('--apply');
const SOON = process.argv.includes('--coming-soon');

/* the marketplace categories (sports only) */
const CATEGORIES = ['Sports Shoes', 'Sportswear', 'Football', 'Cricket', 'Volleyball', 'Sports Accessories'];
/* brands the draft may use that the catalogue does not list yet */
const NEW_BRANDS = {
  Molten: { from: 'Japan', makes: 'Volleyballs and basketballs' },
  Mizuno: { from: 'Japan', makes: 'Volleyball and running shoes' },
  DSC: { from: 'India', makes: 'Cricket bats and protective gear' }
};

function load(src) {
  const box = { window: {} }; vm.createContext(box);
  vm.runInContext(src, box, { filename: 'catalog-data.js' });
  return box.window.GEARUP_CATALOG;
}

/* a small CSV reader (Excel-style: commas, "quoted, fields", "" inside quotes) */
function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift().map(h => h.trim());
  return rows.filter(r => r.some(c => c.trim())).map((r, n) => Object.assign(Object.fromEntries(head.map((h, i) => [h, (r[i] || '').trim()])), { line: n + 2 }));
}

const q = s => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
const lineOf = p => `    {id:${p.id},brand:${q(p.brand)},name:${q(p.name)},sub:${q(p.sub)},sport:${q(p.sport)},d:${q(p.d)},c:${q(p.c)},price:${p.price},stock:${p.stock},info:${q(p.info)}${p.tag ? ',tag:' + q(p.tag) : ''}${p.soon ? ',soon:true' : ''}}`;

function main() {
  const src = fs.readFileSync(CATALOG, 'utf8');
  const cat = load(src);
  const ids = new Set(cat.products.map(p => p.id));
  const names = new Set(cat.products.map(p => p.name.toLowerCase()));
  const brands = new Set(cat.brands.map(b => b.name));
  const kinds = new Set(cat.products.map(p => p.d));   // drawing kinds the shop already knows
  const rows = parseCsv(fs.readFileSync(DRAFT, 'utf8')).filter(r => SOON || /^y(es)?$/i.test(r.approve));
  if (!rows.length) { console.log('No row has "yes" in the approve column of ' + path.relative(process.cwd(), DRAFT) + '. Nothing to add.'); return 0; }

  const errors = [], add = [], seen = new Set(), seenNames = new Set();
  for (const r of rows) {
    const bad = m => errors.push(`line ${r.line} (${r.name || 'no name'}): ${m}`);
    const p = { id: Number(r.id), brand: r.brand, name: r.name, sub: r.sub, sport: r.sport, d: r.d, c: r.c, price: Number(r.price), stock: SOON || r.stock === '' ? 0 : Number(r.stock), info: r.info, tag: r.tag, cat: r.category, soon: SOON };
    if (!Number.isInteger(p.id) || p.id < 1) bad('id must be a whole number');
    else if (ids.has(p.id) || seen.has(p.id)) bad(`id ${p.id} is already used (ids are never reused)`);
    if (!CATEGORIES.includes(p.cat)) bad(`category "${p.cat}" is not one of: ${CATEGORIES.join(', ')}`);
    if (!p.name) bad('name is empty');
    else if (names.has(p.name.toLowerCase()) || seenNames.has(p.name.toLowerCase())) bad('a product with this name already exists');
    if (!p.brand) bad('brand is empty');
    else if (!brands.has(p.brand) && !NEW_BRANDS[p.brand]) bad(`brand "${p.brand}" is not in the catalogue (add it to BRANDS first)`);
    if (!p.sub || !p.sport) bad('sub and sport must be filled in');
    if (!kinds.has(p.d)) bad(`d "${p.d}" is not a kind the shop knows (for example shoe, boot, jersey, bat, soccer, volley, bag, duffel, gen)`);
    if (!/^#[0-9a-f]{6}$/i.test(p.c)) bad('c must be a colour like #1f4fd1');
    if (!Number.isInteger(p.price) || p.price <= 0) bad('price must be a whole number of rupees above 0');
    if (!Number.isInteger(p.stock) || p.stock < 0) bad('stock must be a whole number, 0 or more (empty = 0)');
    if (!p.info) bad('info is empty');
    if (p.tag && !['New', 'Budget pick'].includes(p.tag)) bad('tag must be empty, New or Budget pick');
    seen.add(p.id); if (p.name) seenNames.add(p.name.toLowerCase());
    add.push(Object.assign(p, { emptyStock: !SOON && r.stock === '' }));
  }
  if (errors.length) { console.log('✖ Nothing was added. Please fix these rows:\n  ' + errors.join('\n  ')); return 1; }

  const newBrands = [...new Set(add.map(p => p.brand))].filter(b => !brands.has(b));
  console.log(`${add.length} ${SOON ? 'Coming Soon' : 'approved'} product(s)${newBrands.length ? ', new brand(s): ' + newBrands.join(', ') : ''}:`);
  for (const p of add) console.log(`  #${p.id} ${p.cat} › ${p.sub}: ${p.name}, ₹${p.price}, stock ${p.stock}${p.emptyStock ? ' (empty = Out of stock)' : ''}`);
  if (!APPLY) { console.log('\nNothing changed yet. To add them: npm run products:add -- ' + (SOON ? '--coming-soon ' : '') + '--apply'); return 0; }

  /* write: new brands at the end of BRANDS, each product at the end of its category, NEXT_ID moved on */
  const lines = src.split(/\r?\n/), eol = src.includes('\r\n') ? '\r\n' : '\n';
  const endAfter = (from, re) => { for (let i = from + 1; i < lines.length; i++) if (re.test(lines[i])) return i; return -1; };
  const insertBefore = (end, text) => { if (!/[,[]\s*$/.test(lines[end - 1])) lines[end - 1] += ','; lines.splice(end, 0, ...text); };
  if (newBrands.length) {
    const start = lines.findIndex(l => /^const BRANDS=\[/.test(l)), end = endAfter(start, /^\];/);
    insertBefore(end, newBrands.map((b, i) => `  {name:${q(b)},from:${q(NEW_BRANDS[b].from)},makes:${q(NEW_BRANDS[b].makes)}}${i < newBrands.length - 1 ? ',' : ''}`));
  }
  for (const c of CATEGORIES) {
    const mine = add.filter(p => p.cat === c); if (!mine.length) continue;
    const start = lines.findIndex(l => l.startsWith(`  ${q(c)}:[`));
    if (start < 0) { console.log(`✖ Category ${c} was not found in catalog-data.js. Nothing was added.`); return 1; }
    insertBefore(endAfter(start, /^  \]/), mine.map((p, i) => lineOf(p) + (i < mine.length - 1 ? ',' : '')));
  }
  const nextAt = lines.findIndex(l => /^const NEXT_ID=\d+;/.test(l));
  const next = Math.max(cat.nextId, ...add.map(p => p.id + 1));
  lines[nextAt] = `const NEXT_ID=${next};`;
  const out = lines.join(eol);

  /* check the result before saving: it must load and hold every old and new product unchanged */
  let after;
  try { after = load(out); } catch (e) { console.log('✖ The new catalogue would not load (' + e.message + '). Nothing was changed.'); return 1; }
  const okOld = cat.products.every(p => JSON.stringify(after.products.find(x => x.id === p.id)) === JSON.stringify(p));
  const okNew = add.every(p => after.products.some(x => x.id === p.id && x.cat === p.cat && x.price === p.price && x.stock === p.stock && !!x.soon === !!p.soon));
  if (!okOld || !okNew || after.products.length !== cat.products.length + add.length) { console.log('✖ Check failed after adding. Nothing was changed.'); return 1; }

  fs.mkdirSync(BACKUP, { recursive: true });
  const backup = path.join(BACKUP, `catalog-data-${new Date().toISOString().replace(/[:.]/g, '-')}.js`);
  fs.copyFileSync(CATALOG, backup);
  fs.writeFileSync(CATALOG, out);
  console.log(`\n✔ Added ${add.length} product(s). Products now: ${after.products.length}. Next free id: ${next}.`);
  console.log(`  Backup of the old catalogue: ${path.relative(process.cwd(), backup)}`);
  console.log('  Next: restart the server (npm start) so the shop database gets them, then run npm run db:migrate to copy them to MongoDB.');
  return 0;
}

try { process.exitCode = main(); } catch (e) { console.log('✖ ' + e.message); process.exitCode = 1; }
