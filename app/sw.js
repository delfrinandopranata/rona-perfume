// Public, fictional assets only. Never cache the API, receipts or customer data.
const cacheName='rona-pilot-4'
const files=['/','/index.html','/studio.mjs','/model.mjs','/style.css','/assets/mark.svg','/assets/rona-campaign.png','/assets/fonts/CormorantGaramond_700Bold.ttf','/assets/fonts/DMSans_400Regular.ttf','/assets/fonts/DMSans_700Bold.ttf','/manifest.webmanifest','/assets/icon-192.png','/assets/icon-512.png']
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(files))))
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('rona-pilot-')&&k!==cacheName).map(k=>caches.delete(k))))))
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url)
 if(e.request.method!=='GET'||u.origin!==location.origin||u.search||!files.includes(u.pathname))return
 e.respondWith(fetch(e.request).catch(async()=>await (await caches.open(cacheName)).match(e.request)||Response.error()))
})
