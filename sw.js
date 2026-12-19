const CACHE='chip-stack-v4';
const ASSETS=['./','./index.html','./styles.css','./calculator.js','./app.js','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('chip-stack-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;e.respondWith(fetch(e.request).then(async r=>{if(r.ok&&r.type==='basic'&&new URL(e.request.url).pathname.startsWith(new URL(self.registration.scope).pathname)){const c=await caches.open(CACHE);await c.put(e.request,r.clone())}return r}).catch(async()=>await caches.match(e.request)|| (e.request.mode==='navigate'?await caches.match('./index.html'):Response.error())))});
