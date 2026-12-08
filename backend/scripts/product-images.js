/* Product photos from Pixabay or Pexels (both free to use in a shop; see "Product photos" in backend/README.md).

   Step 1   npm run images:fetch                 finds a photo for every product that has none (plus the few listed in
                                                 REPLACE below) and downloads it into backend/image-staging/.
                                                 NOTHING on the website changes in this step.
            npm run images:fetch -- --ids 4,302  only these products (a range works too: --ids 350-412)
   Review   open backend/image-staging/review.html in a browser. Wrong photo? Put the number of a better one
            (or a new search) in backend/image-staging/picks.json and run images:fetch again.
   Step 2   npm run images:apply                 copies the reviewed photos into images/products/. Any photo it replaces
                                                 is copied to backend/image-backup/<date>/ first, so nothing is lost.

   Every photo is saved at exactly 1100 × 770 and 600 × 420 (the 10:7 frame every page uses), so the shop never
   stretches or squashes it. Needs PIXABAY_API_KEY (used first) or PEXELS_API_KEY in backend/.env; IMAGES_SOURCE=pixabay
   or pexels picks one. The key is sent only to that site and is never printed or written to any file.
   Pixabay and Wikimedia Commons photos are cut to the 10:7 frame from the centre on this computer, in a hidden Chrome or
   Edge. A photo is only ever made smaller, never enlarged: one smaller than 1100 × 770 is refused. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..');
const SITE_IMAGES = process.env.IMAGES_SITE || path.join(ROOT, 'images', 'products');
const STAGE = process.env.IMAGES_STAGE || path.join(__dirname, '..', 'image-staging');
const BACKUP = process.env.IMAGES_BACKUP || path.join(__dirname, '..', 'image-backup');
const API = process.env.PEXELS_API_BASE || 'https://api.pexels.com/v1';
const PIXABAY_API = process.env.PIXABAY_API_BASE || 'https://pixabay.com/api/';
const COMMONS_API = process.env.COMMONS_API_BASE || 'https://commons.wikimedia.org/w/api.php';
const UA = 'GEARUP-product-photos/1.0 (small shop catalogue tool)';   // Wikimedia asks tools to name themselves
const keyOf = s => s === 'commons' ? 'none needed' : (process.env[s === 'pixabay' ? 'PIXABAY_API_KEY' : 'PEXELS_API_KEY'] || '').trim();
/* the source: IMAGES_SOURCE, else Pixabay or Pexels when its key is set, else Wikimedia Commons (no key needed) */
const SOURCE = (process.env.IMAGES_SOURCE || '').toLowerCase() || (keyOf('pixabay') ? 'pixabay' : keyOf('pexels') ? 'pexels' : 'commons');
const SITE_NAME = { pixabay: 'Pixabay', pexels: 'Pexels', commons: 'Wikimedia Commons' };
/* Commons licences a shop may use (with the credit shown): public domain, CC0, CC BY, CC BY-SA. Never NC (non-commercial) or ND. */
const SHOP_LICENCE = l => /^(cc0|public domain|pd\b|pd-|cc[ -]by(-sa)?[ -]\d)/i.test(String(l).trim()) && !/\bnc\b|\bnd\b|-nc|-nd/i.test(l);
const plainText = h => String(h || '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();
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
  'Socks': 'sports socks', 'Caps': 'cap', 'Sports Bags': 'duffel bag', 'Water Bottles': 'water bottle', 'Ball Pumps': 'ball pump',
  'Jerseys': 'sports jersey', 'Headbands and Wristbands': 'sweatband', 'Whistles': 'whistle', 'Captain Armbands': 'armband'
};
const BY_ID = {
  2: 'basketball jersey', 4: 'soccer shin guards', 8: 'cricket bat', 25: 'grey hoodie', 39: 'bicycle helmet', 40: 'cycling gloves',
  42: 'badminton net', 56: 'gym duffel bag', 183: 'relay baton', 186: 'agility hurdles', 201: 'swim shorts', 202: 'swimsuit',
  212: 'bicycle water bottle', 213: 'bicycle light', 293: 'hand grip strengthener', 294: 'ab roller', 295: 'pull up bar', 298: 'stepper exercise',
  296: 'treadmill', 233: 'ankle support', 344: 'elbow support', 242: 'plastic cricket bat', 243: 'tennis balls', 341: 'white cricket ball',
  342: 'elbow guard', 231: 'large sports bag', 232: 'steel water bottle', 172: 'foam floor mat', 113: 'training cones',
  /* new marketplace products (backend/catalog-drafts/new-products.csv), once they are added */
  360: 'white cricket shoes', 370: 'volleyball knee pads', 371: 'volleyball net', 378: 'goalkeeper gloves', 380: 'agility ladder',
  381: 'training bibs', 387: 'wicket keeper gloves', 389: 'cricket pads', 392: 'cricket bat handle', 404: 'balls in mesh bag',
  405: 'shoe bag', 408: 'sports headband', 409: 'wristband', 410: 'knee support', 411: 'referee whistle', 412: 'captain armband'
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
  return SOURCE === 'pixabay' ? searchPixabay(query, cache) : SOURCE === 'commons' ? searchCommons(query, cache) : searchPexels(query, cache);
}

