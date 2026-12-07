/* Product photos from Pexels (free to use in a shop; see "Product photos" in backend/README.md).

   Step 1   npm run images:fetch                 finds a photo for every product that has none (plus the few listed in
                                                 REPLACE below) and downloads it into backend/image-staging/.
                                                 NOTHING on the website changes in this step.
            npm run images:fetch -- --ids 4,302  only these products
   Review   open backend/image-staging/review.html in a browser. Wrong photo? Put the number of a better one
            (or a new search) in backend/image-staging/picks.json and run images:fetch again.
   Step 2   npm run images:apply                 copies the reviewed photos into images/products/. Any photo it replaces
                                                 is copied to backend/image-backup/<date>/ first, so nothing is lost.

   Every photo is saved at exactly 1100 × 770 and 600 × 420 (the 10:7 frame every page uses), so the shop never
   stretches or squashes it. Needs PEXELS_API_KEY in backend/.env. The key is sent only to api.pexels.com and is
   never printed or written to any file. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..');
const SITE_IMAGES = process.env.IMAGES_SITE || path.join(ROOT, 'images', 'products');
const STAGE = process.env.IMAGES_STAGE || path.join(__dirname, '..', 'image-staging');
const BACKUP = process.env.IMAGES_BACKUP || path.join(__dirname, '..', 'image-backup');
const API = process.env.PEXELS_API_BASE || 'https://api.pexels.com/v1';
const SIZES = [[1100, 770], [600, 420]];

/* existing photos that do not really show the product (checked by eye): they get a new photo too */
const REPLACE = [2, 4, 8, 25, 39, 40, 42, 56];

/* what to search for. Stock photos show the KIND of product (a running shoe, a cricket bat), not the exact brand model. */
const BY_SUB = {
  'Running Shoes': 'running shoes', 'Training Shoes': 'sneakers', 'Football Boots': 'football boots', 'Cricket Shoes': 'sports shoes',
  'Court Shoes': 'sports shoes', 'Tennis Shoes': 'tennis shoes', 'Basketball Shoes': 'basketball shoes', 'Kabaddi Shoes': 'sports shoes',
  'Hockey Shoes': 'sports shoes', 'Athletics Spikes': 'running spikes', 'Cycling Shoes': 'cycling shoes', 'Boxing Shoes': 'boxing shoes',
  'T-Shirts': 't-shirt', 'Shorts': 'sports shorts', 'Track Pants': 'track pants', 'Hoodies': 'hoodie',
  'Footballs': 'soccer ball', 'Shin Guards': 'shin guards', 'Goalkeeper Gloves': 'goalkeeper gloves', 'Football Training': 'training cones',
  'Football Kits': 'soccer ball and cones', 'Football Jerseys': 'football jersey', 'Team Kits': 'sports team jerseys',
  'Cricket Bats': 'cricket bat', 'Cricket Balls': 'cricket ball', 'Cricket Gloves': 'cricket batting gloves', 'Cricket Pads': 'cricket pads',
  'Cricket Helmets': 'cricket helmet', 'Cricket Stumps': 'cricket stumps', 'Cricket Kits': 'cricket equipment', 'Cricket Bags': 'sports bag',
  'Cricket Clothing': 'cricket whites', 'Badminton Rackets': 'badminton racket', 'Shuttlecocks': 'shuttlecock',
  'Badminton Kits': 'badminton rackets', 'Badminton Accessories': 'racket grip', 'Badminton Bags': 'racket bag', 'Badminton Nets': 'badminton net',
  'Tennis Rackets': 'tennis racket', 'Tennis Balls': 'tennis balls', 'Tennis Clothing': 'polo shirt', 'Tennis Accessories': 'sweatband',
  'Tennis Bags': 'tennis bag', 'Basketballs': 'basketball', 'Basketball Accessories': 'basketball net', 'Basketball Hoops': 'basketball hoop',
  'Basketball Clothing': 'basketball jersey', 'Basketball Shorts': 'basketball shorts', 'Volleyballs': 'volleyball', 'Volleyball Nets': 'volleyball net',
  'Knee Pads': 'knee pads', 'Volleyball Jerseys': 'volleyball jersey', 'Hockey Balls': 'field hockey ball', 'Hockey Sticks': 'field hockey stick',
  'Hockey Protective Gear': 'shin guards', 'Hockey Bags': 'sports bag', 'Hockey Kits': 'field hockey goalkeeper', 'Kabaddi Jerseys': 'sleeveless jersey',
  'Kabaddi Protective Gear': 'knee support', 'Kabaddi Mats': 'foam floor mat', 'Kabaddi Kits': 'kabaddi', 'Running Clothing': 'reflective vest',
  'Running Accessories': 'running belt', 'Running Kits': 'running clothes', 'Boxing Accessories': 'boxing hand wraps',
  'Boxing Protective Gear': 'boxing headgear', 'Boxing Kits': 'boxing gloves', 'Swim Training': 'swimming kickboard', 'Swimming Kits': 'swimming goggles',
  'Cycling Clothing': 'cycling jersey', 'Cycling Helmets': 'bicycle helmet', 'Cycling Gloves': 'cycling gloves', 'Dumbbells': 'dumbbells',
  'Skipping Ropes': 'jump rope', 'Gym Gloves': 'gym gloves', 'Fitness Kits': 'weight plates', 'Gym Benches': 'weight bench', 'Yoga Mats': 'yoga mat',
  'Socks': 'sports socks', 'Caps': 'cap', 'Sports Bags': 'duffel bag', 'Water Bottles': 'water bottle', 'Ball Pumps': 'ball pump'
};
const BY_ID = {
  2: 'basketball jersey', 4: 'soccer shin guards', 8: 'cricket bat', 25: 'grey hoodie', 39: 'bicycle helmet', 40: 'cycling gloves',
  42: 'badminton net', 56: 'gym duffel bag', 183: 'relay baton', 186: 'agility hurdles', 201: 'swim shorts', 202: 'swimsuit',
  212: 'bicycle water bottle', 213: 'bicycle light', 293: 'hand grip strengthener', 294: 'ab roller', 295: 'pull up bar', 298: 'stepper exercise',
  296: 'treadmill', 233: 'ankle support', 344: 'elbow support', 242: 'plastic cricket bat', 243: 'tennis balls', 341: 'white cricket ball',
  342: 'elbow guard', 231: 'large sports bag', 232: 'steel water bottle', 172: 'foam floor mat', 113: 'training cones'
};
/* clothing and shoes: add the colour, so similar products get different, matching photos */
const COLOURED = ['shoe', 'boot', 'tshirt', 'jersey', 'shorts', 'pants', 'hoodie', 'cap', 'bag', 'duffel'];
const COLOUR = { '#111111': 'black', '#ffffff': 'white', '#1f4fd1': 'blue', '#1e2a4a': 'navy', '#c21d2a': 'red', '#16a34a': 'green', '#f5c518': 'yellow',
  '#ff6a1a': 'orange', '#8a94a6': 'grey', '#ec4899': 'pink', '#e9e4d4': 'white' };

