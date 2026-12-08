/* =====================================================================
   GEARUP PRODUCT CATALOGUE  —  every brand and product the shop sells
   =====================================================================
   This is the only file you need to edit to add brands and products.
   Every page loads it before store.js, and the server reads it too.

   HOW TO ADD A BRAND
     Add one line to BRANDS:  {name:'Brand name', from:'Country', makes:'What it is known for'}

   HOW TO ADD A PRODUCT
     1. Find the category below (for example 'Cricket') and copy a line that looks like your product.
     2. Give it a NEW id that no other product uses (the next free number is in NEXT_ID). Never reuse an id:
        old orders remember products by their id.
     3. Fill in the fields:
          id     unique number
          brand  must be a name from BRANDS
          name   the product name customers see (start it with the brand, like shops do)
          sub    sub-category, for example 'Running Shoes' (a new name makes a new sub-category)
          sport  the sport it is for (used by search)
          d      kind of product: decides the drawing and the size/colour options (see VARIANTS in store.js),
                 for example shoe, boot, jersey, tshirt, shorts, pants, bat, soccer, racket, brack, bag, bottle, mat
          c      main colour of the drawing (#rrggbb)
          price  GEARUP's selling price in rupees
          mrp    (optional) only if GEARUP really sells below the printed MRP: then the shop shows "x% off"
          stock  how many the store has. 0 = out of stock (shown as "Out of stock", cannot be bought)
          info   a short, true description (material, size, what it is good for)
          tag    (optional) 'New' or 'Budget pick'
          soon   (optional) true = Coming Soon: shown in the shop with a "Coming Soon" label, can never be ordered
                 (not even if stock is set). To start selling it, delete ,soon:true and set the real stock.
          opts   (optional) this product's own sizes/colours: {models:[sizes], colors:[...], designs:[...]}
     4. Product photos: save images/products/p<id>-600.jpg and p<id>-1100.jpg.
        Without a photo the shop shows a drawing in the product's colour.

   Ratings are NOT written here: they come only from real customer reviews (see backend).
   Prices are this store's selling prices. Check them against the brand's current MRP before going live.
   ===================================================================== */
