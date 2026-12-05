import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const assets = readdirSync('apps/web/dist/assets').map(
  (file) => `/assets/${file}`,
);
const files = [
  '/',
  '/manifest.webmanifest',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
  ...assets,
];
const hash = createHash('sha256');
for (const file of files)
  hash.update(
    readFileSync(`apps/web/dist${file === '/' ? '/index.html' : file}`),
  );
const version = hash.digest('hex').slice(0, 16);
writeFileSync(
  'apps/web/dist/sw.js',
  `const CACHE='resq-static-${version}';const FILES=${JSON.stringify(files)};
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)));});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('resq-static-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(event.request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/'))return;if(event.request.mode==='navigate'){event.respondWith(fetch(event.request).catch(()=>caches.open(CACHE).then(cache=>cache.match('/',{ignoreVary:true}))));return;}if(FILES.includes(url.pathname))event.respondWith(caches.open(CACHE).then(cache=>cache.match(url.pathname,{ignoreVary:true})).then(cached=>cached||fetch(event.request)));});\n`,
);
// The worker caches public build assets only. Never cache map tiles or API responses.
void readFileSync('apps/web/dist/index.html');
console.log(
  'Generated versioned offline app shell. API data and external map tiles excluded.',
);