/* Wikimedia Commons: openly licensed photos, no key. Each photo keeps its author, licence and page for the credit.
   Size: Commons reports the asked-for 1280px "thumbnail" size even when the ORIGINAL is smaller (it then just enlarges
   it), so the original's real width × height is what counts. Only an original wider than 1280 gets a real, smaller
   1280px copy; otherwise the original itself is downloaded. Either way the file we cut from must be at least
   1100 × 770, so nothing is ever enlarged. */
const COMMONS_MAX = 1280, MIN_W = 1100, MIN_H = 770;
function commonsDownload(ii) {
  if (!ii || !(ii.width > 0) || !(ii.height > 0)) return null;
  const copy = ii.width > COMMONS_MAX && ii.thumburl && ii.thumbwidth > 0 && ii.thumbheight > 0;
  const d = copy ? { src: ii.thumburl, width: ii.thumbwidth, height: ii.thumbheight } : { src: ii.url, width: ii.width, height: ii.height };
  return ii.width >= MIN_W && ii.height >= MIN_H && d.src && d.width >= MIN_W && d.height >= MIN_H ? d : null;
}
async function searchCommons(query, cache) {
  const ck = 'commons2:' + query;   // "2": lists saved before the original-size check are not reused
  if (cache[ck]) return cache[ck];
  const qs = new URLSearchParams({ action: 'query', format: 'json', generator: 'search', gsrsearch: query + ' filetype:bitmap', gsrnamespace: '6', gsrlimit: '40',
    prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: '1280', iiextmetadatafilter: 'LicenseShortName|Artist|LicenseUrl' });
  let res;
  for (let tries = 0; tries < 4; tries++) {   // gentle on a free service: a pause before each search, a longer one when asked
    await new Promise(r => setTimeout(r, tries ? 20000 * tries : 1000));
    res = await fetch(`${COMMONS_API}?${qs}`, { headers: { 'user-agent': UA } });
    if (res.status !== 429) break;
  }
  if (res.status === 429) throw Object.assign(new Error('Wikimedia Commons asks to slow down. Wait a few minutes and run the same command again: finished products are kept.'), { stop: true });
  if (!res.ok) throw new Error(`Wikimedia Commons answered ${res.status} for "${query}"`);
  const data = await res.json();
  const pages = Object.values((data.query && data.query.pages) || {}).sort((a, b) => a.index - b.index);
  cache[ck] = pages.map(p => ({ p, ii: (p.imageinfo || [])[0] }))
    .filter(({ ii }) => ii && /jpeg|png/.test(ii.mime) && commonsDownload(ii)
      && SHOP_LICENCE(plainText(((ii.extmetadata || {}).LicenseShortName || {}).value)))
    .map(({ p, ii }) => {
      const md = ii.extmetadata || {}, d = commonsDownload(ii);
      return {
        id: 'commons-' + p.pageid, url: ii.descriptionurl, photographer: plainText(md.Artist && md.Artist.value).slice(0, 120) || 'unknown author',
        photographerUrl: ii.descriptionurl, alt: p.title.replace(/^File:/, '').replace(/\.[a-z]+$/i, ''), src: d.src,
        width: ii.width, height: ii.height,
        thumb: (ii.thumburl || ii.url).replace(/\/1280px-/, '/330px-'), source: 'commons',
        license: plainText(md.LicenseShortName.value), licenseUrl: (md.LicenseUrl && md.LicenseUrl.value) || ''
      };
    });
  return cache[ck];
}

/* Pixabay: the key goes in the address, so that address is never printed. Its "large" photo is at most 1280 wide:
   only photos that are still at least 1100 × 770 at that size are kept (no enlarging). */
