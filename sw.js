// Core UI is a single self-contained document: the scripts and stylesheet cannot
// be resolved from a different release, even after an interrupted update.
const CACHE='chip-stack-v10.11.1';
const ASSETS=['./','./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS.map(url=>new Request(url,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('chip-stack-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url),scope=new URL(self.registration.scope);
 if(e.request.method!=='GET'||u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
 e.respondWith(fetch(e.request,{cache:'no-cache'}).then(async r=>{
   if(r.ok&&r.type==='basic'&&ASSETS.some(a=>new URL(a,scope).href===u.href)){
     try{const c=await caches.open(CACHE);await c.put(e.request,r.clone());}catch{}
   }
   return r;
 }).catch(async()=>await caches.match(e.request)||(e.request.mode==='navigate'?await caches.match('./index.html'):Response.error())));
});
