const CACHE='hakayat-shift-test-v1';
const relative=['./','./index.html','../g1.js','../g2.js','../g3.js','./g4-test.js'];
const files=relative.map(p=>new URL(p,self.registration.scope).href);
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(files)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);u.search='';
  if(e.request.method!=='GET'||!files.includes(u.href))return;
  e.respondWith(caches.open(CACHE).then(c=>c.match(u.href)).then(r=>r||fetch(e.request)));
});