async function searchPixabay(query, cache) {
  const ck = 'pixabay:' + query;
  if (cache[ck]) return cache[ck];
  const qs = new URLSearchParams({ key: keyOf('pixabay'), q: query, image_type: 'photo', orientation: 'horizontal', safesearch: 'true', per_page: '80', min_width: '1100', min_height: '770' });
  const res = await fetch(`${PIXABAY_API}?${qs}`);
  if (res.status === 429) throw Object.assign(new Error('Pixabay limit reached (100 searches a minute). Wait a minute and run the same command again: finished products are kept.'), { stop: true });
  if (res.status === 400 || res.status === 401 || res.status === 403) {
    const text = await res.text().catch(() => '');
    if (/key/i.test(text) || res.status !== 400) throw Object.assign(new Error('Pixabay refused the API key. Check PIXABAY_API_KEY in backend/.env (copy it again from pixabay.com/api/docs/ while signed in).'), { stop: true });
    throw new Error(`Pixabay could not search for "${query}" (${res.status})`);
  }
  if (!res.ok) throw new Error(`Pixabay answered ${res.status} for "${query}"`);
  const data = await res.json();
  cache[ck] = (data.hits || []).filter(h => {
    const w = Math.min(1280, h.imageWidth), hh = h.imageHeight * w / h.imageWidth;
    return h.largeImageURL && w >= 1100 && hh >= 770;
  }).map(h => ({
    id: 'pixabay-' + h.id, url: h.pageURL, photographer: h.user, photographerUrl: `https://pixabay.com/users/${h.user}-${h.user_id}/`,
    alt: h.tags || '', src: h.largeImageURL, thumb: h.webformatURL, source: 'pixabay'
  }));
  return cache[ck];
}

