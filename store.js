/* Veera Gearup — shared data and helpers for sports.html and account.html.
   Products, cart, wishlist, orders and profile live here so every page stays in sync.
   Pages that draw products must include the i-bball, i-soccer, i-tennis, i-cricket, i-run, i-gym SVG symbols. */
(function(){
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  /* prices are in Indian rupees, shown with Indian digit grouping: ₹1,23,456 */
  const money=n=>'₹'+Number(n).toLocaleString('en-IN',{minimumFractionDigits:Number.isInteger(Math.round(n*100)/100)?0:2,maximumFractionDigits:2});
  const FREE_SHIP=499,SHIP_FEE=49;   /* free delivery from ₹499, otherwise ₹49 */

  /* product drawings */
  const sh='<ellipse cx="100" cy="128" rx="70" ry="6" fill="#0002"/>';
  const use=(id,x,y,w)=>`<use href="#${id}" x="${x}" y="${y}" width="${w}" height="${w}"/>`;
  const draw={
    bball:()=>sh+use('i-bball',50,20,100),
    soccer:()=>sh+use('i-soccer',50,20,100),
    tennisballs:()=>sh+use('i-tennis',30,60,64)+use('i-tennis',106,60,64)+use('i-tennis',68,10,64),
    cricketball:()=>sh+use('i-cricket',60,30,86),
    shoe:c=>sh+`<path d="M20 100c0-14 8-22 22-22l30-34c8 8 20 14 34 14 18 0 32 12 32 28v14z" fill="${c}"/><path d="M60 52l10 10M70 46l10 10M80 44l8 10" stroke="#fff" stroke-width="4"/><rect x="16" y="100" width="168" height="16" rx="8" fill="#fff" stroke="#0002"/><path d="M110 84h60" stroke="#fff" stroke-width="4" opacity=".6"/>`,
    racket:c=>sh+`<g transform="rotate(-30 100 70)"><ellipse cx="100" cy="46" rx="34" ry="42" fill="none" stroke="${c}" stroke-width="8"/><g stroke="#cfd6e4" stroke-width="1.5"><path d="M78 20v52M88 10v72M100 6v80M112 10v72M122 20v52M70 30h60M66 44h68M68 58h64M74 72h52"/></g><path d="M94 88l-4 20h20l-4-20z" fill="${c}"/><rect x="92" y="106" width="16" height="36" rx="4" fill="#222"/></g>`,
    bat:c=>sh+`<g transform="rotate(-35 100 70)"><rect x="94" y="0" width="12" height="40" rx="5" fill="#222"/><path d="M86 40h28l4 82q-18 8-36 0z" fill="${c}"/><path d="M88 46h6v70h-6z" fill="#fff4"/><rect x="88" y="60" width="24" height="10" fill="#c21d2a"/></g>`,
    dumbbell:()=>sh+use('i-gym',30,0,140),
    jersey:c=>sh+`<path d="M70 18l-40 22 14 26 14-8v62h84V58l14 8 14-26-40-22c-4 10-16 16-30 16s-26-6-30-16z" fill="${c}"/><path d="M70 18c4 10 16 16 30 16s26-6 30-16" fill="none" stroke="#fff" stroke-width="4"/><text x="100" y="98" text-anchor="middle" font-family="Barlow Condensed,sans-serif" font-weight="700" font-size="42" fill="#fff">10</text>`,
    bottle:c=>sh+`<rect x="84" y="8" width="32" height="14" rx="4" fill="#222"/><rect x="72" y="20" width="56" height="104" rx="16" fill="${c}"/><rect x="80" y="34" width="8" height="70" rx="4" fill="#fff5"/><rect x="72" y="60" width="56" height="18" fill="#fff3"/>`,
    mat:c=>sh+`<rect x="30" y="80" width="140" height="40" rx="6" fill="${c}"/><ellipse cx="150" cy="70" rx="24" ry="42" fill="${c}" style="filter:brightness(.85)"/><ellipse cx="150" cy="70" rx="12" ry="26" fill="#0002"/>`,
    shin:c=>sh+`<path d="M60 20q20-8 30 0v90q-15 10-30 0z" fill="${c}"/><path d="M110 20q20-8 30 0v90q-15 10-30 0z" fill="${c}"/><path d="M60 40h30M110 40h30" stroke="#fff" stroke-width="4"/>`,
    volley:()=>sh+`<circle cx="100" cy="70" r="50" fill="#fff" stroke="#1f4fd1" stroke-width="3"/><path d="M100 20c-10 30-10 70 0 100M54 50c30 10 62 6 92-14M58 96c28-14 60-14 88 4" fill="none" stroke="#e3a72f" stroke-width="6"/>`,
    socks:c=>sh+`<path d="M70 14h26v66l-10 30q-6 14-22 10l-24-6q-14-4-10-18 4-12 18-10l22 4z" fill="${c}"/><path d="M110 14h26v66l-10 30q-6 14-22 10l-24-6q-14-4-10-18 4-12 18-10l22 4z" fill="${c}" style="filter:brightness(.85)"/><path d="M70 24h26M110 24h26" stroke="#fff" stroke-width="5"/>`,
    cap:c=>sh+`<path d="M44 92q0-56 56-56t56 56z" fill="${c}"/><path d="M40 92h80q50 0 60 14H40z" fill="${c}" style="filter:brightness(.8)"/><circle cx="100" cy="36" r="5" fill="#fff5"/>`,
    bag:c=>sh+`<rect x="56" y="30" width="88" height="96" rx="20" fill="${c}"/><path d="M80 32q0-20 20-20t20 20" fill="none" stroke="${c}" stroke-width="7"/><rect x="70" y="80" width="60" height="34" rx="8" fill="#fff2"/>`,
    pants:c=>sh+`<path d="M64 12h72l8 112h-30l-14-80-14 80H56z" fill="${c}"/><path d="M64 22h72" stroke="#fff" stroke-width="4"/>`,
    net:()=>sh+`<rect x="30" y="20" width="140" height="10" fill="#c21d2a"/><g stroke="#888" stroke-width="1.5"><path d="M40 30v80M60 30v80M80 30v80M100 30v80M120 30v80M140 30v80M160 30v80M32 50h136M32 70h136M32 90h136"/></g><rect x="26" y="20" width="8" height="104" fill="#222"/><rect x="166" y="20" width="8" height="104" fill="#222"/>`
  };
  draw.gen=c=>sh+`<rect x="50" y="22" width="100" height="100" rx="22" fill="${c}"/><circle cx="100" cy="72" r="26" fill="#fff4"/>`;
  /* sports kits: a kit bag with gear peeking out */
  draw.kit=c=>sh+`<rect x="34" y="52" width="132" height="72" rx="18" fill="${c}"/><path d="M70 54q0-22 30-22t30 22" fill="none" stroke="${c}" stroke-width="7"/>${use('i-cricket',122,24,40)}<rect x="40" y="76" width="120" height="10" fill="#fff3"/><text x="100" y="112" text-anchor="middle" font-family="Barlow Condensed,sans-serif" font-weight="700" font-size="20" fill="#fff">KIT</text>`;
  draw.cone=c=>sh+[40,92,144].map(x=>`<path d="M${x} 120l12-60h8l12 60z" fill="${c}"/><rect x="${x-6}" y="116" width="44" height="8" rx="3" fill="${c}" style="filter:brightness(.8)"/><rect x="${x+8}" y="88" width="16" height="6" fill="#fff8"/>`).join('');
  draw.rope=c=>sh+`<path d="M52 40q48 140 96 0" fill="none" stroke="${c}" stroke-width="5"/><rect x="42" y="14" width="18" height="34" rx="8" fill="#222"/><rect x="140" y="14" width="18" height="34" rx="8" fill="#222"/>`;
  draw.stumps=c=>sh+`<g fill="${c}">${[78,96,114].map(x=>`<rect x="${x}" y="22" width="8" height="104" rx="3"/>`).join('')}</g><rect x="76" y="16" width="22" height="6" rx="3" fill="#8b5a2b"/><rect x="102" y="16" width="22" height="6" rx="3" fill="#8b5a2b"/>`;
  draw.gloves=c=>sh+`<path d="M58 120V60q0-10 8-10t8 10V38q0-10 8-10t8 10v-6q0-10 8-10t8 10v8q0-10 8-10t8 10v50l10-14q8-8 14 0t-2 16l-26 38z" fill="${c}"/><rect x="56" y="104" width="62" height="18" rx="6" fill="#0003"/>`;
  Object.assign(draw,{tkit:draw.jersey,knee:draw.shin,bglove:draw.gloves,cglove:draw.gloves});
  Object.assign(draw,{boot:draw.shoe,brack:draw.racket,hoodie:draw.jersey,tshirt:draw.jersey,set:draw.jersey,tracksuit:draw.jersey,gi:draw.jersey,shorts:draw.pants,vnet:draw.net,bnet:draw.net,duffel:draw.bag,kettle:draw.dumbbell,skates:draw.shoe,tset:draw.racket,shaker:draw.bottle,swimcap:draw.cap,chelm:draw.cap,chelmet:draw.cap});
  const drawing=p=>`<svg viewBox="0 0 200 140" aria-hidden="true">${(draw[p.d]||draw.gen)(p.c||'#1f4fd1')}</svg>`;
  /* product photo (images/products/p{id}-600.jpg and -1100.jpg); big=true for the large product view */
  const svg=(p,big)=>`<img class="ph" src="images/products/p${p.id}-600.jpg" srcset="images/products/p${p.id}-600.jpg 600w, images/products/p${p.id}-1100.jpg 1100w" sizes="${big?'(max-width:640px) 100vw, 560px':'(max-width:600px) 46vw, 280px'}" width="600" height="420" alt="${esc(p.name)}" loading="${big?'eager':'lazy'}" decoding="async" data-pid="${p.id}">`;
  /* if a photo can't load, show the drawing instead */
  document.addEventListener('error',e=>{
    const t=e.target;if(!t||t.tagName!=='IMG'||!t.dataset.pid)return;
    const p=products.find(x=>x.id==t.dataset.pid);if(!p)return;
    const w=document.createElement('div');w.innerHTML=drawing(p);t.replaceWith(w.firstChild);
  },true);
  const typeOf={bball:'Ball',soccer:'Ball',tennisballs:'Ball',cricketball:'Ball',volley:'Ball',shoe:'Footwear',boot:'Footwear',skates:'Skates',
    racket:'Racket',brack:'Racket',tset:'Racket',bat:'Bat',hockey:'Stick',dumbbell:'Weights',kettle:'Weights',
    jersey:'Clothing',hoodie:'Clothing',pants:'Clothing',tshirt:'Clothing',set:'Clothing',tracksuit:'Clothing',shorts:'Clothing',gi:'Clothing',socks:'Socks',
    bottle:'Bottle',shaker:'Bottle',cap:'Cap',swimcap:'Swimwear',goggles:'Swimwear',bag:'Bag',duffel:'Bag',belt:'Belt',
    mat:'Mat',roller:'Training equipment',band:'Training equipment',pbag:'Training equipment',hoop:'Training equipment',net:'Training equipment',
    vnet:'Net',bnet:'Net',shuttle:'Shuttlecock',shin:'Protective gear',chelm:'Helmet',chelmet:'Helmet',gloves:'Gloves',cglove:'Gloves',gen:'Other',
    kit:'Sports kit',tkit:'Team kit',knee:'Protective gear',bglove:'Gloves',cone:'Training equipment',rope:'Training equipment',stumps:'Stumps'};

  /* main categories, in the order the shop shows them; each product also has a sub-category */
  const CATS=['Sports Shoes','Sportswear','Football','Cricket','Badminton','Basketball','Volleyball','Tennis','Hockey','Kabaddi','Running & Athletics','Gym & Fitness','Yoga','Sports Accessories','Cycling','Swimming','Skating','Boxing & Martial Arts'];
  /* products come from catalog-data.js (load it before this file): edit that file to add brands and products.
     mrp = printed MRP, only set when the store really sells below it (stored as "was").
     Ratings start at 0: real ratings come from customer reviews on the server. */
  const CATALOG=(typeof window!=="undefined"&&window.GEARUP_CATALOG)||{brands:[],products:[]};
  const products=CATALOG.products.map(p=>{const x=Object.assign({},p);if(x.mrp>x.price)x.was=x.mrp;delete x.mrp;x.rate=0;x.rev=0;if(!Number.isInteger(x.stock))x.stock=null;return x});
  /* brand directory: name, country and what each brand is known for */
  const BRAND_INFO=CATALOG.brands.slice();
  /* budget levels, so every customer finds gear that suits their pocket */
  const TIERS=[
    {key:'budget',label:'Budget',hint:'Under ₹1,000 · for students and beginners',min:0,max:999},
    {key:'mid',label:'Mid-range',hint:'₹1,000 – ₹4,999 · for regular players',min:1000,max:4999},
    {key:'premium',label:'Premium',hint:'₹5,000 and above · for professional players',min:5000,max:1e12}];
  const tierOf=p=>TIERS.find(t=>p.price>=t.min&&p.price<=t.max)||TIERS[0];
  /* cheaper products that do the same job (same sub-category first, then the same kind of product in the category) */
  /* kids' products are only suggested for other kids' products */
  const forKids=x=>/\bkids?\b|junior|youth|ages \d/i.test(x.name+' '+(x.info||''));
  const isPart=x=>/Accessories/.test(x.sub);   /* spare parts and add-ons are not a replacement for the product */
  const cheaperThan=(p,n=4)=>{const same=x=>x.id!==p.id&&!x.retired&&x.price<p.price*0.8&&(forKids(p)||!forKids(x))&&(isPart(p)||!isPart(x));
    /* shoes and general items only match within their own sub-category (a badminton shoe is no swap for a running shoe) */
    const a=products.filter(x=>same(x)&&x.sub===p.sub),b=['gen','shoe','boot'].includes(p.d)?[]:products.filter(x=>same(x)&&x.sub!==p.sub&&x.cat===p.cat&&x.d===p.d);
    return a.concat(b).sort((x,y)=>y.rate*Math.log(y.rev+2)-x.rate*Math.log(x.rev+2)).slice(0,n).sort((x,y)=>x.price-y.price)};
  /* products the admin removed from the store: hidden from the shop, still found for old orders */
  const retired=[];
  const byId=id=>products.find(p=>p.id==id)||retired.find(p=>p.id==id);
  const BRANDS=[...new Set(products.map(p=>p.brand))].sort();
  /* departments, like a big marketplace: every product belongs to one */
  const DEPTS=['Shoes','Clothing','Equipment','Accessories','Fitness'];
  const CLOTHING=['jersey','tshirt','shorts','pants','tracksuit','hoodie','set','gi','tkit'];
  const ACCESSORY=['bag','duffel','bottle','shaker','cap','socks','belt','goggles','swimcap','gloves','bglove','cglove','knee','shin','chelm','chelmet'];
  const deptOf=p=>p.cat==='Sports Shoes'?'Shoes':CLOTHING.includes(p.d)?'Clothing':p.cat==='Gym & Fitness'||p.cat==='Yoga'?'Fitness':ACCESSORY.includes(p.d)||p.cat==='Sports Accessories'?'Accessories':'Equipment';
  const brandInfo=name=>BRAND_INFO.find(b=>b.name===name)||null;
  /* availability: what the shop may sell right now. Coming Soon products (soon:true in catalog-data.js) are shown in the
     shop but can never be ordered, whatever their stock says */
  const isSoon=p=>!!(p&&p.soon);
  const inStock=p=>{if(isSoon(p))return false;const s=stockOf(p);return s===null||s>0};
  /* why a product cannot be bought, for messages */
  const whyNot=p=>isSoon(p)?'coming soon (not for sale yet)':'out of stock';
  /* real ratings only: p.rev = number of customer reviews, p.rate = their average (0 = no reviews yet) */
  const hasRating=p=>p.rev>0;
  const discountOf=p=>p.was>p.price?Math.round((1-p.price/p.was)*100):0;

  /* models, colours and designs for each kind of product (label = what "model" means for it) */
  const S5=['S','M','L','XL','XXL'],UK=['UK 6','UK 7','UK 8','UK 9','UK 10','UK 11'];
  const VARIANTS={
    bball:{label:'Size',models:['Size 7 (men)','Size 6 (women)','Size 5 (junior)'],colors:['Orange','Black/Gold','Blue/White'],designs:['Classic panels','Street grip','Pro composite']},
    soccer:{label:'Size',models:['Size 5','Size 4','Size 3'],colors:['White/Black','Fluoro yellow','Blue/White'],designs:['Match','Training','Futsal']},
    tennisballs:{label:'Pack',models:['3-pack','4-pack','12-pack'],colors:['Optic yellow','White'],designs:['All court','Clay court','High altitude']},
    cricketball:{label:'Weight',models:['156 g (men)','142 g (women)','135 g (youth)'],colors:['Red','White','Pink'],designs:['Test match','One-day','Practice']},
    shoe:{label:'Size',models:UK,colors:['Orange','Blue','Black','White'],designs:['Road','Trail','Race day']},
    racket:{label:'Grip size',models:['G2','G3','G4'],colors:['Orange','Black','Blue'],designs:['Power 100','Control 98','Tour 95']},
    bat:{label:'Size',models:['Full size (SH)','Long handle','Harrow (youth)'],colors:['Natural willow','Black grip','Blue grip'],designs:['Classic','Big edge','Lightweight']},
    jersey:{label:'Size',models:S5,colors:['Blue','Red','White','Black'],designs:['Home','Away','Retro']},
    shin:{label:'Size',models:['S','M','L'],colors:['Green','Black','Blue'],designs:['Slip-in','Ankle guard','Strap-on']},
    bottle:{label:'Capacity',models:['750 ml','500 ml','1 litre'],colors:['Green','Black','Blue','White'],designs:['Matte','Gloss','Sport lid']},
    dumbbell:{label:'Weight',models:['2 × 10 kg','2 × 5 kg','2 × 15 kg'],colors:['Black','Grey'],designs:['Hex rubber','Chrome','Neoprene']},
    mat:{label:'Thickness',models:['6 mm','4 mm','8 mm'],colors:['Purple','Teal','Black','Pink'],designs:['Plain','Mandala print','Alignment lines']},
    net:{label:'Size',models:['1.5 × 1 m','1 × 1 m','2 × 1.5 m'],colors:['Red/Black','Blue/White'],designs:['Foldable','Pop-up','Pro frame']},
    volley:{label:'Size',models:['Size 5','Size 4 (youth)'],colors:['Yellow/Blue','White','Rainbow'],designs:['Beach','Indoor','Soft-touch']},
    boot:{label:'Size',models:UK,colors:['Black','White','Blue'],designs:['Firm ground','Turf','Indoor']},
    brack:{label:'Weight',models:['3U (88 g)','4U (84 g)','5U (79 g)'],colors:['Orange','Black','Blue'],designs:['Head-heavy','Even balance','Head-light']},
    socks:{label:'Size',models:['UK 3–6','UK 7–10','UK 11–13'],colors:['White','Black','Grey'],designs:['Crew','Ankle','No-show']},
    cap:{label:'Size',models:['Adjustable','Kids'],colors:['Grey','Black','White','Blue'],designs:['Plain','Logo patch','Mesh back']},
    bag:{label:'Capacity',models:['25 L','18 L','32 L'],colors:['Navy','Black','Grey'],designs:['Backpack','Laptop sleeve','Roll top']},
    hoodie:{label:'Size',models:S5,colors:['Grey','Black','Navy','Red'],designs:['Pullover','Zip-up']},
    pants:{label:'Size',models:S5,colors:['Peach','Red','Black','Grey','Navy'],designs:['Jogger','Track pants','Straight leg']},
    gloves:{label:'Weight',models:['10 oz','12 oz','14 oz','16 oz'],colors:['Black/Gold','Red','Black','Blue'],designs:['Training','Sparring','Bag work']},
    pbag:{label:'Size',models:['4 ft (35 kg)','3 ft (25 kg)','5 ft (45 kg)'],colors:['Black','Red'],designs:['Filled','Unfilled','With bracket']},
    gi:{label:'Size',models:['120 cm','140 cm','160 cm','170 cm','180 cm','190 cm'],colors:['White','Black','Blue'],designs:['Karate','Judo','Taekwondo']},
    belt:{label:'Size',models:['2.2 m','2.6 m','3.0 m'],colors:['White','Yellow','Orange','Green','Blue','Black'],designs:['Plain','Striped']},
    hockey:{label:'Length',models:['36.5 in','37.5 in','34 in (junior)'],colors:['Pink','Blue','Black'],designs:['Mid bow','Low bow','Standard']},
    goggles:{label:'Fit',models:['Adult','Junior'],colors:['Blue','Black','Clear','Pink'],designs:['Clear lens','Mirrored','Tinted']},
    swimcap:{label:'Size',models:['Adult','Junior'],colors:['Orange','Blue','Black','Pink'],designs:['Plain','Dome','Long hair']},
    skates:{label:'Size',models:['UK 3','UK 4','UK 5','UK 6','UK 7','UK 8','UK 9'],colors:['White','Orange','Pink','Black'],designs:['Quad','Inline','Adjustable kids']},
    chelm:{label:'Size',models:['S (51–55 cm)','M (55–59 cm)','L (59–63 cm)'],colors:['Black','White','Red'],designs:['Road','Mountain','Commuter']},
    cglove:{label:'Size',models:['S','M','L','XL'],colors:['Black','Red','Blue'],designs:['Half finger','Full finger']},
    shuttle:{label:'Speed',models:['76','77','78'],colors:['White','Yellow'],designs:['Feather','Nylon']},
    bnet:{label:'Size',models:['6.1 m','5 m'],colors:['Black','Blue/White'],designs:['With poles','Net only']},
    kettle:{label:'Weight',models:['4 kg','8 kg','12 kg','16 kg','24 kg'],colors:['Pink','Teal','Black','Green'],designs:['Vinyl','Cast iron','Competition']},
    band:{label:'Pack',models:['Set of 5','Single band','Loop bands'],colors:['Teal','Pink','Black'],designs:['Tube with handles','Flat loop','Fabric']},
    shaker:{label:'Capacity',models:['700 ml','500 ml'],colors:['White','Black','Blue'],designs:['With mixer ball','With powder box']},
    roller:{label:'Length',models:['33 cm','45 cm','60 cm'],colors:['Black','Blue','Pink'],designs:['Grid','Smooth','Vibrating']},
    hoop:{label:'Size',models:['18 in ring','16 in ring'],colors:['Orange','Black'],designs:['Wall mount','Pole stand','Portable']},
    tshirt:{label:'Size',models:S5,colors:['White','Black','Blue','Red','Grey'],designs:['Crew neck','V-neck','Raglan']},
    set:{label:'Size',models:['XS','S','M','L','XL'],colors:['Blue','Black','Pink','Teal'],designs:['Full length','7/8 length','Shorts set']},
    tracksuit:{label:'Size',models:S5,colors:['Mint','Black','Navy','Grey'],designs:['Hooded','Zip jacket']},
    shorts:{label:'Size',models:S5,colors:['Navy','Black','Grey','Red'],designs:['5 in','7 in','9 in']},
    vnet:{label:'Size',models:['9.5 × 1 m','8 × 1 m'],colors:['Yellow/Blue','Black'],designs:['Tournament','Beach','Practice']},
    chelmet:{label:'Size',models:['S','M','L'],colors:['Green','Navy','Blue','Maroon'],designs:['Steel grille','Titanium grille']},
    duffel:{label:'Capacity',models:['40 L','30 L','55 L'],colors:['Camo','Black','Navy'],designs:['Duffel','Barrel','Backpack straps']},
    tset:{label:'Grip size',models:['G2','G3'],colors:['Red','Blue','Black'],designs:['Starter set','Family set']},
    kit:{label:'Size',models:['Senior','Youth','Junior'],colors:['Navy','Black','Blue'],designs:['Standard','Pro']},
    tkit:{label:'Sizes',models:['Mixed S–XL','All M','All L'],colors:['Blue','Red','Black','Yellow'],designs:['Plain','With numbers','With names and numbers']},
    knee:{label:'Size',models:['S','M','L','XL'],colors:['Black','White','Blue'],designs:['Pair','Single']},
    bglove:{label:'Size',models:['Men','Youth','Boys'],colors:['White','Black','Blue'],designs:['Standard','Pro grip']},
    cone:{label:'Pack',models:['Set as listed'],colors:['Orange','Yellow','Blue'],designs:['Standard']},
    rope:{label:'Length',models:['Adjustable 3 m'],colors:['Black','Blue','Pink'],designs:['Speed cable','Weighted']},
    stumps:{label:'Size',models:['Full size','Junior'],colors:['Natural willow'],designs:['With bails','With spring base']}
  };
  const COLOR_HEX={'Orange':'#ff6a1a','Black/Gold':'linear-gradient(135deg,#111 50%,#d4a72c 50%)','Blue/White':'linear-gradient(135deg,#1f4fd1 50%,#fff 50%)','White/Black':'linear-gradient(135deg,#fff 50%,#111 50%)','Fluoro yellow':'#d6ec3a','Optic yellow':'#d6ec3a','White':'#ffffff','Red':'#c21d2a','Pink':'#ec4899','Blue':'#1f4fd1','Black':'#111111','Natural willow':'#e8cf9a','Black grip':'linear-gradient(135deg,#e8cf9a 50%,#111 50%)','Blue grip':'linear-gradient(135deg,#e8cf9a 50%,#1f4fd1 50%)','Green':'#16a34a','Grey':'#8a94a6','Purple':'#7c3aed','Teal':'#0d9488','Red/Black':'linear-gradient(135deg,#c21d2a 50%,#111 50%)','Yellow/Blue':'linear-gradient(135deg,#f5c518 50%,#1f4fd1 50%)','Navy':'#1e2a4a','Peach':'#e8a598','Yellow':'#f5c518','Mint':'#b8f0c8','Camo':'linear-gradient(135deg,#4d5b3a 33%,#8b7d57 33% 66%,#2f3a24 66%)','Clear':'linear-gradient(135deg,#e5eef7,#fff)','Maroon':'#7f1d1d','Rainbow':'conic-gradient(#ef4444,#f59e0b,#22c55e,#3b82f6,#a855f7,#ef4444)'};
  /* a product can set its own options (p.opts) on top of the ones for its kind */
  const variantsOf=p=>{const v=VARIANTS[p.d]||{label:'Model',models:['Standard'],colors:['Standard'],designs:['Standard']};return p.opts?Object.assign({},v,p.opts):v};
  const swatch=name=>COLOR_HEX[name]||'#ccc';
  /* a choice is {m,c,d}: indexes into models, colors, designs */
  const optText=(p,o)=>{if(!o)return '';const v=variantsOf(p);return [v.models[o.m|0],v.colors[o.c|0],v.designs[o.d|0]].filter(Boolean).join(' · ')};
  const keyOf=(id,o)=>[id,(o&&o.m)|0,(o&&o.c)|0,(o&&o.d)|0].join('~');
  const parseKey=k=>{const a=String(k).split('~');return{id:+a[0],o:{m:+a[1]||0,c:+a[2]||0,d:+a[3]||0}}};
  /* smart search: any case, plurals, part words, synonyms, spelling mistakes, brands and categories.
     Every word typed must match the product somewhere; name and category matches rank first. */
  const norm=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const stem=w=>w.length<4?w:/ies$/.test(w)?w.slice(0,-3)+'y':/(ss|us)$/.test(w)?w:/(ches|shes|xes)$/.test(w)?w.slice(0,-2):/s$/.test(w)?w.slice(0,-1):w;
  /* what a typed word also means (one way: "shoe" finds boots, but "boot" finds only boots) */
  const SYN={
    shoe:['footwear','sneaker','boot','trainer'],sneaker:['sneaker','shoe','footwear'],kick:['shoe','footwear'],trainer:['trainer','shoe'],footwear:['shoe','sneaker','boot','trainer'],
    running:['running','athletics'],athletic:['athletics','running'],athletics:['athletics','running'],track:['track','athletics'],marathon:['running'],
    kabadi:['kabaddi'],uniform:['jersey','kit'],footware:['footwear','shoe','sneaker','boot','trainer'],
    football:['soccer'],soccer:['football'],racket:['racquet'],racquet:['racket'],
    tshirt:['t shirt','jersey'],tee:['t shirt'],shirt:['t shirt','jersey'],
    sportswear:['clothing','sock','footwear'],wear:['sportswear','clothing','sock','footwear'],clothing:['sportswear'],clothe:['sportswear','clothing'],apparel:['sportswear','clothing'],
    pant:['jogger','track'],trouser:['jogger','track pant'],jogger:['track pant'],lower:['track pant','jogger'],
    accessory:['accessories'],accessorie:['accessories'],gym:['fitness'],workout:['fitness'],exercise:['fitness'],
    bike:['cycling'],bicycle:['cycling'],cycle:['cycling'],cyclist:['cycling'],pool:['swimming'],swimwear:['swimming'],
    rollerblade:['skates','inline'],skateboard:['skating'],box:['boxing'],mma:['boxing','martial'],karate:['martial','karate'],judo:['martial'],taekwondo:['martial'],kungfu:['martial'],
    weight:['weights','dumbbell','kettlebell'],dumbell:['dumbbell'],water:['bottle'],shaker:['shaker'],bottle:['bottle','shaker'],
    yoga:['yoga'],stick:['stick','hockey'],cricket:['cricket'],kit:['kit'],
    /* brand spellings people type */
    lining:['li ning'],liing:['li ning'],ua:['under armour'],armor:['armour'],nb:['new balance'],newbalance:['new balance'],
    skecher:['skechers'],sketcher:['skechers'],sketchers:['skechers'],addidas:['adidas'],adiddas:['adidas'],rebok:['reebok'],
    kipsta:['kipsta'],kalenji:['kalenji'],domyos:['domyos'],btwin:['btwin'],
    equipment:['equipment'],accessories:['accessories'],fitness:['fitness'],clothes:['clothing'],dress:['clothing','sportswear']
  };
  const STOP=new Set(['sport','sports','for','the','and','with','a','of','in','item','product','gear','all','buy','online','best','price','prices','priced','cost','costs','range','rupee','rupees','rs','inr','only','show','me','pair','pairs','under','below','above','over','than','less','upto','within']);
  const COLORS=new Set(Object.keys(COLOR_HEX).flatMap(k=>norm(k).split(' ')));
  const alts=w=>{const s=stem(w);return [...new Set([w,s,...(SYN[w]||SYN[s]||[])])]};
  const FC=new Map();
  const fields=p=>{if(FC.has(p.id))return FC.get(p.id);const v=variantsOf(p);
    const f={name:norm(p.name),cat:norm(p.cat+' '+p.sub+' '+deptOf(p)),brand:norm(p.brand),sport:norm(p.sport+' '+typeOf[p.d]),type:norm(typeOf[p.d]),rest:norm([p.info,v.models.join(' '),v.colors.join(' '),v.designs.join(' ')].join(' '))};
    FC.set(p.id,f);return f};
  /* a word matches a field if it starts any word there (short words) or appears inside it (3+ letters) */
  const hit=(f,a)=>a.length<3?(' '+f).includes(' '+a):f.includes(a);
  const searchText=p=>{const f=fields(p);return [f.name,f.brand,f.cat,f.sport,f.rest].join(' ')};
  /* spelling: words in the catalogue within 1 letter (2 for long words) of what was typed */
  /* edit distance; swapped neighbouring letters count as one mistake */
  const lev=(a,b,max)=>{if(Math.abs(a.length-b.length)>max)return max+1;let pp=null,prev=[...Array(b.length+1).keys()];
    for(let i=1;i<=a.length;i++){const cur=[i];let best=i;for(let j=1;j<=b.length;j++){cur[j]=Math.min(prev[j]+1,cur[j-1]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));
      if(pp&&i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])cur[j]=Math.min(cur[j],pp[j-2]+1);best=Math.min(best,cur[j])}if(best>max)return max+1;pp=prev;prev=cur}return prev[b.length]};
  let VOCAB=null;
  const vocab=()=>VOCAB||(VOCAB=[...new Set(products.flatMap(p=>searchText(p).split(' ')).filter(w=>w.length>=3&&!/^\d/.test(w)))]);
  const fixWord=w=>{if(w.length<4)return[];const max=w.length>=7?2:1;const out=[];
    for(const v of vocab()){if(lev(w,v,max)<=max||(v.length>w.length&&w.length>=5&&lev(w,v.slice(0,w.length),1)<=1))out.push(v)}return out};
  let lastFix='',lastPrice=null;
  const anyHit=a=>products.some(p=>{const f=fields(p);return a.some(x=>hit(f.name,x)||hit(f.cat,x)||hit(f.brand,x)||hit(f.sport,x)||hit(f.rest,x))});
  /* prices typed in a search: "shoes under 500", "bat below ₹2,000", "500 to 1000", "above 2.5k", "cheap shoes".
     The price part is taken out of the words and used as a price range instead. */
  const AMT='(?:₹|\\brs\\.?|\\binr\\b)?\\s*(\\d[\\d,]*(?:\\.\\d+)?)\\s*(k(?![a-z]))?(?:\\s*(?:₹|rs\\b\\.?|rupees?\\b|inr\\b|\\/-))?';
  const amt=(n,k)=>Math.round(parseFloat(n.replace(/,/g,''))*(k?1000:1));
  const PRICE_RULES=[
    ['(?:between|from)?\\s*'+AMT+'\\s*(?:-|–|to|and)\\s*'+AMT,m=>{const a=amt(m[1],m[2]),b=amt(m[3],m[4]);return{min:Math.min(a,b),max:Math.max(a,b)}}],
    ['(?:under|below|less than|lesser than|lower than|cheaper than|within|up ?to|max(?:imum)?|not more than|at most|for|at|around|about|<=?)\\s*'+AMT,m=>({max:amt(m[1],m[2])})],
    [AMT+'\\s*(?:and|or|&)?\\s*(?:under|below|less|lower)\\b',m=>({max:amt(m[1],m[2])})],
    ['(?:above|over|more than|greater than|costlier than|>)\\s*'+AMT,m=>({min:amt(m[1],m[2])+1})],
    ['(?:from|starting(?: from| at)?|min(?:imum)?|at least|>=)\\s*'+AMT,m=>({min:amt(m[1],m[2])})],
    [AMT+'\\s*(?:\\+|(?:and|or) (?:above|more|over)|onwards?)',m=>({min:amt(m[1],m[2])})],
    ['(?:₹|\\brs\\.?|\\binr\\b)\\s*(\\d[\\d,]*(?:\\.\\d+)?)\\s*(k(?![a-z]))?',m=>({max:amt(m[1],m[2])})]
  ].map(([re,f])=>[new RegExp(re,'i'),f]);
  const CHEAP=/\b(?:cheap(?:est)?|budget|affordable|low[- ]?(?:cost|price|priced|budget)|economical|inexpensive|pocket[- ]friendly)\b/i;
  const parsePrice=q=>{
    let s=' '+String(q||'').toLowerCase()+' ',min=0,max=Infinity,found=false;
    for(const [re,f] of PRICE_RULES){const m=s.match(re);if(!m)continue;const r=f(m);
      /* small numbers without ₹ are sizes or weights ("under 10 kg", "size 5 to 7"), not prices */
      if(!/₹|\brs\b|inr|rupee/.test(m[0])&&[r.min,r.max].every(v=>v==null||v<50))continue;
      if(r.min!=null)min=Math.max(min,r.min);if(r.max!=null)max=Math.min(max,r.max);found=true;s=s.replace(m[0],' ')}
    if(CHEAP.test(s)){s=s.replace(CHEAP,' ');if(!found)max=999;found=true}
    return{rest:s.replace(/\s+/g,' ').trim(),price:found?{min,max}:null};
  };
  const priceLabel=r=>!r?'':r.min>0&&r.max<Infinity?(r.min===r.max?money(r.min):money(r.min)+' – '+money(r.max)):r.max<Infinity?'up to '+money(r.max):(r.min-1)%50===0?'above '+money(r.min-1):money(r.min)+' and above';
  const inPrice=(p,r)=>!r||(p.price>=r.min&&p.price<=r.max);
  const search=q=>{
    lastFix='';lastPrice=null;
    const pr=parsePrice(q);
    /* brand names typed as two words ("li-ning", "li ning") are searched as one, so "li" alone doesn't match "lightweight" */
    let words=norm(pr.rest).replace(/\bli ?n?ing\b/g,'lining').split(' ').filter(Boolean);
    const kept=words.filter(w=>!STOP.has(w));if(kept.length||pr.price)words=kept;
    const top=l=>l.sort((a,b)=>b.rev*b.rate-a.rev*a.rate);
    let res;
    if(!words.length)res=pr.price?top(products.slice()):[];
    else res=matchWords(words,pr.rest);
    /* "shoes 500": a plain number that matched nothing is read as the highest price */
    if(!res.length&&!pr.price){const nums=words.filter(w=>/^\d+$/.test(w)&&+w>=50);
      if(nums.length){pr.price={min:0,max:+nums[nums.length-1]};words=words.filter(w=>!nums.includes(w));lastFix='';res=words.length?matchWords(words,words.join(' ')):top(products.slice())}}
    lastPrice=pr.price;
    return res.filter(p=>inPrice(p,pr.price));
  };
  const matchWords=(words,text)=>{
    let fixed=false;
    const plan=words.map(w=>{let a=alts(w);if(!anyHit(a)){const f=fixWord(stem(w)).concat(fixWord(w));if(f.length){fixed=true;a=[...new Set(f)];return{w,a,shown:f.sort((x,y)=>lev(stem(w),x,3)-lev(stem(w),y,3))[0]}}}return{w,a,shown:w}});
    if(fixed)lastFix=plan.map(x=>x.shown).join(' ');
    const nq=norm(fixed?lastFix:text);
    const wholeCat=[...CATS,...SUBS].find(c=>norm(c)===nq||stem(norm(c).replace(/^sports /,''))===stem(nq.replace(/^sports /,'')));
    let res=products.map(p=>{
      const f=fields(p);let score=0,weak=false;
      for(const {w,a} of plan){
        let s=0;
        if(a.some(x=>hit(f.name,x)))s=a.some(x=>(' '+f.name).includes(' '+x))?6:5;
        if(s<5&&a.some(x=>hit(f.cat,x)))s=5;
        if(s<4&&a.some(x=>(" "+f.brand).includes(" "+x)))s=4;
        if(s<3&&a.some(x=>hit(f.sport,x)))s=3;
        if(!s&&a.some(x=>hit(f.rest,x)))s=COLORS.has(w)?3:1;
        if(!s)return null;if(s<3)weak=true;score+=s;
        /* the word names what the product is (kit, shoe, gloves...): rank real kits above "kit bag" */
        if(a.some(x=>hit(f.type,x)))score+=3;
      }
      if(wholeCat&&(p.cat===wholeCat||p.sub===wholeCat))score+=20;
      if(f.name.startsWith(nq))score+=4;
      return{p,score,weak};
    }).filter(Boolean);
    /* when some products match by name, category, brand or sport, drop ones that only matched small print */
    if(res.some(x=>!x.weak))res=res.filter(x=>!x.weak);
    /* a footwear word (shoes, sneakers, trainers, boots) means footwear: a "shoe bag" or a "Trainer" ball is left out
       when real footwear matches ("shoe bag" still finds the bag, because no shoe matches "bag") */
    const FOOT=['shoe','sneaker','footwear','trainer','boot'];
    if(plan.some(x=>x.a.some(a=>FOOT.some(f=>a===f||a===f+'s')))&&res.some(x=>x.p.cat==='Sports Shoes')
      &&!res.some(x=>x.p.cat!=='Sports Shoes'&&norm(x.p.name).includes(nq)))   /* unless a product's own name was typed */
      res=res.filter(x=>x.p.cat==='Sports Shoes');
    return res.sort((a,b)=>b.score-a.score||b.p.rev*b.p.rate-a.p.rev*a.p.rate).map(x=>x.p);
  };
  /* the corrected words used by the last search, if the spelling was fixed ('' otherwise) */
  const didYouMean=()=>lastFix;
  const SUBS=[...new Set(products.map(p=>p.sub))];
  /* categories and sub-categories whose name matches what was typed, with product counts */
  const searchPrice=()=>lastPrice&&{min:lastPrice.min,max:lastPrice.max===Infinity?null:lastPrice.max,label:priceLabel(lastPrice)};
  const catsFor=q=>{const words=norm(parsePrice(q).rest).split(' ').filter(w=>w&&!STOP.has(w));if(!words.length)return[];
    const m=c=>{const f=norm(c);return words.every(w=>alts(w).some(a=>hit(f,a)))};
    return [...CATS.filter(m).map(c=>({label:c,cat:c,count:products.filter(p=>p.cat===c).length})),
      ...SUBS.filter(m).filter(s=>!CATS.includes(s)).map(s=>{const l=products.filter(p=>p.sub===s);return{label:s,cat:l[0].cat,sub:s,count:l.length}})]};

  /* storage (may be unavailable in some browsers: everything falls back to empty) */
  const read=(k,d)=>{try{const v=JSON.parse(localStorage.getItem(k));return v==null?d:v}catch(e){return d}};
  /* every save also tells api.js (if loaded) so it can copy the change to the server */
  const write=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}try{if(window.VGSync)window.VGSync(k,v)}catch(e){}};
  const getUser=()=>{try{return localStorage.getItem('vg-user')||sessionStorage.getItem('vg-user')||''}catch(e){return ''}};

  const getCart=()=>read('fc-cart',{})||{};
  const setCart=c=>write('fc-cart',c);
  /* returns false when the product is out of stock (nothing is added); the quantity never goes above the stock */
  const addToCart=(id,n=1,o)=>{const p=byId(id);if(!p||p.retired||!inStock(p))return false;const c=getCart();const k=keyOf(id,o);
    const s=stockOf(p),others=Object.keys(c).filter(x=>x!==k&&parseKey(x).id==p.id).reduce((t,x)=>t+c[x],0);
    const before=c[k]||0;c[k]=before+n;if(s!==null)c[k]=Math.max(0,Math.min(c[k],s-others));if(!c[k])delete c[k];setCart(c);return (c[k]||0)>before};
  const cartLines=()=>{const c=getCart();return Object.keys(c).map(k=>{const x=parseKey(k);const p=byId(x.id);return p&&!p.retired&&c[k]>0?{key:k,p,qty:c[k],opt:x.o}:null}).filter(Boolean)};
  const cartTotals=()=>{const sub=cartLines().reduce((s,l)=>s+l.p.price*l.qty,0);const ship=sub===0||sub>=FREE_SHIP?0:SHIP_FEE;return{sub,ship,total:sub+ship}};

  const getWish=()=>read('vg-wish',[])||[];
  const inWish=id=>getWish().includes(+id);
  const toggleWish=id=>{id=+id;const w=getWish();const i=w.indexOf(id);if(i<0)w.push(id);else w.splice(i,1);write('vg-wish',w);return i<0};

  const getOrders=()=>read('vg-orders',null);
  const totalsOf=lines=>{const sub=lines.reduce((s,l)=>s+l.p.price*l.qty,0);const ship=sub===0||sub>=FREE_SHIP?0:SHIP_FEE;return{sub,ship,total:sub+ship}};
  const saveOrders=o=>write('vg-orders',o);
  /* opts: {lines:[{p,qty}] (default: the cart), address, payment:{method,label,paid}, fromCart} */
  const placeOrder=(opts={})=>{
    const fromCart=!opts.lines;const lines=opts.lines||cartLines();if(!lines.length||lines.some(l=>isSoon(l.p)))return null;   /* Coming Soon: never ordered */
    const t=totalsOf(lines);const orders=getOrders()||[];
    const o={id:'VG-'+String(Date.now()).slice(-6),date:new Date().toISOString(),items:lines.map(l=>({id:l.p.id,qty:l.qty,price:l.p.price,opt:l.opt||{m:0,c:0,d:0}})),
      sub:t.sub,ship:t.ship,total:t.total,address:opts.address||null,payment:opts.payment||{method:'cod',label:'Cash on delivery',paid:false}};
    orders.unshift(o);saveOrders(orders);
    if(fromCart||opts.clearCart)setCart({});
    return o;
  };
  const findOrder=id=>(getOrders()||[]).find(o=>o.id===id);
  const updateOrder=(id,fn)=>{const orders=getOrders()||[];const o=orders.find(x=>x.id===id);if(!o)return null;fn(o);saveOrders(orders);return o};
  /* delivery status: cancelled wins; otherwise the status the shop owner set (it never changes by itself).
     A new order is Pending until the owner confirms it. */
  const ORDER_FLOW=['Pending','Confirmed','Processing','Shipped','Out for Delivery','Delivered'];
  const statusOf=o=>o.cancelled?'Cancelled':(ORDER_FLOW.includes(o.status)?o.status:'Pending');
  /* an order paid online is cancelled by the shop (it refunds the payment), not by the customer */
  const canCancel=o=>['Pending','Confirmed','Processing'].includes(statusOf(o))&&!(o.payment&&o.payment.method==='online'&&o.payment.paid);
  const cancelOrder=(id,reason)=>updateOrder(id,o=>{if(canCancel(o)){o.cancelled={date:new Date().toISOString(),reason:reason||'',refund:o.payment&&o.payment.paid?o.total:0}}});
  const rateOrder=(id,stars,comment)=>updateOrder(id,o=>{o.rating={stars:+stars,comment:comment||'',date:new Date().toISOString()}});
  const deliveryDate=(from,days=4)=>{const d=new Date(from||Date.now());d.setDate(d.getDate()+days);return d.toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short'})};

  /* saved delivery addresses */
  const getAddresses=()=>read('vg-addresses',[])||[];
  const saveAddress=a=>{const list=getAddresses();a.id=a.id||'A'+Date.now();const i=list.findIndex(x=>x.id===a.id);if(i<0)list.unshift(a);else list[i]=a;write('vg-addresses',list);return a};

  /* checkout hand-off between pages: {mode:'buy',id,qty} or {mode:'cart'} */
  const startCheckout=c=>{try{sessionStorage.setItem('vg-checkout',JSON.stringify(c))}catch(e){}location.href='checkout.html'};
  const getCheckout=()=>{try{return JSON.parse(sessionStorage.getItem('vg-checkout'))||{mode:'cart'}}catch(e){return{mode:'cart'}}};

  const getProfile=()=>read('vg-profile',{})||{};
  const setProfile=p=>write('vg-profile',p);
  const logout=()=>{try{localStorage.removeItem('vg-user');sessionStorage.removeItem('vg-user')}catch(e){}location.href='login.html'};

  /* one-time switch from dollars: re-price saved orders at today's rupee prices */
  if(read('vg-cur','')!=='INR'){
    const old=getOrders();
    if(old){old.forEach(o=>{o.items.forEach(i=>{const p=byId(i.id);if(p)i.price=p.price});const sub=o.items.reduce((s,i)=>s+i.price*i.qty,0);o.total=sub+(sub>=FREE_SHIP?0:SHIP_FEE)});write('vg-orders',old)}
    write('vg-cur','INR');
  }

  /* live catalogue from the server's database (prices, stock, new and removed products).
     rows: [{id,name,brand,cat,sub,sport,d,c,price,was,rate,rev,info,tag,stock,active}]
     The lists are changed in place, so every page and helper sees the new values. */
  const FIELDS=['name','brand','cat','sub','sport','d','c','price','was','rate','rev','info','tag','stock'];
  const applyLive=rows=>{
    if(!Array.isArray(rows))return;
    rows.forEach(r=>{
      if(!r||!Number.isInteger(r.id))return;
      let p=products.find(x=>x.id===r.id);
      const gone=retired.findIndex(x=>x.id===r.id);
      if(!p&&gone>=0)p=retired.splice(gone,1)[0];
      if(!p){p={id:r.id,d:'gen',rate:0,rev:0}}
      FIELDS.forEach(k=>{if(r[k]!==undefined)p[k]=r[k]});
      const i=products.indexOf(p);
      if(r.active===false||r.active===0){p.retired=true;if(i>=0)products.splice(i,1);if(!retired.includes(p))retired.push(p)}
      else{p.retired=false;if(i<0)products.push(p)}
    });
    products.sort((a,b)=>a.id-b.id);
    SUBS.splice(0,SUBS.length,...new Set(products.map(p=>p.sub)));
    BRANDS.splice(0,BRANDS.length,...[...new Set(products.map(p=>p.brand))].sort());
    FC.clear();VOCAB=null;
  };
  const allProducts=()=>products.concat(retired).sort((a,b)=>a.id-b.id);
  /* stock: null means the store does not track it (always available) */
  const stockOf=p=>p&&Number.isInteger(p.stock)?p.stock:null;

  window.VG={FREE_SHIP,SHIP_FEE,esc,money,draw,drawing,svg,typeOf,CATS,SUBS,BRANDS,BRAND_INFO,brandInfo,DEPTS,deptOf,inStock,isSoon,whyNot,hasRating,products,byId,applyLive,allProducts,stockOf,discountOf,TIERS,tierOf,cheaperThan,VARIANTS,variantsOf,swatch,optText,keyOf,parseKey,search,didYouMean,searchPrice,parsePrice,catsFor,read,write,getUser,getCart,setCart,addToCart,cartLines,cartTotals,getWish,inWish,toggleWish,getOrders,placeOrder,totalsOf,findOrder,statusOf,canCancel,ORDER_FLOW,cancelOrder,rateOrder,deliveryDate,getAddresses,saveAddress,startCheckout,getCheckout,getProfile,setProfile,logout};
})();
