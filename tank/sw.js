const CACHE='spellenwereld-tank-v2';
const FILES=['./','./index.html','./style.css','./three.min.js','./data.js','./models.js','./sfeer.js','./maps.js','./game.js',
  ...['ft17','sherman','t34','amx13','panther','tiger','is2','leo2','abrams','t90','maus','k2','rups','wiel'].map(n=>`./textures/${n}.jpg`)];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('spellenwereld-tank-')&&x!==CACHE).map(x=>caches.delete(x)))).then(()=>self.clients.claim()));});
// netwerk eerst (altijd de nieuwste versie), de cache alleen als je offline bent
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  e.respondWith(fetch(e.request,{cache:'no-cache'}).then(res=>{if(res.ok){const cp=res.clone();caches.open(CACHE).then(c=>c.put(e.request,cp));}return res;}).catch(()=>caches.match(e.request)));
});
