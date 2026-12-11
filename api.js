/* Veera Gearup: connects the website to the Node.js backend.
   - When the site is opened through the server (http://localhost:3000), sign-in uses real accounts,
     and every change to the cart, wishlist, profile, addresses and orders is saved to the database.
   - When the pages are opened straight from disk (file://) and the server is running, the same page is opened on
     http://localhost:3000. Without the server nothing here runs and the site works offline as before.
   Load it after store.js (login.html and welcome.html load it on its own). */
(function(){
  const API='https://gearup-1-aj6e.onrender.com';
  const TK='vg-token',SRV='vg-srv';
  const USER_KEYS=['fc-cart','vg-wish','vg-orders','vg-profile','vg-addresses',SRV];
  const token=()=>{try{return localStorage.getItem(TK)||sessionStorage.getItem(TK)}catch(e){return null}};
  const readJ=(k,d)=>{try{const v=JSON.parse(localStorage.getItem(k));return v==null?d:v}catch(e){return d}};
  const writeJ=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};

  async function req(method,path,body,opts){
    const h={'content-type':'application/json'},t=token();if(t)h.authorization='Bearer '+t;
    const API='https://gearup-1-aj6e.onrender.com';
    const r=await fetch(API'/api'+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body),keepalive:!!(opts&&opts.keepalive)});
    let d=null;try{d=await r.json()}catch(e){}
    if(!r.ok){const e=new Error((d&&d.error)||('Server error '+r.status));e.status=r.status;e.data=d;throw e}
    return d;
  }

  /* Opened straight from disk (file:///…/checkout.html, e.g. by double-clicking the file) while the shop server is
     running: open the same page on the server instead. Only there do sign-in, cart and checkout use real accounts and
     MongoDB; from disk the browser blocks the pages from using the server. Server not running: nothing changes,
     the offline demo works as before. */
  const SHOP='http://localhost:3000';
  if(!HTTP){
    const c=new AbortController();setTimeout(()=>c.abort(),2500);
    fetch(SHOP+'/api/health',{mode:'no-cors',cache:'no-store',signal:c.signal})   // answers only if the server is running
      .then(()=>location.replace(SHOP+'/'+(location.pathname.split('/').pop()||'login.html')+location.search+location.hash))
      .catch(()=>{});
  }

  /* GEARUP app (PWA): service-worker.js makes the shop installable and shows a safe offline page. It never answers api/.
     The address is relative to the page, so it works on GitHub Pages (…github.io/GEARUP/) and on the Node.js server.
     Browsers allow it only on https:// or on localhost. */
  if(HTTP&&'serviceWorker' in navigator&&window.isSecureContext)
    addEventListener('load',()=>{
      const first=!navigator.serviceWorker.controller;   // the app was not running yet when this page loaded
      navigator.serviceWorker.register('service-worker.js').catch(e=>console.warn('App install/offline support is off: '+e.message));
      /* first visit: this page's own files (photos, styles, scripts) were loaded before the app started, so hand their
         addresses to the app to keep for offline. The app keeps only the site's own plain files, never api/. */
      if(first)navigator.serviceWorker.ready.then(r=>{
        const urls=[location.href].concat(performance.getEntriesByType('resource').map(e=>e.name));
        if(r.active)r.active.postMessage({type:'keep',urls});
      }).catch(()=>{});
    });

  let up=null;
  async function available(){
    if(!HTTP)return false;if(up!==null)return up;
    try{const c=new AbortController();setTimeout(()=>c.abort(),2500);const r=await fetch(API+'/api/health',{signal:c.signal});up=r.ok}catch(e){up=false}
    return up;
  }

  /* copy the server's copy of this shopper's data into the browser */
  function saveState(s){
    writeJ('fc-cart',s.cart||{});writeJ('vg-wish',s.wishlist||[]);writeJ('vg-profile',s.profile||{});writeJ('vg-addresses',s.addresses||[]);
    const orders=s.orders||[];
    writeJ('vg-orders',orders);
    writeJ(SRV,Object.fromEntries(orders.map(o=>[o.id,{c:!!o.cancelled,r:!!o.rating}])));
  }
  const clearUserData=()=>{try{USER_KEYS.forEach(k=>localStorage.removeItem(k));localStorage.removeItem(TK);sessionStorage.removeItem(TK)}catch(e){}};

  /* sign in to an existing account (a wrong name never creates a new account) */
  async function signIn(login,password,remember){return start(await req('POST','/auth/login',{login,password}),remember,false)}
  /* create a new customer account, then sign in with it */
  async function register(login,password,remember){return start(await req('POST','/auth/register',{login,password}),remember,true)}
  async function start(d,remember,created){
    clearUserData();
    const s=remember?localStorage:sessionStorage;
    s.setItem(TK,d.token);s.setItem('vg-user',d.user.name);sessionStorage.setItem('vg-user',d.user.name);
    saveState(await req('GET','/state'));
    return {user:d.user,created};
  }

  /* orders are created only by the checkout page, on the server (POST /api/orders).
     Here: send any new cancellations or ratings of orders the server already has */
  async function syncOrders(list){
    const srv=readJ(SRV,{});let changed=false;
    for(const o of list){
      const s=srv[o.id];if(!s)continue;
      if(o.cancelled&&!s.c){await req('POST','/orders/'+o.id+'/cancel',{reason:o.cancelled.reason||''},{keepalive:true});s.c=true}
      if(o.rating&&(!s.r||s.rs!==o.rating.stars||s.rc!==o.rating.comment)){await req('POST','/orders/'+o.id+'/rate',{stars:o.rating.stars,comment:o.rating.comment||''},{keepalive:true});s.r=true;s.rs=o.rating.stars;s.rc=o.rating.comment}
    }
    writeJ(SRV,srv);return changed;
  }

  async function push(k,v){
    if(k==='fc-cart')return req('PUT','/cart',{items:v||{}},{keepalive:true});
    if(k==='vg-wish')return req('PUT','/wishlist',{ids:v||[]},{keepalive:true});
    if(k==='vg-profile')return req('PUT','/profile',v||{},{keepalive:true});
    if(k==='vg-addresses')return req('PUT','/addresses',{addresses:v||[]},{keepalive:true});
    if(k==='vg-orders')return syncOrders(v||[]);
  }

  /* each save waits a moment (so quick clicks become one request), runs in order, and is sent at once if the page closes */
  const pending={};let chain=Promise.resolve();
  function run(k){
    if(!(k in pending))return;const v=pending[k];delete pending[k];
    chain=chain.then(()=>push(k,v)).catch(e=>{
      if(e.status===401){try{localStorage.removeItem(TK);sessionStorage.removeItem(TK)}catch(x){}console.warn('Signed out by the server; changes stay in this browser.')}
      else console.warn('Could not save '+k+' to the server:',e.message);
    });
  }
  const timers={};
  window.VGSync=(k,v)=>{
    if(!HTTP||!token()||!USER_KEYS.includes(k)||k===SRV)return;
    pending[k]=v;clearTimeout(timers[k]);timers[k]=setTimeout(()=>run(k),300);
  };
  addEventListener('pagehide',()=>Object.keys(pending).forEach(k=>{clearTimeout(timers[k]);run(k)}));

  /* signed out (no vg-user) but a server session is left over: forget that shopper's data */
  try{if(HTTP&&token()&&!(localStorage.getItem('vg-user')||sessionStorage.getItem('vg-user')))clearUserData()}catch(e){}

  /* delivery status, courier, tracking number and history set in the admin dashboard:
     copy them into this browser's orders, then tell the page with a "vg-orders" event so it can redraw */
  async function refreshOrders(){
    if(!HTTP||!token())return false;
    const local=readJ('vg-orders',null);if(!local||!local.length)return false;
    let d;try{d=await req('GET','/orders')}catch(e){return false}
    const srv=readJ(SRV,{});let changed=false;
    for(const s of d.orders||[]){
      const o=local.find(x=>x.id===s.id);if(!o)continue;
      if(o.adminStatus!==undefined){delete o.adminStatus;changed=true}   // left over from before Step 4
      if(s.status!==o.status){o.status=s.status;changed=true}
      if(JSON.stringify(s.delivery||null)!==JSON.stringify(o.delivery||null)){o.delivery=s.delivery;changed=true}
      if(JSON.stringify(s.payment||null)!==JSON.stringify(o.payment||null)){o.payment=s.payment;changed=true}   // Step 6: paid / awaiting / failed, set by the server only
      if(s.cancelled&&!o.cancelled){o.cancelled=s.cancelled;if(srv[o.id])srv[o.id].c=true;changed=true}
    }
    if(changed){writeJ('vg-orders',local);writeJ(SRV,srv);dispatchEvent(new Event('vg-orders'))}
    return changed;
  }
  refreshOrders();

  /* an order the server just created or sent: put it first in this browser's order list (My orders reads it) */
  function rememberOrder(o){
    const all=readJ('vg-orders',[]);const i=all.findIndex(x=>x.id===o.id);if(i<0)all.unshift(o);else all[i]=o;writeJ('vg-orders',all);
    const srv=readJ(SRV,{});srv[o.id]={c:!!o.cancelled,r:!!o.rating,rs:o.rating&&o.rating.stars,rc:o.rating&&o.rating.comment};writeJ(SRV,srv);
  }

  window.VGApi={available,signIn,register,request:req,token,rememberOrder,pull:async()=>{saveState(await req('GET','/state'))},refreshOrders,clearUserData,flush:()=>chain};
})();