function catalogue() {
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'catalog-data.js'), 'utf8'), sandbox, { filename: 'catalog-data.js' });
  return sandbox.window.GEARUP_CATALOG.products;
}
const hasPhoto = id => fs.existsSync(path.join(SITE_IMAGES, `p${id}-600.jpg`)) && fs.existsSync(path.join(SITE_IMAGES, `p${id}-1100.jpg`));
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const writeJson = (f, v) => fs.writeFileSync(f, JSON.stringify(v, null, 1));
const queryOf = p => {
  if (BY_ID[p.id]) return BY_ID[p.id];
  const q = BY_SUB[p.sub] || p.sub.toLowerCase();
  return COLOURED.includes(p.d) && COLOUR[p.c] ? `${COLOUR[p.c]} ${q}` : q;
};
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function search(query, cache) {
  if (cache[query]) return cache[query];
  const key = (process.env.PEXELS_API_KEY || '').trim();
  const res = await fetch(`${API}/search?query=${encodeURIComponent(query)}&orientation=landscape&per_page=40`, { headers: { authorization: key } });
  if (res.status === 401 || res.status === 403) throw Object.assign(new Error('Pexels refused the API key. Check PEXELS_API_KEY in backend/.env (copy it again from pexels.com/api).'), { stop: true });
  if (res.status === 429) throw Object.assign(new Error('Pexels hourly limit reached (200 searches an hour). Wait an hour and run the same command again: finished products are kept.'), { stop: true });
  if (!res.ok) throw new Error(`Pexels answered ${res.status} for "${query}"`);
  const data = await res.json();
  /* keep only what the shop needs: photo id, link, photographer, a description, and the original image address */
  cache[query] = (data.photos || []).filter(p => p.width >= 1100 && p.height >= 770).map(p => ({
    id: p.id, url: p.url, photographer: p.photographer, photographerUrl: p.photographer_url, alt: p.alt || '', src: p.src.original, thumb: p.src.medium
  }));
  return cache[query];
}