(function(){
const BRANDS=[
  {name:'Nike',from:'USA',makes:'Running and football shoes, sportswear'},
  {name:'Adidas',from:'Germany',makes:'Football boots and balls, running shoes, sportswear'},
  {name:'Puma',from:'Germany',makes:'Shoes, sportswear, football'},
  {name:'Reebok',from:'USA',makes:'Training shoes and sportswear'},
  {name:'ASICS',from:'Japan',makes:'Running, tennis and court shoes'},
  {name:'New Balance',from:'USA',makes:'Running shoes'},
  {name:'Skechers',from:'USA',makes:'Running and walking shoes'},
  {name:'Under Armour',from:'USA',makes:'Training clothing and shoes'},
  {name:'K-Swiss',from:'USA',makes:'Court and lifestyle shoes'},
  {name:'Yonex',from:'Japan',makes:'Badminton rackets, shuttles, shoes and clothing'},
  {name:'Li-Ning',from:'China',makes:'Badminton and basketball gear'},
  {name:'Nivia',from:'India',makes:'Footballs, volleyballs, team sports gear'},
  {name:'Cosco',from:'India',makes:'Balls, rackets and sports kits for every budget'},
  {name:'Vector X',from:'India',makes:'Football and team sports gear'},
  {name:'SG',from:'India',makes:'Cricket bats, balls and protective gear'},
  {name:'SS',from:'India',makes:'Cricket bats and kits'},
  {name:'MRF',from:'India',makes:'Premium cricket bats'},
  {name:'Kookaburra',from:'Australia',makes:'Cricket bats and balls'},
  {name:'Shiv Naresh',from:'India',makes:'Cricket whites, kabaddi and team clothing'},
  {name:'Decathlon',from:'France',makes:'Affordable gear for every sport (Kipsta, Kalenji, Domyos, Corength, Nabaiji, Btwin, Outshock)'},
  {name:'Wilson',from:'USA',makes:'Tennis rackets and balls'},
  {name:'Babolat',from:'France',makes:'Tennis rackets'},
  {name:'Head',from:'Austria',makes:'Tennis rackets, balls and bags'},
  {name:'Mikasa',from:'Japan',makes:'Volleyballs'},
  {name:'Spalding',from:'USA',makes:'Basketballs'},
  {name:'Grays',from:'UK',makes:'Hockey sticks and protective gear'},
  {name:'Vixen',from:'India',makes:'Hockey sticks and goalkeeping kits'},
  {name:'Everlast',from:'USA',makes:'Boxing gloves, wraps and bags'},
  {name:'Buddha',from:'Spain',makes:'Boxing and Muay Thai gloves'},
  {name:'Speedo',from:'UK',makes:'Swimwear, goggles and caps'},
  {name:'Arena',from:'Italy',makes:'Swimwear'},
  {name:'Jaspo',from:'India',makes:'Roller skates'},
  {name:'Boldfit',from:'India',makes:'Fitness accessories, yoga mats, bands'},
  {name:'Strauss',from:'India',makes:'Home fitness equipment'},
  {name:'Kore',from:'India',makes:'Dumbbells and home gym sets'},
  {name:'PowerMax Fitness',from:'India',makes:'Treadmills and cardio machines'},
  {name:'Bata',from:'India',makes:'School PT and canvas shoes'},
  {name:'Campus',from:'India',makes:'Budget running and walking shoes'},
  {name:'Sparx',from:'India',makes:'Budget sports shoes'},
  {name:'Asian',from:'India',makes:'Budget running shoes'},
  {name:'Milton',from:'India',makes:'Water bottles'},
  {name:'Balenzia',from:'India',makes:'Socks'},
  {name:'Mizuno',from:'Japan',makes:'Volleyball and running shoes'},
  {name:'Molten',from:'Japan',makes:'Volleyballs and basketballs'},
  {name:'DSC',from:'India',makes:'Cricket bats and protective gear'}
];

/* the next free product id: use it for your new product, then add 1 here */
const NEXT_ID=413;

const PRODUCTS={
  /* ---------- SHOES ---------- */
  'Sports Shoes':[
    // running
    {id:302,brand:'Asian',name:'Asian Wonder-13 running shoes',sub:'Running Shoes',sport:'Running',d:'shoe',c:'#8a94a6',price:500,stock:48,info:'Mesh upper · lightweight EVA sole · for walks, jogs and school sports',tag:'Budget pick',opts:{colors:['Grey','Black','Navy'],designs:['Lace-up']}},
    {id:316,brand:'Campus',name:'Campus lightweight walking shoes',sub:'Running Shoes',sport:'Running',d:'shoe',c:'#1e2a4a',price:649,stock:36,info:'Knit upper · soft cushioned sole · for daily walks',opts:{colors:['Navy','Black','Grey'],designs:['Lace-up','Slip-on']}},
    {id:306,brand:'Campus',name:'Campus Maxico running shoes',sub:'Running Shoes',sport:'Running',d:'shoe',c:'#ff6a1a',price:999,stock:40,info:'Breathable mesh · EVA midsole · for 3–5 km runs',opts:{colors:['Orange','Black','Blue','Grey'],designs:['Road']}},
    {id:311,brand:'Decathlon',name:'Decathlon Kalenji Run Active running shoes',sub:'Running Shoes',sport:'Running',d:'shoe',c:'#1f4fd1',price:1999,stock:30,info:'Cushioned heel · breathable mesh · for regular runs up to 10 km',opts:{colors:['Blue','Black','Grey','White'],designs:['Road']}},
    {id:313,brand:'Decathlon',name:'Decathlon trail running shoes',sub:'Running Shoes',sport:'Running',d:'shoe',c:'#16a34a',price:2299,stock:18,info:'Deep-lug rubber outsole · toe bumper · for hills and muddy tracks',opts:{colors:['Green','Black','Grey'],designs:['Trail']}},
    {id:325,brand:'Reebok',name:'Reebok Energen Plus running shoes',sub:'Running Shoes',sport:'Running',d:'shoe',c:'#111111',price:3299,stock:22,info:'Energen foam midsole · mesh upper · for daily training runs'},
    {id:11,brand:'Nike',name:'Nike Revolution 7 running shoes',sub:'Running Shoes',sport:'Running',d:'shoe',c:'#111111',price:3695,stock:26,info:'Soft foam cushioning · breathable knit · for road running',opts:{colors:['Black','White','Grey'],designs:['Road']}},
    {id:320,brand:'Adidas',name:'Adidas Duramo SL running shoes',sub:'Running Shoes',sport:'Running',d:'shoe',c:'#1e2a4a',price:3999,stock:24,info:'Lightstrike cushioning · mesh upper · everyday running',opts:{colors:['Navy','Black','White'],designs:['Road']}},
    {id:324,brand:'Under Armour',name:'Under Armour Charged Pursuit 3 running shoes',sub:'Running Shoes',sport:'Running',d:'shoe',c:'#c21d2a',price:4499,stock:14,info:'Charged cushioning · lightweight mesh · for road running'},
    {id:321,brand:'ASICS',name:'ASICS Gel-Contend 8 running shoes',sub:'Running Shoes',sport:'Running',d:'shoe',c:'#1f4fd1',price:4999,stock:20,info:'GEL rear-foot cushioning · durable rubber outsole · for beginners and daily runs'},
    {id:297,brand:'Skechers',name:'Skechers GOrun Consistent running shoes',sub:'Running Shoes',sport:'Running',d:'shoe',c:'#1e2a4a',price:4999,stock:16,info:'Lightweight foam · Air-Cooled Goga Mat insole · for jogging and walking'},
    {id:19,brand:'Adidas',name:'Adidas Deerupt Runner shoes',sub:'Running Shoes',sport:'Running',d:'shoe',c:'#8a94a6',price:7999,stock:8,info:'Grid mesh upper · Boost-style cushioned sole · light everyday runner',opts:{colors:['Grey','Black'],designs:['Road']}},
    {id:322,brand:'New Balance',name:'New Balance Fresh Foam 680 v8 running shoes',sub:'Running Shoes',sport:'Running',d:'shoe',c:'#8a94a6',price:8999,stock:10,info:'Fresh Foam midsole · engineered mesh · for long, comfortable runs'},
    {id:323,brand:'Puma',name:'Puma Velocity Nitro 3 running shoes',sub:'Running Shoes',sport:'Running',d:'shoe',c:'#ff6a1a',price:11999,stock:6,info:'Nitro foam · PUMAGRIP rubber outsole · for tempo runs and races'},
    // training and lifestyle
    {id:301,brand:'Bata',name:'Bata canvas PT shoes',sub:'Training Shoes',sport:'Fitness',d:'shoe',c:'#ffffff',price:500,stock:60,info:'Cotton canvas upper · rubber sole · for school PT, drills and daily wear',tag:'Budget pick',opts:{colors:['White','Black','Navy'],designs:['Lace-up','Velcro']}},
    {id:303,brand:'Campus',name:'Campus kids sports shoes with velcro strap',sub:'Training Shoes',sport:'Fitness',d:'shoe',c:'#1f4fd1',price:599,stock:34,info:'Ages 5–12 · easy velcro strap · cushioned rubber sole',opts:{models:['UK 10C','UK 11C','UK 12C','UK 13C','UK 1','UK 2','UK 3'],colors:['Blue','Red','Black'],designs:['Velcro']}},
    {id:307,brand:'Decathlon',name:'Decathlon Domyos 100 fitness shoes',sub:'Training Shoes',sport:'Fitness',d:'shoe',c:'#111111',price:899,stock:28,info:'Flat stable sole for squats · mesh upper · for gym and aerobics',opts:{colors:['Black','Grey','White'],designs:['Gym']}},
    {id:17,brand:'Puma',name:'Puma training sneakers, chunky sole',sub:'Training Shoes',sport:'Fitness',d:'shoe',c:'#ec4899',price:3999,stock:12,info:'Padded collar · thick cushioned sole · for gym and everyday wear',opts:{colors:['White','Pink','Black'],designs:['Low-cut']}},
    {id:326,brand:'Skechers',name:'Skechers GO WALK 7 walking shoes',sub:'Training Shoes',sport:'Fitness',d:'shoe',c:'#111111',price:4499,stock:15,info:'Slip-on · ULTRA GO cushioning · for long walks'},
    {id:20,brand:'K-Swiss',name:'K-Swiss cross-trainer sneakers',sub:'Training Shoes',sport:'Fitness',d:'shoe',c:'#ffffff',price:4999,stock:9,info:'Leather and mesh upper · chunky sole · all-day comfort',opts:{colors:['White','Navy'],designs:['Low-cut']}},
    {id:10,brand:'Nike',name:'Nike Air Max SC sneakers',sub:'Training Shoes',sport:'Fitness',d:'shoe',c:'#ff6a1a',price:6995,stock:10,info:'Visible Max Air heel unit · leather and mesh upper',opts:{colors:['White','Orange','Black'],designs:['Low-cut']}},
    {id:195,brand:'Reebok',name:'Reebok Nano X3 training shoes',sub:'Training Shoes',sport:'Fitness',d:'shoe',c:'#111111',price:11999,stock:5,info:'Stable heel for lifting · flexible forefoot for running and jumps'},
    // football
    {id:304,brand:'Nivia',name:'Nivia practice football studs',sub:'Football Boots',sport:'Football',d:'boot',c:'#111111',price:699,stock:40,info:'Moulded rubber studs · synthetic upper · for school grounds and practice'},
    {id:254,brand:'Vector X',name:'Vector X rubber-stud football boots',sub:'Football Boots',sport:'Football',d:'boot',c:'#1f4fd1',price:899,stock:32,info:'Rubber studs · synthetic upper · for grass and hard grounds'},
    {id:312,brand:'Nivia',name:'Nivia Carbonite football studs',sub:'Football Boots',sport:'Football',d:'boot',c:'#c21d2a',price:1499,stock:22,info:'Firm-ground studs · synthetic leather upper · for grass pitches'},
    {id:115,brand:'Decathlon',name:'Decathlon Kipsta futsal shoes',sub:'Football Boots',sport:'Football',d:'boot',c:'#1f4fd1',price:1499,stock:20,info:'Flat non-marking gum sole · for indoor courts and futsal'},
    {id:327,brand:'Puma',name:'Puma Ultra Play FG football boots',sub:'Football Boots',sport:'Football',d:'boot',c:'#f5c518',price:4499,stock:12,info:'Lightweight upper · firm-ground studs · for speed players'},
    {id:18,brand:'Adidas',name:'Adidas Predator Club football boots',sub:'Football Boots',sport:'Football',d:'boot',c:'#111111',price:6999,stock:8,info:'Grip-texture upper for ball control · firm-ground studs'},
    // cricket
    {id:309,brand:'Vector X',name:'Vector X cricket shoes, rubber studs',sub:'Cricket Shoes',sport:'Cricket',d:'shoe',c:'#e9e4d4',price:949,stock:24,info:'Rubber studs for hard pitches · padded heel · tennis-ball and leather-ball cricket',opts:{colors:['White'],designs:['Rubber studs']}},
    {id:106,brand:'SG',name:'SG cricket spikes shoes',sub:'Cricket Shoes',sport:'Cricket',d:'shoe',c:'#e9e4d4',price:2499,stock:12,info:'Metal spikes · cushioned heel for fast bowlers',opts:{colors:['White'],designs:['Spikes']}},
    // court: badminton, volleyball, tennis
    {id:305,brand:'Sparx',name:'Sparx non-marking indoor court shoes',sub:'Court Shoes',sport:'Badminton',d:'shoe',c:'#ffffff',price:749,stock:30,info:'Non-marking rubber sole · for badminton, table tennis and indoor games',opts:{colors:['White','Blue','Black'],designs:['Low-cut']}},
    {id:308,brand:'Nivia',name:'Nivia Hy-Court badminton shoes',sub:'Court Shoes',sport:'Badminton',d:'shoe',c:'#16a34a',price:1299,stock:26,info:'Gum rubber sole · toe guard · grippy on wooden courts',opts:{colors:['White','Green','Blue'],designs:['Low-cut']}},
    {id:310,brand:'Nivia',name:'Nivia volleyball shoes, gum sole',sub:'Court Shoes',sport:'Volleyball',d:'shoe',c:'#f5c518',price:1399,stock:18,info:'Gum rubber grip · cushioned heel for jumps · mid-foot strap',opts:{colors:['Yellow','White','Blue'],designs:['Low-cut','Mid-cut']}},
    {id:142,brand:'Li-Ning',name:'Li-Ning cushioned badminton shoes',sub:'Court Shoes',sport:'Badminton',d:'shoe',c:'#ffffff',price:2499,stock:14,info:'Non-marking sole · side support for quick steps',opts:{colors:['White','Blue','Red'],designs:['Low-cut']}},
    {id:124,brand:'ASICS',name:'ASICS Gel-Rocket 11 volleyball shoes',sub:'Court Shoes',sport:'Volleyball',d:'shoe',c:'#f5c518',price:5999,stock:7,info:'GEL cushioning · gum rubber outsole · for indoor volleyball and badminton'},
    {id:315,brand:'Yonex',name:'Yonex Power Cushion badminton shoes',sub:'Court Shoes',sport:'Badminton',d:'shoe',c:'#1f4fd1',price:6990,stock:6,info:'Power Cushion heel · round sole for fast footwork · non-marking',opts:{colors:['Blue','White','Red'],designs:['Low-cut']}},
    {id:151,brand:'ASICS',name:'ASICS Gel-Dedicate 8 tennis shoes',sub:'Tennis Shoes',sport:'Tennis',d:'shoe',c:'#16a34a',price:5999,stock:8,info:'Durable toe guard · GEL cushioning · for hard courts'},
    // basketball
    {id:275,brand:'Nivia',name:'Nivia basketball shoes, mid-top',sub:'Basketball Shoes',sport:'Basketball',d:'shoe',c:'#1e2a4a',price:1449,stock:20,info:'Rubber outsole for outdoor courts · padded collar'},
    {id:314,brand:'Li-Ning',name:'Li-Ning basketball shoes, high-top',sub:'Basketball Shoes',sport:'Basketball',d:'shoe',c:'#111111',price:3499,stock:10,info:'High-top ankle support · cushioned heel · herringbone grip'},
    {id:131,brand:'Nike',name:'Nike Precision 6 basketball shoes',sub:'Basketball Shoes',sport:'Basketball',d:'shoe',c:'#c21d2a',price:4995,stock:9,info:'Lightweight foam · herringbone traction for quick cuts'},
    // other sports
    {id:173,brand:'Nivia',name:'Nivia kabaddi shoes with grip sole',sub:'Kabaddi Shoes',sport:'Kabaddi',d:'shoe',c:'#c21d2a',price:799,stock:18,info:'Lightweight · soft sole for mats'},
    {id:165,brand:'Decathlon',name:'Decathlon field hockey shoes',sub:'Hockey Shoes',sport:'Hockey',d:'shoe',c:'#111111',price:1999,stock:10,info:'Short rubber studs for astro turf · reinforced toe'},
    {id:181,brand:'Nivia',name:'Nivia sprint track spikes',sub:'Athletics Spikes',sport:'Running',d:'shoe',c:'#f5c518',price:1699,stock:12,info:'6 removable spikes · for 100–400 m'},
    {id:214,brand:'Decathlon',name:'Decathlon Van Rysel road cycling shoes',sub:'Cycling Shoes',sport:'Cycling',d:'shoe',c:'#ffffff',price:3999,stock:6,info:'Stiff sole for cleats · ratchet strap closure'},
    {id:224,brand:'Everlast',name:'Everlast high-top boxing shoes',sub:'Boxing Shoes',sport:'Boxing',d:'shoe',c:'#c21d2a',price:3999,stock:6,info:'Thin grippy sole · ankle support'},
    {id:350,brand:'Nike',name:'Nike Downshifter 13 running shoes',sub:'Running Shoes',sport:'Running',d:'shoe',c:'#111111',price:3995,stock:0,info:'Mesh upper · foam midsole · rubber outsole for road running',tag:'New',soon:true},
    {id:351,brand:'Nike',name:'Nike Pegasus 41 running shoes',sub:'Running Shoes',sport:'Running',d:'shoe',c:'#1f4fd1',price:11895,stock:0,info:'ReactX foam · Air Zoom units · daily road training',soon:true},
    {id:352,brand:'Adidas',name:'Adidas Runfalcon 5 running shoes',sub:'Running Shoes',sport:'Running',d:'shoe',c:'#ffffff',price:4299,stock:0,info:'Breathable mesh · Cloudfoam cushioning · everyday runs',soon:true},
    {id:353,brand:'Puma',name:'Puma Softride Pro running shoes',sub:'Running Shoes',sport:'Running',d:'shoe',c:'#1e2a4a',price:4999,stock:0,info:'SoftFoam+ sockliner · lightweight · gym and jogging',soon:true},
    {id:354,brand:'ASICS',name:'ASICS Gel-Kayano 31 running shoes',sub:'Running Shoes',sport:'Running',d:'shoe',c:'#1f4fd1',price:15999,stock:0,info:'Stability shoe · FF Blast Plus foam · long-distance runs',soon:true},
    {id:355,brand:'New Balance',name:'New Balance 520 v8 running shoes',sub:'Running Shoes',sport:'Running',d:'shoe',c:'#1e2a4a',price:5999,stock:0,info:'Mesh upper · cushioned midsole · beginner runners',soon:true},
    {id:356,brand:'Skechers',name:'Skechers Max Cushioning Elite 2.0 running shoes',sub:'Running Shoes',sport:'Running',d:'shoe',c:'#111111',price:9999,stock:0,info:'Thick Hyper Burst cushioning · long walks and runs',soon:true},
    {id:357,brand:'Adidas',name:'Adidas Copa Pure 2 Club FG football boots',sub:'Football Boots',sport:'Football',d:'boot',c:'#ffffff',price:3999,stock:0,info:'Synthetic upper · firm-ground studs',soon:true},
    {id:358,brand:'Nike',name:'Nike Mercurial Vapor 15 Club football boots',sub:'Football Boots',sport:'Football',d:'boot',c:'#c21d2a',price:4995,stock:0,info:'Light synthetic upper · multi-ground studs · for speed',soon:true},
    {id:359,brand:'Puma',name:'Puma Future 7 Play FG/AG football boots',sub:'Football Boots',sport:'Football',d:'boot',c:'#1f4fd1',price:4999,stock:0,info:'Stretch knit collar · firm and artificial ground',soon:true},
    {id:360,brand:'ASICS',name:'ASICS Gel-Peake cricket shoes',sub:'Cricket Shoes',sport:'Cricket',d:'shoe',c:'#ffffff',price:6999,stock:0,info:'Rubber pimple sole · GEL cushioning · for turf and matting wickets',soon:true},
    {id:361,brand:'Mizuno',name:'Mizuno Wave Lightning Z8 volleyball shoes',sub:'Court Shoes',sport:'Volleyball',d:'shoe',c:'#1f4fd1',price:11999,stock:0,info:'Indoor court shoe · non-marking rubber sole · light and fast',soon:true},
    {id:362,brand:'Yonex',name:'Yonex Eclipsion Z3 badminton shoes',sub:'Court Shoes',sport:'Badminton',d:'shoe',c:'#ffffff',price:9990,stock:0,info:'Power Cushion+ · stable for fast court movement',soon:true}
  ],

  /* ---------- CLOTHING ---------- */
  'Sportswear':[
    {id:49,brand:'Decathlon',name:'Decathlon Domyos dry-fit training T-shirt',sub:'T-Shirts',sport:'Fitness',d:'tshirt',c:'#ffffff',price:299,stock:80,info:'Quick-dry polyester · regular fit · S–XXL',tag:'Budget pick'},
    {id:330,brand:'Nike',name:'Nike Dri-FIT training T-shirt',sub:'T-Shirts',sport:'Fitness',d:'tshirt',c:'#111111',price:1795,stock:30,info:'Dri-FIT sweat-wicking fabric · regular fit'},
    {id:331,brand:'Under Armour',name:'Under Armour Tech 2.0 T-shirt',sub:'T-Shirts',sport:'Fitness',d:'tshirt',c:'#1e2a4a',price:1999,stock:24,info:'UA Tech fabric · quick-dry · anti-odour'},
    {id:2,brand:'Nivia',name:'Nivia basketball jersey',sub:'Jerseys',sport:'Basketball',d:'jersey',c:'#111111',price:499,stock:40,info:'Breathable mesh · sleeveless · S–XXL'},
    {id:5,brand:'Adidas',name:'Adidas Entrada 22 football jersey',sub:'Jerseys',sport:'Football',d:'jersey',c:'#111111',price:1499,stock:28,info:'AEROREADY moisture-absorbing fabric · regular fit'},
    {id:53,brand:'Decathlon',name:'Decathlon Kalenji running shorts',sub:'Shorts',sport:'Running',d:'shorts',c:'#1e2a4a',price:399,stock:50,info:'Light quick-dry fabric · inner brief · key pocket'},
    {id:333,brand:'Puma',name:'Puma training shorts',sub:'Shorts',sport:'Fitness',d:'shorts',c:'#111111',price:999,stock:30,info:'dryCELL fabric · elastic waist · side pockets'},
    {id:50,brand:'Puma',name:'Puma women\'s track pants',sub:'Track Pants',sport:'Fitness',d:'pants',c:'#c21d2a',price:1799,stock:20,info:'Soft cotton blend · ribbed cuffs · side pockets',opts:{colors:['Red','Black','Grey']}},
    {id:26,brand:'Reebok',name:'Reebok women\'s joggers',sub:'Track Pants',sport:'Fitness',d:'pants',c:'#e8a598',price:1999,stock:16,info:'Relaxed fit · elastic waist and cuffs',opts:{colors:['Peach','Black','Grey']}},
    {id:332,brand:'Adidas',name:'Adidas Tiro track pants',sub:'Track Pants',sport:'Football',d:'pants',c:'#111111',price:2999,stock:18,info:'AEROREADY fabric · zip ankles · slim fit',opts:{colors:['Black','Navy']}},
    {id:52,brand:'Puma',name:'Puma men\'s tracksuit',sub:'Tracksuits',sport:'Fitness',d:'tracksuit',c:'#b8f0c8',price:3499,stock:10,info:'Jacket and pants · soft knit fabric',opts:{colors:['Mint','Black','Navy']}},
    {id:25,brand:'Nike',name:'Nike Club Fleece pullover hoodie',sub:'Hoodies',sport:'Fitness',d:'hoodie',c:'#8a94a6',price:3495,stock:12,info:'Brushed-back fleece · kangaroo pocket'},
    {id:51,brand:'Decathlon',name:'Decathlon Domyos sports bra and leggings set',sub:'Activewear Sets',sport:'Fitness',d:'set',c:'#1f4fd1',price:1199,stock:22,info:'Medium-support sports bra · high-waist stretch leggings'},
    {id:394,brand:'Adidas',name:'Adidas Tiro 24 training jersey',sub:'Jerseys',sport:'Football',d:'jersey',c:'#1e2a4a',price:1999,stock:0,info:'Recycled polyester · AEROREADY · S–XXL',soon:true},
    {id:395,brand:'Nike',name:'Nike Dri-FIT Park VII jersey',sub:'Jerseys',sport:'Football',d:'jersey',c:'#c21d2a',price:1695,stock:0,info:'Dri-FIT fabric · team and training · S–XXL',soon:true},
    {id:396,brand:'Puma',name:'Puma teamGOAL 23 jersey',sub:'Jerseys',sport:'Football',d:'jersey',c:'#1f4fd1',price:1299,stock:0,info:'dryCELL fabric · team and training · S–XXL',soon:true},
    {id:397,brand:'Decathlon',name:'Decathlon Kipsta Essential football jersey',sub:'Jerseys',sport:'Football',d:'jersey',c:'#16a34a',price:399,stock:0,info:'Breathable polyester · S–XXL',tag:'Budget pick',soon:true},
    {id:398,brand:'Nivia',name:'Nivia basketball jersey and shorts set',sub:'Jerseys',sport:'Basketball',d:'jersey',c:'#c21d2a',price:699,stock:0,info:'Mesh polyester · S–XXL',soon:true},
    {id:399,brand:'Shiv Naresh',name:'Shiv Naresh football jersey',sub:'Jerseys',sport:'Football',d:'jersey',c:'#16a34a',price:449,stock:0,info:'Dry-fit polyester · team colours · S–XXL',soon:true}
  ],

  /* ---------- EQUIPMENT (by sport) ---------- */
  'Football':[
    {id:252,brand:'Nivia',name:'Nivia Storm football, size 3',sub:'Footballs',sport:'Football',d:'soccer',c:'#ffffff',price:399,stock:35,info:'Rubber moulded · for kids aged 5–8',opts:{models:['Size 3']}},
    {id:345,brand:'Decathlon',name:'Decathlon Kipsta F100 football',sub:'Footballs',sport:'Football',d:'soccer',c:'#ffffff',price:449,stock:40,info:'Machine-stitched · for training on grass and hard grounds',tag:'Budget pick'},
    {id:251,brand:'Nivia',name:'Nivia Storm football, size 5',sub:'Footballs',sport:'Football',d:'soccer',c:'#ffffff',price:499,stock:45,info:'Rubber moulded · tough on rough grounds',opts:{models:['Size 5']}},
    {id:3,brand:'Nivia',name:'Nivia Shining Star football',sub:'Footballs',sport:'Football',d:'soccer',c:'#ffffff',price:799,stock:30,info:'Hand-stitched PU panels · size 5'},
    {id:15,brand:'Nike',name:'Nike Strike football',sub:'Footballs',sport:'Football',d:'soccer',c:'#ffffff',price:1995,stock:16,info:'Machine-stitched · high-contrast graphics for tracking the ball'},
    {id:255,brand:'Adidas',name:'Adidas Fussballliebe League football',sub:'Footballs',sport:'Football',d:'soccer',c:'#ffffff',price:2999,stock:10,info:'Thermally bonded seamless surface · match and training'},
    {id:253,brand:'Nivia',name:'Nivia shin guards',sub:'Shin Guards',sport:'Football',d:'shin',c:'#111111',price:199,stock:50,info:'Lightweight shell · slip-in'},
    {id:4,brand:'Adidas',name:'Adidas Tiro shin guards',sub:'Shin Guards',sport:'Football',d:'shin',c:'#16a34a',price:899,stock:20,info:'Lightweight shell · with compression sleeves'},
    {id:112,brand:'Vector X',name:'Vector X goalkeeper gloves',sub:'Goalkeeper Gloves',sport:'Football',d:'bglove',c:'#16a34a',price:699,stock:22,info:'Latex palm · finger protection'},
    {id:113,brand:'Nivia',name:'Nivia training cones, set of 20',sub:'Football Training',sport:'Football',d:'cone',c:'#ff6a1a',price:349,stock:30,info:'Flexible plastic · stackable · with carry strap'},
    {id:116,brand:'Nivia',name:'Nivia football kit with ball, pump and cones',sub:'Football Kits',sport:'Football',d:'kit',c:'#16a34a',price:999,stock:15,info:'Size 5 football, hand pump, 6 cones and a bag'},
    {id:114,brand:'Nivia',name:'Nivia football jersey and shorts set',sub:'Football Jerseys',sport:'Football',d:'jersey',c:'#1f4fd1',price:549,stock:40,info:'Polyester · quick-dry · S–XXL'},
    {id:111,brand:'Nivia',name:'Nivia football team kit, 11 jerseys and shorts',sub:'Team Kits',sport:'Football',d:'tkit',c:'#c21d2a',price:6999,stock:5,info:'Numbered 1–11 · sizes S–XL'},
    {id:373,brand:'Adidas',name:'Adidas Tiro League football',sub:'Footballs',sport:'Football',d:'soccer',c:'#ffffff',price:1999,stock:0,info:'Machine-stitched · butyl bladder · size 5',soon:true},
    {id:374,brand:'Nike',name:'Nike Academy football',sub:'Footballs',sport:'Football',d:'soccer',c:'#ffffff',price:2295,stock:0,info:'Machine-stitched · grooved casing for true flight · size 5',soon:true},
    {id:375,brand:'Puma',name:'Puma Orbita 4 football',sub:'Footballs',sport:'Football',d:'soccer',c:'#f5c518',price:1999,stock:0,info:'Hybrid stitched · training and matches · size 5',soon:true},
    {id:376,brand:'Nivia',name:'Nivia Dribbler football',sub:'Footballs',sport:'Football',d:'soccer',c:'#ffffff',price:549,stock:0,info:'Rubberised · grass and hard ground · size 5',tag:'Budget pick',soon:true},
    {id:377,brand:'Decathlon',name:'Decathlon Kipsta F500 football',sub:'Footballs',sport:'Football',d:'soccer',c:'#ffffff',price:1299,stock:0,info:'Hybrid construction · keeps its shape · size 5',soon:true},
    {id:378,brand:'Adidas',name:'Adidas Predator Training goalkeeper gloves',sub:'Goalkeeper Gloves',sport:'Football',d:'bglove',c:'#111111',price:2499,stock:0,info:'Latex palm · wrist strap · sizes 7–11',soon:true},
    {id:379,brand:'Nike',name:'Nike Mercurial Lite shin guards',sub:'Shin Guards',sport:'Football',d:'shin',c:'#111111',price:1495,stock:0,info:'Light shell · foam backing · slip-in · S–L',soon:true},
    {id:380,brand:'Nivia',name:'Nivia agility ladder',sub:'Football Training',sport:'Football',d:'gen',c:'#f5c518',price:599,stock:0,info:'Flat rungs · 4 m · for footwork drills',soon:true},
    {id:381,brand:'Decathlon',name:'Decathlon Kipsta training bibs set of 5',sub:'Football Training',sport:'Football',d:'gen',c:'#f5c518',price:699,stock:0,info:'Mesh · for team drills · adult size',soon:true}
  ],
  'Cricket':[
    {id:242,brand:'Cosco',name:'Cosco plastic cricket bat for kids',sub:'Cricket Bats',sport:'Cricket',d:'bat',c:'#1f4fd1',price:249,stock:40,info:'Light plastic · for ages 4–9 · with a soft ball',opts:{models:['Size 3 (ages 4–6)','Size 5 (ages 7–9)'],colors:['Blue','Red','Green']}},
    {id:241,brand:'SS',name:'SS Kashmir willow tennis-ball bat',sub:'Cricket Bats',sport:'Cricket',d:'bat',c:'#e8cf9a',price:799,stock:30,info:'Kashmir willow · for tennis and rubber balls · full size',tag:'Budget pick'},
    {id:340,brand:'Kookaburra',name:'Kookaburra Kahuna Pro Kashmir willow bat',sub:'Cricket Bats',sport:'Cricket',d:'bat',c:'#e8cf9a',price:3499,stock:12,info:'Kashmir willow · for leather-ball club cricket'},
    {id:8,brand:'SS',name:'SS Ton English willow bat',sub:'Cricket Bats',sport:'Cricket',d:'bat',c:'#e8cf9a',price:9999,stock:6,info:'Grade 3 English willow · knocked in · for leather balls'},
    {id:246,brand:'MRF',name:'MRF Genius Grand Edition English willow bat',sub:'Cricket Bats',sport:'Cricket',d:'bat',c:'#e8cf9a',price:24999,stock:3,info:'Grade 1 English willow · players\' profile · for professionals'},
    {id:244,brand:'Cosco',name:'Cosco rubber cricket ball',sub:'Cricket Balls',sport:'Cricket',d:'cricketball',c:'#c21d2a',price:99,stock:100,info:'Hard rubber · for practice and street cricket',opts:{label:'Type',models:['Standard weight','Light (juniors)'],colors:['Red','White'],designs:['Practice']}},
    {id:243,brand:'Cosco',name:'Cosco heavy tennis cricket balls, pack of 6',sub:'Cricket Balls',sport:'Cricket',d:'tennisballs',c:'#f5c518',price:399,stock:60,info:'Heavy felt · for tennis-ball cricket',opts:{label:'Pack',models:['6 balls','12 balls'],colors:['Yellow','Green','Red'],designs:['Heavy','Light']}},
    {id:9,brand:'SG',name:'SG Club leather cricket ball',sub:'Cricket Balls',sport:'Cricket',d:'cricketball',c:'#c21d2a',price:549,stock:40,info:'Alum-tanned leather · hand-stitched · for club matches'},
    {id:341,brand:'Kookaburra',name:'Kookaburra Turf white cricket ball',sub:'Cricket Balls',sport:'Cricket',d:'cricketball',c:'#ffffff',price:2499,stock:10,info:'Hand-stitched white ball · for one-day and T20 matches'},
    {id:104,brand:'SG',name:'SG Test batting gloves',sub:'Cricket Gloves',sport:'Cricket',d:'bglove',c:'#ffffff',price:1499,stock:18,info:'Leather palm · split-finger protection'},
    {id:103,brand:'SG',name:'SG Campus batting pads',sub:'Cricket Pads',sport:'Cricket',d:'knee',c:'#ffffff',price:1199,stock:16,info:'Lightweight · cane-reinforced · for club cricket'},
    {id:342,brand:'SG',name:'SG elbow guard',sub:'Cricket Pads',sport:'Cricket',d:'knee',c:'#ffffff',price:399,stock:25,info:'Moulded shell · adjustable straps'},
    {id:55,brand:'SG',name:'SG Aerotech cricket helmet',sub:'Cricket Helmets',sport:'Cricket',d:'chelmet',c:'#16a34a',price:2199,stock:10,info:'ABS shell · steel grille · adjustable fit'},
    {id:245,brand:'Cosco',name:'Cosco plastic stumps set with base',sub:'Cricket Stumps',sport:'Cricket',d:'stumps',c:'#f5c518',price:349,stock:30,info:'3 stumps, 2 bails and a base · for any surface',opts:{colors:['Yellow','White']}},
    {id:107,brand:'SG',name:'SG wooden stumps with bails',sub:'Cricket Stumps',sport:'Cricket',d:'stumps',c:'#e8cf9a',price:999,stock:15,info:'6 stumps and 4 bails · for turf'},
    {id:247,brand:'Cosco',name:'Cosco cricket kit for beginners, tennis ball',sub:'Cricket Kits',sport:'Cricket',d:'kit',c:'#1f4fd1',price:1499,stock:20,info:'Kashmir willow tennis-ball bat, 3 tennis balls, stumps with bails and a carry bag'},
    {id:102,brand:'SG',name:'SG cricket kit for juniors',sub:'Cricket Kits',sport:'Cricket',d:'kit',c:'#1f4fd1',price:3499,stock:10,info:'Kashmir willow bat, pads, gloves, abdominal guard and kit bag · ages 10–14'},
    {id:101,brand:'SS',name:'SS cricket kit, complete senior set',sub:'Cricket Kits',sport:'Cricket',d:'kit',c:'#1f4fd1',price:6499,stock:6,info:'English willow bat, pads, gloves, helmet, thigh guard and wheelie bag'},
    {id:108,brand:'SG',name:'SG wheelie cricket kit bag',sub:'Cricket Bags',sport:'Cricket',d:'duffel',c:'#1e2a4a',price:1999,stock:12,info:'Wheels and pull handle · bat sleeve · shoe pocket'},
    {id:105,brand:'Shiv Naresh',name:'Shiv Naresh cricket whites, shirt and trousers',sub:'Cricket Clothing',sport:'Cricket',d:'jersey',c:'#ffffff',price:1299,stock:20,info:'Polyester whites · S–XXL'},
    {id:382,brand:'SG',name:'SG RSD Xtreme English willow bat',sub:'Cricket Bats',sport:'Cricket',d:'bat',c:'#e8cf9a',price:7499,stock:0,info:'Grade 3 English willow · full size · leather-ball cricket',soon:true},
    {id:383,brand:'SS',name:'SS Master 5000 English willow bat',sub:'Cricket Bats',sport:'Cricket',d:'bat',c:'#e8cf9a',price:5999,stock:0,info:'English willow · full size · leather-ball cricket',soon:true},
    {id:384,brand:'DSC',name:'DSC Intense Speed Kashmir willow bat',sub:'Cricket Bats',sport:'Cricket',d:'bat',c:'#e8cf9a',price:2499,stock:0,info:'Kashmir willow · full size · club and practice',soon:true},
    {id:385,brand:'SG',name:'SG Test red leather cricket ball',sub:'Cricket Balls',sport:'Cricket',d:'cricketball',c:'#c21d2a',price:1399,stock:0,info:'Alum-tanned leather · hand-stitched · 156 g',soon:true},
    {id:386,brand:'SG',name:'SG Hilite batting gloves',sub:'Cricket Gloves',sport:'Cricket',d:'bglove',c:'#ffffff',price:999,stock:0,info:'Cotton-towel inner · finger protection · men\'s size',soon:true},
    {id:387,brand:'SG',name:'SG Club wicket keeping gloves',sub:'Cricket Gloves',sport:'Cricket',d:'bglove',c:'#ffffff',price:899,stock:0,info:'Rubber palm · padded fingers · men\'s size',soon:true},
    {id:388,brand:'SG',name:'SG Test batting pads',sub:'Cricket Pads',sport:'Cricket',d:'knee',c:'#ffffff',price:2999,stock:0,info:'Cane and foam · light · men\'s size',soon:true},
    {id:389,brand:'SG',name:'SG thigh guard',sub:'Cricket Pads',sport:'Cricket',d:'knee',c:'#ffffff',price:399,stock:0,info:'Foam padding · elastic straps · men\'s size',soon:true},
    {id:390,brand:'SG',name:'SG Optipro cricket helmet',sub:'Cricket Helmets',sport:'Cricket',d:'chelmet',c:'#1e2a4a',price:2799,stock:0,info:'Steel grille · adjustable fit · S–L',soon:true},
    {id:391,brand:'SG',name:'SG duffle cricket kit bag',sub:'Cricket Bags',sport:'Cricket',d:'duffel',c:'#1e2a4a',price:1499,stock:0,info:'Holds full kit and 2 bats · shoulder strap',soon:true},
    {id:392,brand:'SG',name:'SG bat grips pack of 3',sub:'Cricket Kits',sport:'Cricket',d:'gen',c:'#c21d2a',price:199,stock:0,info:'Rubber grips · non-slip · fits standard handles',soon:true},
    {id:393,brand:'Shiv Naresh',name:'Shiv Naresh coloured cricket jersey',sub:'Cricket Clothing',sport:'Cricket',d:'jersey',c:'#1f4fd1',price:599,stock:0,info:'Dry-fit polyester · team colours · S–XXL',soon:true}
  ],
  'Badminton':[
    {id:281,brand:'Cosco',name:'Cosco aluminium badminton racket',sub:'Badminton Rackets',sport:'Badminton',d:'brack',c:'#ff6a1a',price:349,stock:40,info:'Aluminium frame · strung · for beginners',tag:'Budget pick',opts:{models:['Standard (95 g)']}},
    {id:282,brand:'Yonex',name:'Yonex GR 303 badminton racket',sub:'Badminton Rackets',sport:'Badminton',d:'brack',c:'#1f4fd1',price:749,stock:45,info:'Aluminium frame · steel shaft · strung · with cover',opts:{models:['Standard (95 g)']}},
    {id:21,brand:'Yonex',name:'Yonex Nanoray Light 18i badminton racket',sub:'Badminton Rackets',sport:'Badminton',d:'brack',c:'#1f4fd1',price:2499,stock:20,info:'Graphite · 5U light · even balance for fast swings'},
    {id:284,brand:'Li-Ning',name:'Li-Ning Windstorm 72 badminton racket',sub:'Badminton Rackets',sport:'Badminton',d:'brack',c:'#111111',price:4499,stock:10,info:'Carbon graphite · very light 6U · for intermediate players'},
    {id:283,brand:'Cosco',name:'Cosco plastic shuttlecocks, pack of 10',sub:'Shuttlecocks',sport:'Badminton',d:'shuttle',c:'#ffffff',price:199,stock:60,info:'Plastic skirt · for practice',opts:{models:['Medium']}},
    {id:143,brand:'Yonex',name:'Yonex Mavis 350 nylon shuttlecocks, 6',sub:'Shuttlecocks',sport:'Badminton',d:'shuttle',c:'#f5c518',price:1199,stock:40,info:'Nylon skirt · cork base · long-lasting'},
    {id:41,brand:'Li-Ning',name:'Li-Ning A+60 feather shuttlecocks, 12',sub:'Shuttlecocks',sport:'Badminton',d:'shuttle',c:'#ffffff',price:1299,stock:24,info:'Duck feather · cork base · for club play'},
    {id:141,brand:'Cosco',name:'Cosco badminton kit with 2 rackets and shuttles',sub:'Badminton Kits',sport:'Badminton',d:'kit',c:'#ff6a1a',price:899,stock:25,info:'2 aluminium rackets, 3 shuttles and a cover'},
    {id:144,brand:'Yonex',name:'Yonex Super Grap overgrip, 3 rolls',sub:'Badminton Accessories',sport:'Badminton',d:'gen',c:'#ffffff',price:349,stock:50,info:'Tacky overgrip · fits badminton and tennis rackets'},
    {id:145,brand:'Li-Ning',name:'Li-Ning badminton racket cover bag',sub:'Badminton Bags',sport:'Badminton',d:'bag',c:'#1e2a4a',price:499,stock:20,info:'Holds 2 rackets · padded · shoulder strap'},
    {id:42,brand:'Li-Ning',name:'Li-Ning badminton net',sub:'Badminton Nets',sport:'Badminton',d:'bnet',c:'#111111',price:999,stock:12,info:'6.1 m nylon net · top tape · for courts'}
  ],
  'Tennis':[
    {id:7,brand:'Wilson',name:'Wilson Championship tennis balls, 3',sub:'Tennis Balls',sport:'Tennis',d:'tennisballs',c:'#d6ec3a',price:449,stock:40,info:'Pressurised · extra-duty felt for hard courts'},
    {id:57,brand:'Cosco',name:'Cosco tennis racket set, 2 rackets and balls',sub:'Tennis Rackets',sport:'Tennis',d:'tset',c:'#c21d2a',price:1999,stock:14,info:'2 aluminium rackets, 2 balls and a cover · for beginners'},
    {id:58,brand:'Wilson',name:'Wilson US Open 25 junior tennis racket',sub:'Tennis Rackets',sport:'Tennis',d:'racket',c:'#1f4fd1',price:2299,stock:12,info:'25 in · aluminium · for ages 9–10'},
    {id:343,brand:'Head',name:'Head Ti.S6 tennis racket',sub:'Tennis Rackets',sport:'Tennis',d:'racket',c:'#111111',price:5999,stock:8,info:'Titanium graphite · 115 sq in head · light and forgiving'},
    {id:6,brand:'Babolat',name:'Babolat Pure Aero tennis racket',sub:'Tennis Rackets',sport:'Tennis',d:'racket',c:'#f5c518',price:19999,stock:3,info:'300 g · 100 sq in head · spin-friendly frame · unstrung'},
    {id:152,brand:'Yonex',name:'Yonex tennis polo T-shirt',sub:'Tennis Clothing',sport:'Tennis',d:'tshirt',c:'#ffffff',price:1199,stock:18,info:'Quick-dry polyester · S–XXL'},
    {id:154,brand:'Nike',name:'Nike Swoosh headband and wristbands set',sub:'Tennis Accessories',sport:'Tennis',d:'gen',c:'#ffffff',price:1195,stock:20,info:'Terry cotton · 1 headband and 2 wristbands'},
    {id:153,brand:'Head',name:'Head tennis bag for 6 rackets',sub:'Tennis Bags',sport:'Tennis',d:'bag',c:'#111111',price:2999,stock:8,info:'2 compartments · shoulder straps'}
  ],
  'Basketball':[
    {id:134,brand:'Cosco',name:'Cosco basketball for kids, size 3',sub:'Basketballs',sport:'Basketball',d:'bball',c:'#ff6a1a',price:399,stock:30,info:'Rubber · for ages 4–8'},
    {id:271,brand:'Nivia',name:'Nivia Engraver rubber basketball, size 7',sub:'Basketballs',sport:'Basketball',d:'bball',c:'#ff6a1a',price:599,stock:40,info:'Rubber · deep channels · for outdoor courts',tag:'Budget pick'},
    {id:1,brand:'Spalding',name:'Spalding NBA Varsity basketball, size 7',sub:'Basketballs',sport:'Basketball',d:'bball',c:'#ff6a1a',price:1799,stock:18,info:'Durable rubber cover · indoor and outdoor'},
    {id:274,brand:'Spalding',name:'Spalding TF-1000 Legacy indoor basketball',sub:'Basketballs',sport:'Basketball',d:'bball',c:'#ff6a1a',price:6999,stock:5,info:'Composite leather · for indoor wooden courts'},
    {id:272,brand:'Nivia',name:'Nivia basketball net, pair',sub:'Basketball Accessories',sport:'Basketball',d:'hoop',c:'#ffffff',price:199,stock:40,info:'Nylon · 12 loops · fits standard rings',opts:{models:['Standard 18 in'],colors:['White','Red/White/Blue'],designs:['Net only']}},
    {id:48,brand:'Cosco',name:'Cosco basketball board, ring and net',sub:'Basketball Hoops',sport:'Basketball',d:'hoop',c:'#ff6a1a',price:2999,stock:6,info:'Wall-mounted board · steel ring · nylon net'},
    {id:273,brand:'Nivia',name:'Nivia basketball practice jersey',sub:'Basketball Clothing',sport:'Basketball',d:'jersey',c:'#ff6a1a',price:349,stock:30,info:'Reversible mesh · S–XXL'},
    {id:133,brand:'Puma',name:'Puma basketball shorts',sub:'Basketball Shorts',sport:'Basketball',d:'shorts',c:'#111111',price:1299,stock:16,info:'Mesh · elastic waist · side stripe'},
    {id:132,brand:'Nivia',name:'Nivia basketball team kit, set of 10',sub:'Team Kits',sport:'Basketball',d:'tkit',c:'#1f4fd1',price:5499,stock:4,info:'Numbered jerseys and shorts · S–XL'}
  ],
  'Volleyball':[
    {id:261,brand:'Cosco',name:'Cosco rubber volleyball',sub:'Volleyballs',sport:'Volleyball',d:'volley',c:'#f5c518',price:399,stock:35,info:'Rubber · for practice on any ground'},
    {id:121,brand:'Nivia',name:'Nivia stitched volleyball',sub:'Volleyballs',sport:'Volleyball',d:'volley',c:'#f5c518',price:699,stock:30,info:'Synthetic leather · hand-stitched · indoor and outdoor'},
    {id:16,brand:'Mikasa',name:'Mikasa VLS300 beach volleyball',sub:'Volleyballs',sport:'Volleyball',d:'volley',c:'#f5c518',price:4499,stock:6,info:'Soft synthetic leather · official beach size and weight'},
    {id:262,brand:'Cosco',name:'Cosco volleyball net, practice',sub:'Volleyball Nets',sport:'Volleyball',d:'vnet',c:'#111111',price:449,stock:20,info:'Nylon · 9.5 m · with rope'},
    {id:54,brand:'Nivia',name:'Nivia tournament volleyball net',sub:'Volleyball Nets',sport:'Volleyball',d:'vnet',c:'#111111',price:1499,stock:8,info:'Top and bottom tape · steel cable'},
    {id:122,brand:'Nivia',name:'Nivia volleyball knee pads, pair',sub:'Knee Pads',sport:'Volleyball',d:'knee',c:'#111111',price:449,stock:30,info:'Foam padding · stretch sleeve'},
    {id:263,brand:'Nivia',name:'Nivia volleyball arm sleeves, pair',sub:'Knee Pads',sport:'Volleyball',d:'knee',c:'#ffffff',price:199,stock:30,info:'Stretch fabric · protects forearms when passing'},
    {id:125,brand:'Nivia',name:'Nivia volleyball jersey, sleeveless',sub:'Volleyball Jerseys',sport:'Volleyball',d:'jersey',c:'#1f4fd1',price:449,stock:24,info:'Breathable polyester · S–XXL'},
    {id:123,brand:'Nivia',name:'Nivia volleyball team kit, set of 12',sub:'Team Kits',sport:'Volleyball',d:'tkit',c:'#f5c518',price:5999,stock:4,info:'Numbered jerseys and shorts · S–XL'},
    {id:363,brand:'Mikasa',name:'Mikasa V200W volleyball',sub:'Volleyballs',sport:'Volleyball',d:'volley',c:'#f5c518',price:11999,stock:0,info:'FIVB official match ball · indoor · size 5',soon:true},
    {id:364,brand:'Mikasa',name:'Mikasa V330W club volleyball',sub:'Volleyballs',sport:'Volleyball',d:'volley',c:'#f5c518',price:3499,stock:0,info:'Club and school matches · indoor · size 5',soon:true},
    {id:365,brand:'Molten',name:'Molten V5M5000 FLISTATEC volleyball',sub:'Volleyballs',sport:'Volleyball',d:'volley',c:'#1f4fd1',price:7999,stock:0,info:'Match ball · soft synthetic leather · indoor · size 5',soon:true},
    {id:366,brand:'Molten',name:'Molten V5M4000 volleyball',sub:'Volleyballs',sport:'Volleyball',d:'volley',c:'#1f4fd1',price:4499,stock:0,info:'Training and match ball · indoor · size 5',soon:true},
    {id:367,brand:'Nivia',name:'Nivia Trainer volleyball',sub:'Volleyballs',sport:'Volleyball',d:'volley',c:'#ffffff',price:499,stock:0,info:'Synthetic · machine-stitched · practice on any ground',tag:'Budget pick',soon:true},
    {id:368,brand:'Cosco',name:'Cosco Super volleyball',sub:'Volleyballs',sport:'Volleyball',d:'volley',c:'#f5c518',price:599,stock:0,info:'Rubber-moulded · outdoor practice · size 4',soon:true},
    {id:369,brand:'Decathlon',name:'Decathlon Allsix V100 volleyball',sub:'Volleyballs',sport:'Volleyball',d:'volley',c:'#ffffff',price:699,stock:0,info:'Soft-touch · beginner and school play · size 5',soon:true},
    {id:370,brand:'ASICS',name:'ASICS volleyball knee pads',sub:'Knee Pads',sport:'Volleyball',d:'knee',c:'#111111',price:1999,stock:0,info:'Foam padding · stretch sleeve · for diving and blocking',soon:true},
    {id:371,brand:'Nivia',name:'Nivia volleyball antenna set with pockets',sub:'Volleyball Nets',sport:'Volleyball',d:'gen',c:'#c21d2a',price:799,stock:0,info:'Fibreglass rods · red and white · fits standard nets',soon:true},
    {id:372,brand:'Nivia',name:'Nivia volleyball jersey and shorts set',sub:'Volleyball Jerseys',sport:'Volleyball',d:'jersey',c:'#c21d2a',price:599,stock:0,info:'Breathable polyester · S–XXL',soon:true}
  ],
  'Hockey':[
    {id:161,brand:'Cosco',name:'Cosco field hockey balls, pack of 6',sub:'Hockey Balls',sport:'Hockey',d:'gen',c:'#ffffff',price:349,stock:25,info:'Smooth PVC · for turf and grass'},
    {id:33,brand:'Grays',name:'Grays Blast field hockey stick',sub:'Hockey Sticks',sport:'Hockey',d:'hockey',c:'#ec4899',price:1999,stock:12,info:'Fibreglass · standard bow · for beginners'},
    {id:34,brand:'Vixen',name:'Vixen composite hockey sticks, pair',sub:'Hockey Sticks',sport:'Hockey',d:'hockey',c:'#1f4fd1',price:2999,stock:8,info:'Carbon and fibreglass · mid bow'},
    {id:162,brand:'Grays',name:'Grays hockey shin guards',sub:'Hockey Protective Gear',sport:'Hockey',d:'shin',c:'#111111',price:699,stock:15,info:'Moulded shell · ankle protection'},
    {id:164,brand:'Vixen',name:'Vixen hockey stick bag',sub:'Hockey Bags',sport:'Hockey',d:'bag',c:'#111111',price:699,stock:12,info:'Holds 3 sticks · shoulder strap'},
    {id:163,brand:'Vixen',name:'Vixen hockey goalkeeper kit',sub:'Hockey Kits',sport:'Hockey',d:'kit',c:'#111111',price:9999,stock:2,info:'Helmet, pads, kickers, gloves and bag'}
  ],
  'Kabaddi':[
    {id:175,brand:'Shiv Naresh',name:'Shiv Naresh kabaddi jersey, sleeveless',sub:'Kabaddi Jerseys',sport:'Kabaddi',d:'jersey',c:'#c21d2a',price:449,stock:30,info:'Stretch fabric · S–XXL'},
    {id:174,brand:'Nivia',name:'Nivia knee and ankle support set',sub:'Kabaddi Protective Gear',sport:'Kabaddi',d:'knee',c:'#111111',price:399,stock:25,info:'Elastic supports · 1 pair knee, 1 pair ankle'},
    {id:172,brand:'Nivia',name:'Nivia kabaddi practice mat, 1 m × 1 m',sub:'Kabaddi Mats',sport:'Kabaddi',d:'mat',c:'#1f4fd1',price:1199,stock:10,info:'EVA foam · interlocking · 25 mm'},
    {id:171,brand:'Shiv Naresh',name:'Shiv Naresh kabaddi team kit, 12 jerseys and shorts',sub:'Kabaddi Kits',sport:'Kabaddi',d:'tkit',c:'#c21d2a',price:5999,stock:3,info:'Numbered 1–12 · S–XL'}
  ],
  'Running & Athletics':[
    {id:184,brand:'Decathlon',name:'Decathlon Kalenji reflective running vest',sub:'Running Clothing',sport:'Running',d:'tshirt',c:'#d6ec3a',price:349,stock:25,info:'High-visibility · for early-morning and evening runs'},
    {id:182,brand:'Decathlon',name:'Decathlon Kalenji hydration belt with 2 bottles',sub:'Running Accessories',sport:'Running',d:'bottle',c:'#111111',price:799,stock:15,info:'2 × 250 ml bottles · phone pocket'},
    {id:185,brand:'Decathlon',name:'Decathlon Kalenji running set: T-shirt, shorts and socks',sub:'Running Kits',sport:'Running',d:'kit',c:'#1f4fd1',price:999,stock:12,info:'Quick-dry T-shirt and shorts with running socks'},
    {id:183,brand:'Nivia',name:'Nivia relay batons, set of 4',sub:'Athletics Equipment',sport:'Running',d:'gen',c:'#ff6a1a',price:299,stock:20,info:'Aluminium · 4 colours'},
    {id:186,brand:'Nivia',name:'Nivia agility hurdles, set of 6',sub:'Athletics Equipment',sport:'Running',d:'cone',c:'#f5c518',price:999,stock:10,info:'6 in and 12 in heights · stackable'}
  ],
  'Boxing & Martial Arts':[
    {id:28,brand:'Decathlon',name:'Decathlon Outshock 100 boxing gloves',sub:'Boxing Gloves',sport:'Boxing',d:'gloves',c:'#c21d2a',price:999,stock:20,info:'Foam padding · velcro strap · for beginners'},
    {id:27,brand:'Everlast',name:'Everlast Pro Style training gloves',sub:'Boxing Gloves',sport:'Boxing',d:'gloves',c:'#111111',price:2499,stock:12,info:'Synthetic leather · foam padding · bag work and sparring'},
    {id:29,brand:'Buddha',name:'Buddha Thai boxing gloves',sub:'Boxing Gloves',sport:'Boxing',d:'gloves',c:'#111111',price:4499,stock:5,info:'Leather · Muay Thai shape · hook-and-loop strap'},
    {id:221,brand:'Everlast',name:'Everlast hand wraps, 180 in',sub:'Boxing Accessories',sport:'Boxing',d:'gen',c:'#111111',price:599,stock:30,info:'Cotton · thumb loop · pair'},
    {id:222,brand:'Decathlon',name:'Decathlon Outshock boxing head guard',sub:'Boxing Protective Gear',sport:'Boxing',d:'cap',c:'#c21d2a',price:1499,stock:10,info:'Foam padding · cheek protection'},
    {id:223,brand:'Decathlon',name:'Decathlon Outshock boxing starter kit',sub:'Boxing Kits',sport:'Boxing',d:'kit',c:'#c21d2a',price:2499,stock:8,info:'Gloves, hand wraps and skipping rope'},
    {id:30,brand:'Everlast',name:'Everlast heavy punching bag, 4 ft',sub:'Punching Bags',sport:'Boxing',d:'pbag',c:'#111111',price:5999,stock:4,info:'Synthetic leather · filled · with chains'},
    {id:31,brand:'Decathlon',name:'Decathlon Outshock karate gi',sub:'Martial Arts Uniforms',sport:'Martial Arts',d:'gi',c:'#ffffff',price:1299,stock:15,info:'Cotton blend · jacket and trousers · white belt included'},
    {id:32,brand:'Decathlon',name:'Decathlon Outshock martial arts belt',sub:'Martial Arts Belts',sport:'Martial Arts',d:'belt',c:'#111111',price:199,stock:40,info:'Cotton · grading colours'}
  ],
  'Skating':[
    {id:37,brand:'Jaspo',name:'Jaspo quad roller skates',sub:'Roller Skates',sport:'Skating',d:'skates',c:'#ffffff',price:2999,stock:8,info:'PU wheels · ABEC-7 bearings · toe stopper'},
    {id:38,brand:'Decathlon',name:'Decathlon Oxelo quad roller skates',sub:'Roller Skates',sport:'Skating',d:'skates',c:'#ff6a1a',price:3999,stock:6,info:'Suede-look boot · soft wheels for smooth surfaces'}
  ],
  'Swimming':[
    {id:36,brand:'Speedo',name:'Speedo silicone swim cap',sub:'Swim Caps',sport:'Swimming',d:'swimcap',c:'#ff6a1a',price:699,stock:30,info:'Durable silicone · one size'},
    {id:35,brand:'Speedo',name:'Speedo Futura Biofuse swim goggles',sub:'Swim Goggles',sport:'Swimming',d:'goggles',c:'#1f4fd1',price:1499,stock:20,info:'Anti-fog lenses · soft seals · UV protection'},
    {id:204,brand:'Decathlon',name:'Decathlon Nabaiji swim kickboard',sub:'Swim Training',sport:'Swimming',d:'gen',c:'#1f4fd1',price:399,stock:20,info:'EVA foam · for learning and drills'},
    {id:203,brand:'Decathlon',name:'Decathlon Nabaiji swim kit with goggles and cap',sub:'Swimming Kits',sport:'Swimming',d:'kit',c:'#1f4fd1',price:999,stock:15,info:'Goggles, cap, ear plugs and nose clip'},
    {id:201,brand:'Speedo',name:'Speedo Endurance+ men\'s swim jammers',sub:'Swimwear',sport:'Swimming',d:'shorts',c:'#111111',price:2299,stock:10,info:'Chlorine-resistant Endurance+ fabric'},
    {id:202,brand:'Arena',name:'Arena women\'s racerback swimsuit',sub:'Swimwear',sport:'Swimming',d:'set',c:'#1e2a4a',price:2499,stock:8,info:'Chlorine-resistant · racerback'}
  ],
  'Cycling':[
    {id:212,brand:'Decathlon',name:'Decathlon Btwin bike bottle with cage',sub:'Cycling Accessories',sport:'Cycling',d:'bottle',c:'#111111',price:399,stock:20,info:'650 ml bottle and frame cage'},
    {id:213,brand:'Decathlon',name:'Decathlon Btwin LED bike light set',sub:'Cycling Accessories',sport:'Cycling',d:'gen',c:'#111111',price:699,stock:18,info:'Front and rear USB-rechargeable lights'},
    {id:40,brand:'Decathlon',name:'Decathlon Btwin gel padded cycling gloves',sub:'Cycling Gloves',sport:'Cycling',d:'cglove',c:'#111111',price:599,stock:20,info:'Gel palm pads · half finger'},
    {id:211,brand:'Decathlon',name:'Decathlon Triban cycling jersey',sub:'Cycling Clothing',sport:'Cycling',d:'jersey',c:'#1f4fd1',price:799,stock:12,info:'Quick-dry · 3 back pockets'},
    {id:39,brand:'Decathlon',name:'Decathlon Van Rysel road cycling helmet',sub:'Cycling Helmets',sport:'Cycling',d:'chelm',c:'#111111',price:1999,stock:10,info:'In-mould shell · 18 vents · dial fit'}
  ],

  /* ---------- FITNESS ---------- */
  'Gym & Fitness':[
    {id:293,brand:'Strauss',name:'Strauss hand grip strengthener, pair',sub:'Fitness Accessories',sport:'Fitness',d:'gen',c:'#111111',price:199,stock:40,info:'Adjustable 10–40 kg resistance'},
    {id:294,brand:'Boldfit',name:'Boldfit ab roller wheel with knee pad',sub:'Fitness Accessories',sport:'Fitness',d:'gen',c:'#111111',price:349,stock:30,info:'Dual wheels · foam handles'},
    {id:295,brand:'Strauss',name:'Strauss doorway pull-up bar',sub:'Fitness Accessories',sport:'Fitness',d:'gen',c:'#111111',price:799,stock:15,info:'Fits doors 62–100 cm · holds 100 kg'},
    {id:291,brand:'Kore',name:'Kore PVC dumbbells, pair',sub:'Dumbbells',sport:'Fitness',d:'dumbbell',c:'#111111',price:349,stock:40,info:'PVC-coated · for home workouts',tag:'Budget pick',opts:{models:['2 × 1 kg','2 × 2 kg','2 × 3 kg'],colors:['Black','Blue','Pink'],designs:['Round']}},
    {id:13,brand:'Decathlon',name:'Decathlon Corength hex dumbbells, 2 × 5 kg',sub:'Dumbbells',sport:'Fitness',d:'dumbbell',c:'#111111',price:2799,stock:10,info:'Rubber-coated hex heads · knurled chrome handle',opts:{models:['2 × 5 kg','2 × 7.5 kg','2 × 10 kg']}},
    {id:43,brand:'Strauss',name:'Strauss vinyl kettlebell',sub:'Kettlebells',sport:'Fitness',d:'kettle',c:'#ec4899',price:599,stock:20,info:'Vinyl-coated · flat base',opts:{models:['4 kg','6 kg','8 kg']}},
    {id:44,brand:'Decathlon',name:'Decathlon Corength cast iron kettlebell',sub:'Kettlebells',sport:'Fitness',d:'kettle',c:'#111111',price:1499,stock:12,info:'Solid cast iron · wide handle',opts:{models:['8 kg','12 kg','16 kg']}},
    {id:45,brand:'Boldfit',name:'Boldfit resistance bands set',sub:'Resistance Bands',sport:'Fitness',d:'band',c:'#0d9488',price:499,stock:35,info:'5 bands of different strengths · handles and door anchor'},
    {id:192,brand:'Boldfit',name:'Boldfit speed skipping rope',sub:'Skipping Ropes',sport:'Fitness',d:'rope',c:'#111111',price:199,stock:50,info:'Adjustable steel cable · ball-bearing handles'},
    {id:193,brand:'Boldfit',name:'Boldfit gym gloves with wrist wrap',sub:'Gym Gloves',sport:'Fitness',d:'bglove',c:'#111111',price:299,stock:30,info:'Padded palm · wrist support'},
    {id:191,brand:'Kore',name:'Kore home gym set, 20 kg',sub:'Fitness Kits',sport:'Fitness',d:'kit',c:'#111111',price:1999,stock:10,info:'PVC plates, 2 dumbbell rods and a 3 ft bar'},
    {id:299,brand:'Kore',name:'Kore flat workout bench',sub:'Gym Benches',sport:'Fitness',d:'gen',c:'#111111',price:2499,stock:8,info:'Steel frame · padded top · holds 150 kg'},
    {id:194,brand:'Decathlon',name:'Decathlon Corength adjustable workout bench',sub:'Gym Benches',sport:'Fitness',d:'gen',c:'#111111',price:7999,stock:4,info:'Incline, flat and decline · foldable · holds 200 kg'},
    {id:298,brand:'Strauss',name:'Strauss mini stepper with resistance bands',sub:'Cardio Machines',sport:'Fitness',d:'gen',c:'#111111',price:2999,stock:6,info:'Hydraulic steppers · LCD counter · holds 100 kg'},
    {id:296,brand:'PowerMax Fitness',name:'PowerMax Fitness motorised treadmill, 2 HP',sub:'Cardio Machines',sport:'Fitness',d:'gen',c:'#111111',price:27999,stock:3,info:'2 HP motor · 1–14 km/h · 12 programs · folds flat · holds 110 kg'}
  ],
  'Yoga':[
    {id:292,brand:'Boldfit',name:'Boldfit yoga mat, 6 mm',sub:'Yoga Mats',sport:'Yoga',d:'mat',c:'#7c3aed',price:399,stock:45,info:'Non-slip EVA · with carry strap',tag:'Budget pick',opts:{models:['6 mm']}},
    {id:14,brand:'Decathlon',name:'Decathlon Kimjaly yoga mat, 8 mm',sub:'Yoga Mats',sport:'Yoga',d:'mat',c:'#0d9488',price:999,stock:20,info:'Extra cushioning for knees · grippy surface',opts:{models:['8 mm']}},
    {id:47,brand:'Decathlon',name:'Decathlon Domyos foam roller',sub:'Foam Rollers',sport:'Yoga',d:'roller',c:'#111111',price:699,stock:18,info:'Textured surface · for muscle recovery'}
  ],

  /* ---------- ACCESSORIES ---------- */
  'Sports Accessories':[
    {id:59,brand:'Balenzia',name:'Balenzia fun print sports socks',sub:'Socks',sport:'Fitness',d:'socks',c:'#ffffff',price:249,stock:40,info:'Cotton blend · crew length'},
    {id:234,brand:'Nivia',name:'Nivia compression sports socks, 2 pairs',sub:'Socks',sport:'Running',d:'socks',c:'#111111',price:349,stock:30,info:'Graduated compression · for running and football'},
    {id:22,brand:'Puma',name:'Puma sports socks, 3 pairs',sub:'Socks',sport:'Fitness',d:'socks',c:'#ffffff',price:699,stock:35,info:'Cushioned sole · cotton blend'},
    {id:60,brand:'Puma',name:'Puma trucker mesh cap',sub:'Caps',sport:'Fitness',d:'cap',c:'#ffffff',price:799,stock:20,info:'Foam front · mesh back · snap closure'},
    {id:23,brand:'Adidas',name:'Adidas baseball cap',sub:'Caps',sport:'Fitness',d:'cap',c:'#8a94a6',price:999,stock:20,info:'Cotton twill · adjustable strap'},
    {id:346,brand:'Under Armour',name:'Under Armour Blitzing cap',sub:'Caps',sport:'Fitness',d:'cap',c:'#111111',price:1299,stock:12,info:'Stretch fit · sweat-wicking band'},
    {id:24,brand:'Decathlon',name:'Decathlon Kipsta 20 L backpack',sub:'Sports Bags',sport:'Football',d:'bag',c:'#1e2a4a',price:699,stock:25,info:'20 L · ball pocket · padded straps'},
    {id:56,brand:'Decathlon',name:'Decathlon Domyos gym duffel bag',sub:'Sports Bags',sport:'Fitness',d:'duffel',c:'#4d5b3a',price:999,stock:15,info:'30 L · shoe pocket · shoulder strap'},
    {id:231,brand:'Nivia',name:'Nivia team kit bag, 60 L',sub:'Sports Bags',sport:'Football',d:'duffel',c:'#111111',price:1299,stock:10,info:'60 L · strong base · for team gear'},
    {id:233,brand:'Nivia',name:'Nivia ankle support',sub:'Supports and Braces',sport:'Fitness',d:'knee',c:'#111111',price:249,stock:30,info:'Elastic · adjustable strap'},
    {id:344,brand:'Nivia',name:'Nivia elbow support',sub:'Supports and Braces',sport:'Fitness',d:'knee',c:'#111111',price:299,stock:25,info:'Elastic compression · for tennis elbow and training'},
    {id:46,brand:'Boldfit',name:'Boldfit protein shaker bottle',sub:'Water Bottles',sport:'Fitness',d:'shaker',c:'#ffffff',price:199,stock:40,info:'700 ml · mixing ball · leak-proof lid'},
    {id:232,brand:'Milton',name:'Milton steel sports water bottle, 1 litre',sub:'Water Bottles',sport:'Fitness',d:'bottle',c:'#8a94a6',price:549,stock:30,info:'Stainless steel · leak-proof cap'},
    {id:12,brand:'Decathlon',name:'Decathlon insulated sports bottle',sub:'Water Bottles',sport:'Fitness',d:'bottle',c:'#16a34a',price:799,stock:20,info:'Keeps drinks cold for 12 hours · 500 ml'},
    {id:135,brand:'Nivia',name:'Nivia ball pump with needles',sub:'Ball Pumps',sport:'Football',d:'gen',c:'#111111',price:199,stock:40,info:'Dual action · 2 needles'},
    {id:400,brand:'Adidas',name:'Adidas Tiro League duffel bag medium',sub:'Sports Bags',sport:'Football',d:'duffel',c:'#111111',price:2999,stock:0,info:'Shoe compartment · shoulder strap · about 40 L',soon:true},
    {id:401,brand:'Nike',name:'Nike Brasilia 9.5 duffel bag medium',sub:'Sports Bags',sport:'Training',d:'duffel',c:'#111111',price:2795,stock:0,info:'Ventilated shoe pocket · about 60 L',soon:true},
    {id:402,brand:'Puma',name:'Puma teamGOAL backpack',sub:'Sports Bags',sport:'Training',d:'bag',c:'#1e2a4a',price:1999,stock:0,info:'Padded straps · bottle pocket · about 25 L',soon:true},
    {id:403,brand:'Decathlon',name:'Decathlon Kipsta Essential 35 L sports bag',sub:'Sports Bags',sport:'Training',d:'duffel',c:'#1e2a4a',price:799,stock:0,info:'Shoe pocket · shoulder strap · 35 L',tag:'Budget pick',soon:true},
    {id:404,brand:'Nivia',name:'Nivia ball carry bag for 6 balls',sub:'Sports Bags',sport:'Football',d:'bag',c:'#111111',price:349,stock:0,info:'Mesh net bag · drawstring · holds 6 size 5 balls',soon:true},
    {id:405,brand:'Nivia',name:'Nivia shoe bag',sub:'Sports Bags',sport:'Training',d:'bag',c:'#111111',price:249,stock:0,info:'Polyester · zip · fits one pair of boots',soon:true},
    {id:406,brand:'Nike',name:'Nike Everyday Cushioned socks 3 pairs',sub:'Socks',sport:'Training',d:'socks',c:'#ffffff',price:1295,stock:0,info:'Cotton blend · cushioned sole · UK 6–11',soon:true},
    {id:407,brand:'Adidas',name:'Adidas cushioned crew socks 3 pairs',sub:'Socks',sport:'Training',d:'socks',c:'#111111',price:999,stock:0,info:'Cotton blend · arch support · UK 6–11',soon:true},
    {id:408,brand:'Nike',name:'Nike Swoosh headband',sub:'Headbands and Wristbands',sport:'Training',d:'gen',c:'#111111',price:595,stock:0,info:'Terry cotton · stretch · keeps sweat off',soon:true},
    {id:409,brand:'Nike',name:'Nike Swoosh wristbands pair',sub:'Headbands and Wristbands',sport:'Training',d:'gen',c:'#ffffff',price:595,stock:0,info:'Terry cotton · absorbs sweat',soon:true},
    {id:410,brand:'Nivia',name:'Nivia knee support',sub:'Supports and Braces',sport:'Training',d:'knee',c:'#111111',price:349,stock:0,info:'Neoprene sleeve · open patella',soon:true},
    {id:411,brand:'Nivia',name:'Nivia referee whistle with lanyard',sub:'Whistles',sport:'Football',d:'gen',c:'#111111',price:99,stock:0,info:'Plastic · loud pea-less whistle · neck lanyard',soon:true},
    {id:412,brand:'Nivia',name:'Nivia captain armband',sub:'Captain Armbands',sport:'Football',d:'gen',c:'#f5c518',price:149,stock:0,info:'Elastic · hook-and-loop strap · adult size',soon:true}
  ]
};

/* one flat list for the shop (category taken from the group it is in) */
const products=[];
for(const cat in PRODUCTS)for(const p of PRODUCTS[cat])products.push(Object.assign({cat},p));
window.GEARUP_CATALOG={brands:BRANDS,products,nextId:NEXT_ID};
})();