async function searchPexels(query, cache) {
  if (cache[query]) return cache[query];
  const key = keyOf('pexels');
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

/* Pixabay: download once, then cut to exactly w × h from the centre (cover, no stretching) in a hidden Chrome/Edge */
const BROWSER = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => fs.existsSync(p));
let cropper = null;
async function startCropper() {
  if (!BROWSER) throw Object.assign(new Error('Google Chrome or Microsoft Edge is needed to cut Pixabay photos to size.'), { stop: true });
  const os = require('node:os'), { spawn } = require('node:child_process');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gearup-crop-')), port = 9800 + Math.floor(Math.random() * 90);
  const br = spawn(BROWSER, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  let tab;
  for (let i = 0; i < 80 && !tab; i++) { try { tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(); } catch { await new Promise(r => setTimeout(r, 250)); } }
  if (!tab) { br.kill(); throw Object.assign(new Error('the hidden browser did not start'), { stop: true }); }
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let n = 0; const waiting = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } };
  const ev = expression => new Promise(r => { const id = ++n; waiting.set(id, r); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
  return {
    async crop(buf, w, h) {
      const r = await ev(`(async()=>{const bin=atob(${JSON.stringify(buf.toString('base64'))}),a=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)a[i]=bin.charCodeAt(i);
        const im=await createImageBitmap(new Blob([a])),s=Math.max(${w}/im.width,${h}/im.height),sw=${w}/s,sh=${h}/s,c=new OffscreenCanvas(${w},${h}),x=c.getContext('2d');
        if(s>1)return 'SMALL:'+im.width+'x'+im.height;
        x.imageSmoothingQuality='high';x.drawImage(im,(im.width-sw)/2,(im.height-sh)/2,sw,sh,0,0,${w},${h});
        const o=new Uint8Array(await (await c.convertToBlob({type:'image/jpeg',quality:0.86})).arrayBuffer());let t='';for(let i=0;i<o.length;i+=32768)t+=String.fromCharCode.apply(null,o.subarray(i,i+32768));return btoa(t)})()`);
      const v = r.result && r.result.result && r.result.result.value;
      if (!v) throw new Error('the photo could not be cut to size');
      /* never enlarge: a photo smaller than the frame would look blurry, so it is refused (the product keeps its picture) */
      if (v.startsWith('SMALL:')) throw new Error(`the photo is only ${v.slice(6).replace('x', ' × ')} pixels, too small for ${w} × ${h} without enlarging it. Choose another photo.`);
      return Buffer.from(v, 'base64');
    },
    close() { try { ws.close(); } catch {} br.kill(); setTimeout(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }, 800); }
  };
}
const isJpeg = buf => buf.length >= 2000 && buf[0] === 0xff && buf[1] === 0xd8;
const saveFile = (file, buf) => { fs.writeFileSync(file + '.part', buf); fs.renameSync(file + '.part', file); };
async function downloadCropped(src, sizes, files) {
  let res;
  for (let tries = 0; tries < 4; tries++) {
    await new Promise(r => setTimeout(r, tries ? 20000 * tries : 1000));
    res = await fetch(src, { headers: { 'user-agent': UA } });
    if (res.status !== 429) break;
  }
  if (!res.ok) throw new Error(`photo download failed (${res.status})`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (!isJpeg(buf) && !(buf.length >= 2000 && buf.slice(1, 4).toString() === 'PNG')) throw new Error('the download is not a photo');
  cropper = cropper || await startCropper();
  for (let k = 0; k < sizes.length; k++) {
    const out = await cropper.crop(buf, sizes[k][0], sizes[k][1]);
    if (!isJpeg(out)) throw new Error('the photo could not be cut to size');
    saveFile(files[k], out);
  }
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
    const alts = (cache[SOURCE === 'pexels' ? q : SOURCE + ':' + q] || []).slice(0, 12).map((c, i) => `<figure${m && m.photoId === c.id ? ' class=on' : ''}><img src="${esc(c.thumb)}" loading=lazy alt=""><figcaption>${i}</figcaption></figure>`).join('');
    return `<section><div class=main>${m ? `<img src="p${p.id}-600.jpg" width=300 height=210 alt="">` : '<div class=none>No photo yet</div>'}</div>
<div><h2>#${p.id} ${esc(p.name)}</h2><p>Search: <b>${esc(q)}</b>${m ? ` · chosen: number ${m.index} · <a href="${esc(m.url)}" target=_blank rel=noopener>photo by ${esc(m.photographer)} on ${SITE_NAME[m.source || 'pexels']}</a>` : ''}</p>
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
  if (!['pixabay', 'pexels', 'commons'].includes(SOURCE)) { console.log('✖ IMAGES_SOURCE must be pixabay, pexels or commons.'); process.exitCode = 1; return; }
  if (!keyOf(SOURCE)) {
    if (SOURCE === 'pixabay' || process.env.IMAGES_SOURCE) console.log(`✖ ${SOURCE === 'pixabay' ? 'PIXABAY_API_KEY' : 'PEXELS_API_KEY'} is empty in backend/.env.`);
    else console.log('✖ No photo key in backend/.env (PIXABAY_API_KEY or PEXELS_API_KEY is empty).');
    console.log('  Pixabay (free): sign up at https://pixabay.com/accounts/register/, open https://pixabay.com/api/docs/ while signed in,\n  copy the key shown there, paste it after PIXABAY_API_KEY= in backend/.env, save, and run this again.');
    if (SOURCE === 'pexels') console.log('  Pexels: a key from https://www.pexels.com/api/ goes after PEXELS_API_KEY= instead.');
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
  console.log(`Finding photos for ${list.length} products on ${SITE_NAME[SOURCE]} …`);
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
        if (c.source === 'pixabay' || c.source === 'commons') await downloadCropped(c.src, SIZES, files);
        else for (let k = 0; k < SIZES.length; k++) await download(c.src, SIZES[k][0], SIZES[k][1], files[k]);
      }
      if (old) used.delete(old.photoId);
      used.set(c.id, p.id);
      manifest[p.id] = { name: p.name, query: q, index, photoId: c.id, url: c.url, photographer: c.photographer, photographerUrl: c.photographerUrl, alt: c.alt, source: c.source || 'pexels', ...(c.license ? { license: c.license, licenseUrl: c.licenseUrl } : {}) };
      writeJson(manFile, manifest);
      done++;
    } catch (e) {
      console.log(`✖ #${p.id} ${p.name}: ${e.message}`); failed++;
      if (e.stop) break;
    }
  }
  if (cropper) { cropper.close(); cropper = null; }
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
  /* photo credits: who took each photo and where it comes from (Pexels and Pixabay ask shops to credit when they can) */
  const creditsFile = path.join(SITE_IMAGES, 'credits.json');
  const credits = readJson(creditsFile, {});
  for (const id of list) { const m = manifest[id]; const src = m.source || 'pexels'; credits[id] = { product: m.name, photographer: m.photographer, photographerUrl: m.photographerUrl, source: SITE_NAME[src], [src]: m.url, ...(m.license ? { license: m.license, licenseUrl: m.licenseUrl } : {}) }; }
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
/* --ids 4,302  or a range  --ids 350-412 */
const ids = at >= 0 ? String(args[at + 1] || '').split(',').flatMap(t => { const m = /^(\d+)-(\d+)$/.exec(t.trim()); if (!m) return [Number(t)]; const out = []; for (let i = +m[1]; i <= +m[2] && out.length < 1000; i++) out.push(i); return out; }).filter(n => Number.isInteger(n) && n > 0) : null;
if (at >= 0 && !ids.length) { console.log('✖ --ids needs product numbers, for example  --ids 4,302'); process.exitCode = 1; }
else if (args[0] === 'apply') apply(ids);
else if (args[0] === 'fetch') fetchPhotos(ids);
else console.log('Use  npm run images:fetch  or  npm run images:apply');