async function download(src, w, h, file) {
  const sep = src.includes('?') ? '&' : '?';
  const res = await fetch(`${src}${sep}auto=compress&cs=tinysrgb&fit=crop&w=${w}&h=${h}`);
  if (!res.ok) throw new Error(`photo download failed (${res.status})`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 2000 || buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error('the download is not a JPEG photo');
  fs.writeFileSync(file + '.part', buf); fs.renameSync(file + '.part', file);
}

function reviewPage(list, manifest, cache, picks) {
  const cards = list.map(p => {
    const m = manifest[p.id];
    const pick = picks[p.id], q = (pick && pick.q) || queryOf(p);
    const alts = (cache[q] || []).slice(0, 12).map((c, i) => `<figure${m && m.photoId === c.id ? ' class=on' : ''}><img src="${esc(c.thumb)}" loading=lazy alt=""><figcaption>${i}</figcaption></figure>`).join('');
    return `<section><div class=main>${m ? `<img src="p${p.id}-600.jpg" width=300 height=210 alt="">` : '<div class=none>No photo yet</div>'}</div>
<div><h2>#${p.id} ${esc(p.name)}</h2><p>Search: <b>${esc(q)}</b>${m ? ` · chosen: number ${m.index} · <a href="${esc(m.url)}" target=_blank rel=noopener>photo by ${esc(m.photographer)} on Pexels</a>` : ''}</p>
<p class=hint>Better photo below? In picks.json write <code>"${p.id}": 3</code> (its number), or <code>"${p.id}": {"q": "new search words", "i": 0}</code></p><div class=alts>${alts}</div></div></section>`;
  }).join('\n');
  return `<!DOCTYPE html><html lang=en><head><meta charset=utf-8><title>GEARUP product photos: review</title><style>
body{font:15px system-ui,sans-serif;margin:24px;background:#f4f6fb;color:#111}section{display:flex;gap:18px;background:#fff;border-radius:12px;padding:14px;margin:0 0 14px}
.main img,.none{width:300px;height:210px;border-radius:8px;display:grid;place-items:center;background:#e5e7eb}h2{font-size:17px;margin:0 0 4px}p{margin:4px 0}.hint{color:#555;font-size:13px}
.alts{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}figure{margin:0;position:relative}figure img{width:110px;height:77px;object-fit:cover;border-radius:6px;border:3px solid transparent}
figure.on img{border-color:#1f4fd1}figcaption{position:absolute;left:4px;top:4px;background:#000a;color:#fff;font-size:12px;padding:0 5px;border-radius:4px}</style></head><body>
<h1>Product photos to review (${list.length})</h1><p>The large photo is the one that will go on the website. Nothing changes on the website until you run <b>npm run images:apply</b>.
Check that each photo shows the right kind of product and no other brand's logo.</p>
${cards}</body></html>`;
}

async function fetchPhotos(ids) {
  if (!(process.env.PEXELS_API_KEY || '').trim()) {
    console.log('✖ PEXELS_API_KEY is empty in backend/.env.\n  Get a free key at https://www.pexels.com/api/ (sign up, then "Your API Key"), paste it after PEXELS_API_KEY= in backend/.env, save, and run this again.');
    process.exitCode = 1; return;
  }
  fs.mkdirSync(STAGE, { recursive: true });
  const all = catalogue();
  const list = ids ? all.filter(p => ids.includes(p.id)) : all.filter(p => !hasPhoto(p.id) || REPLACE.includes(p.id));
  if (ids && list.length !== ids.length) console.log('Not in the catalogue: ' + ids.filter(i => !all.some(p => p.id === i)).join(', '));
  const cacheFile = path.join(STAGE, 'search-cache.json'), manFile = path.join(STAGE, 'manifest.json'), picksFile = path.join(STAGE, 'picks.json');
  const cache = readJson(cacheFile, {}), manifest = readJson(manFile, {});
  if (!fs.existsSync(picksFile)) writeJson(picksFile, {});
  const picks = readJson(picksFile, null);
  if (!picks) { console.log('✖ backend/image-staging/picks.json is not valid JSON. Fix it (or delete it) and run again.'); process.exitCode = 1; return; }
  /* the same photo must not be used for two products: photos already chosen by other products are skipped */
  const used = new Map(Object.entries(manifest).map(([id, m]) => [m.photoId, Number(id)]));
  let done = 0, failed = 0;
  console.log(`Finding photos for ${list.length} products …`);
  for (const p of list) {
    const pick = picks[p.id];
    const q = (pick && typeof pick === 'object' && pick.q) || queryOf(p);
    const want = typeof pick === 'number' ? pick : (pick && Number.isInteger(pick.i) ? pick.i : null);
    try {
      const found = await search(q, cache);
      writeJson(cacheFile, cache);
      const old = manifest[p.id];
      let index = want;
      /* a photo chosen before stays (so reviewed products never change by themselves); otherwise the first unused one */
      if (index === null && old && old.query === q) { const k = found.findIndex(c => c.id === old.photoId); if (k >= 0) index = k; }
      if (index === null) index = found.findIndex(c => !used.has(c.id) || used.get(c.id) === p.id);
      const c = found[index];
      if (!c) { console.log(`✖ #${p.id} ${p.name}: no ${want === null ? 'unused ' : ''}photo for "${q}"${want !== null ? ` number ${want}` : ''}. Try other words in picks.json.`); failed++; continue; }
      const files = SIZES.map(([w]) => path.join(STAGE, `p${p.id}-${w}.jpg`));
      if (!old || old.photoId !== c.id || !files.every(f => fs.existsSync(f))) {
        for (let k = 0; k < SIZES.length; k++) await download(c.src, SIZES[k][0], SIZES[k][1], files[k]);
      }
      if (old) used.delete(old.photoId);
      used.set(c.id, p.id);
      manifest[p.id] = { name: p.name, query: q, index, photoId: c.id, url: c.url, photographer: c.photographer, photographerUrl: c.photographerUrl, alt: c.alt };
      writeJson(manFile, manifest);
      done++;
    } catch (e) {
      console.log(`✖ #${p.id} ${p.name}: ${e.message}`); failed++;
      if (e.stop) break;
    }
  }
  fs.writeFileSync(path.join(STAGE, 'review.html'), reviewPage(list, manifest, cache, picks));
  console.log(`${failed ? '✖' : '✔'} ${done} of ${list.length} products have a photo waiting in backend/image-staging/${failed ? ` (${failed} without)` : ''}.`);
  console.log('  Next: open backend/image-staging/review.html, then run  npm run images:apply');
  if (failed) process.exitCode = 1;
}

async function apply(ids) {
  const manifest = readJson(path.join(STAGE, 'manifest.json'), {});
  const list = Object.keys(manifest).map(Number).filter(id => !ids || ids.includes(id))
    .filter(id => SIZES.every(([w]) => fs.existsSync(path.join(STAGE, `p${id}-${w}.jpg`))));
  if (!list.length) { console.log('✖ No downloaded photos in backend/image-staging/. Run  npm run images:fetch  first.'); process.exitCode = 1; return; }
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
  const backupDir = path.join(BACKUP, stamp);
  let backedUp = 0;
  for (const id of list) {
    for (const [w] of SIZES) {
      const name = `p${id}-${w}.jpg`, target = path.join(SITE_IMAGES, name);
      if (fs.existsSync(target)) { fs.mkdirSync(backupDir, { recursive: true }); fs.copyFileSync(target, path.join(backupDir, name)); backedUp++; }
    }
    for (const [w] of SIZES) {   /* copy to a temporary name first, so a page never sees half a file */
      const name = `p${id}-${w}.jpg`, target = path.join(SITE_IMAGES, name);
      fs.copyFileSync(path.join(STAGE, name), target + '.part'); fs.renameSync(target + '.part', target);
    }
  }
  /* photo credits: who took each photo (Pexels asks shops to credit photographers when they can) */
  const creditsFile = path.join(SITE_IMAGES, 'credits.json');
  const credits = readJson(creditsFile, {});
  for (const id of list) { const m = manifest[id]; credits[id] = { product: m.name, photographer: m.photographer, photographerUrl: m.photographerUrl, pexels: m.url }; }
  writeJson(creditsFile, credits);
  console.log(`✔ ${list.length} products now use their new photo (${list.length * 2} files in images/products/).`);
  if (backedUp) console.log(`  The ${backedUp} files they replaced are kept in backend/image-backup/${stamp}/`);
  /* MongoDB keeps the photo paths of each product: record the new ones */
  if (process.env.MONGODB_URI && !process.env.IMAGES_NO_MONGO) {
    const { connectMongo, closeMongo, scrub } = require('../src/mongo');
    try {
      await connectMongo();
      const { Product } = require('../src/models');
      const r = await Product.bulkWrite(list.map(id => ({ updateOne: { filter: { _id: id }, update: { $set: { images: { small: `/images/products/p${id}-600.jpg`, large: `/images/products/p${id}-1100.jpg` } } } } })));
      console.log(`✔ MongoDB: photo paths saved for ${r.matchedCount} products.`);
    } catch (e) { console.log('✖ MongoDB: photo paths not saved (' + scrub(e.message) + '). The website shows the photos anyway; run images:apply again later.'); }
    finally { await closeMongo(); }
  }
}

const args = process.argv.slice(2);
const at = args.indexOf('--ids');
const ids = at >= 0 ? String(args[at + 1] || '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0) : null;
if (at >= 0 && !ids.length) { console.log('✖ --ids needs product numbers, for example  --ids 4,302'); process.exitCode = 1; }
else if (args[0] === 'apply') apply(ids);
else if (args[0] === 'fetch') fetchPhotos(ids);
else console.log('Use  npm run images:fetch  or  npm run images:apply');
