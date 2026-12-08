/* npm run products:add: only approved rows, sports categories only, nothing written on any problem, old products untouched.
   Runs on a temporary copy of catalog-data.js; the real catalogue is never changed. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..', '..');
const SCRIPT = path.join(__dirname, '..', 'scripts', 'products-add.js');
const DRAFT = path.join(__dirname, '..', 'catalog-drafts', 'new-products.csv');
const load = f => { const box = { window: {} }; vm.createContext(box); vm.runInContext(fs.readFileSync(f, 'utf8'), box); return box.window.GEARUP_CATALOG; };

/* the catalogue as it was before the draft products were added: no Coming Soon lines, no draft-only brands, NEXT_ID 350
   (a trailing comma left before "]" is fine in JavaScript) */
const BASE = fs.readFileSync(path.join(ROOT, 'catalog-data.js'), 'utf8').split(/\r?\n/)
  .filter(l => !/^\s*\{id:\d+,.*,soon:true\},?$/.test(l) && !/^\s*\{name:'(Molten|Mizuno|DSC)',/.test(l))
  .map(l => /^const NEXT_ID=\d+;/.test(l) ? 'const NEXT_ID=350;' : l).join('\n');

function setup(csv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gearup-add-'));
  fs.writeFileSync(path.join(dir, 'catalog-data.js'), BASE);
  fs.writeFileSync(path.join(dir, 'draft.csv'), csv);
  const run = (...args) => {
    try { return { code: 0, out: execFileSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', env: { ...process.env, CATALOG_FILE: path.join(dir, 'catalog-data.js'), DRAFT_FILE: path.join(dir, 'draft.csv'), CATALOG_BACKUP: path.join(dir, 'backup') } }) }; }
    catch (e) { return { code: e.status, out: String(e.stdout) }; }
  };
  return { dir, run, catalog: () => load(path.join(dir, 'catalog-data.js')), text: () => fs.readFileSync(path.join(dir, 'catalog-data.js'), 'utf8') };
}
const HEAD = 'approve,id,category,sub,brand,name,sport,d,c,price,stock,info,tag\n';

test('the whole draft list is valid and adds cleanly when every row is approved', () => {
  const rows = fs.readFileSync(DRAFT, 'utf8').split(/\r?\n/);
  const t = setup([rows[0], ...rows.slice(1).filter(Boolean).map(r => 'yes' + r)].join('\n'));
  const before = t.catalog();
  const dry = t.run();
  assert.equal(dry.code, 0, dry.out);
  assert.equal(t.text(), BASE, 'a dry run changes nothing');
  const r = t.run('--apply');
  assert.equal(r.code, 0, r.out);
  const after = t.catalog(), n = rows.slice(1).filter(Boolean).length;
  assert.equal(after.products.length, before.products.length + n);
  for (const p of before.products) assert.deepEqual(after.products.find(x => x.id === p.id), p, 'old product unchanged: ' + p.id);
  assert.equal(new Set(after.products.map(p => p.id)).size, after.products.length, 'ids unique');
  assert.ok(after.products.filter(p => p.id >= 350).every(p => p.stock === 0), 'empty stock = 0 (Out of stock)');
  assert.ok(['Molten', 'Mizuno', 'DSC'].every(b => after.brands.some(x => x.name === b)));
  assert.equal(after.nextId, 413);
  assert.equal(fs.readdirSync(path.join(t.dir, 'backup')).length, 1, 'backup saved');
  assert.equal(t.run('--apply').code, 1, 'adding the same rows twice is refused (ids already used)');
});

test('only approved rows are added, with the stock you typed', () => {
  const t = setup(HEAD + 'yes,350,Football,Footballs,Nivia,Test ball A,Football,soccer,#ffffff,500,12,Info,\n,351,Football,Footballs,Nivia,Test ball B,Football,soccer,#ffffff,500,,Info,\n');
  assert.equal(t.run('--apply').code, 0);
  const c = t.catalog();
  assert.equal(c.products.find(p => p.id === 350).stock, 12);
  assert.equal(c.products.find(p => p.id === 350).cat, 'Football');
  assert.ok(!c.products.some(p => p.id === 351));
});

test('any problem: nothing is written', () => {
  for (const bad of [
    'yes,352,Garden,Tools,Nivia,Garden hose,Football,soccer,#ffffff,500,1,Info,',        // not a sports category
    'yes,3,Football,Footballs,Nivia,Reused id ball,Football,soccer,#ffffff,500,1,Info,',  // id already used
    'yes,352,Football,Footballs,Nivia,Nivia Storm football,Football,soccer,#ffffff,500,1,Info,'.replace('Nivia Storm football', 'Nivia Shining Star football'), // same name
    'yes,352,Football,Footballs,Unknown Co,Ball,Football,soccer,#ffffff,500,1,Info,',     // unknown brand
    'yes,352,Football,Footballs,Nivia,Ball X,Football,rocket,#ffffff,500,1,Info,',        // unknown drawing kind
    'yes,352,Football,Footballs,Nivia,Ball Y,Football,soccer,#ffffff,-5,1,Info,',         // bad price
    'yes,352,Football,Footballs,Nivia,Ball Z,Football,soccer,#ffffff,500,lots,Info,'      // bad stock
  ]) {
    const t = setup(HEAD + 'yes,350,Football,Footballs,Nivia,Good ball,Football,soccer,#ffffff,500,1,Info,\n' + bad + '\n');
    const before = t.text(), r = t.run('--apply');
    assert.equal(r.code, 1, bad);
    assert.match(r.out, /Nothing was added/);
    assert.equal(t.text(), before, 'catalogue unchanged for: ' + bad);
  }
});

test('quotes and apostrophes in names are written safely', () => {
  const t = setup(HEAD + 'yes,350,Sportswear,Jerseys,Nivia,"Nivia men\'s jersey, ""pro""",Football,jersey,#ffffff,500,3,"Polyester, S–XL",New\n');
  assert.equal(t.run('--apply').code, 0);
  const p = t.catalog().products.find(x => x.id === 350);
  assert.equal(p.name, 'Nivia men\'s jersey, "pro"');
  assert.equal(p.info, 'Polyester, S–XL');
  assert.equal(p.tag, 'New');
});

test('--coming-soon adds every row (approve and stock not needed) as Coming Soon, stock 0', () => {
  const t = setup(HEAD + ',350,Football,Footballs,Nivia,Preview ball,Football,soccer,#ffffff,500,,Info,\nyes,351,Cricket,Cricket Bats,SG,Preview bat,Cricket,bat,#e8cf9a,900,7,Info,New\n');
  const r = t.run('--coming-soon', '--apply');
  assert.equal(r.code, 0, r.out);
  const c = t.catalog();
  for (const id of [350, 351]) { const p = c.products.find(x => x.id === id); assert.equal(p.soon, true); assert.equal(p.stock, 0); }
  assert.ok(c.products.filter(p => p.id < 350).every(p => !p.soon));
});

test('the real catalogue: all draft rows are there as Coming Soon, matching the draft', () => {
  const real = load(path.join(ROOT, 'catalog-data.js'));
  const rows = fs.readFileSync(DRAFT, 'utf8').split(/\r?\n/).slice(1).filter(Boolean).map(r => r.split(',')[1]).map(Number);
  assert.equal(rows.length, 63);
  for (const id of rows) { const p = real.products.find(x => x.id === id); assert.ok(p && p.soon === true && p.stock === 0, '#' + id); }
});
