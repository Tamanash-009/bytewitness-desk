const CACHE="bytewitness-desk-v1.1";
const SHELL=["./","./index.html","./style.css","./app.js","./core.js","./demo.js","./logo.svg","./icon-192.png","./icon-512.png","./manifest.webmanifest"];
self.addEventListener("install",e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener("activate",e=>e.waitUntil(self.clients.claim()));
self.addEventListener("fetch",e=>{const u=new URL(e.request.url);if(e.request.method!=="GET"||u.origin!==self.location.origin)return;const allowed=SHELL.some(p=>new URL(p,self.location).pathname===u.pathname);if(!allowed)return;e.respondWith(caches.open(CACHE).then(c=>c.match(e.request)).then(hit=>hit||fetch(e.request)));});
