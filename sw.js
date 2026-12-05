// النت أولاً (عشان التحديثات توصل)، والكاش احتياط لو النت ضعيف.
const CACHE = 'asmaa-v2'; // غيّر الرقم مع كل نسخة جديدة
const SHELL = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/match.js', 'js/names.js',
  'manifest.webmanifest', 'icons/apple-touch-icon.png', 'icons/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const same = new URL(req.url).origin === location.origin;
  // no-cache: يتأكد من السيرفر كل مرة، عشان ما تنخلط ملفات نسخة قديمة مع جديدة
  e.respondWith(
    (same ? fetch(req.url, { cache: 'no-cache' }) : fetch(req)).then((res) => {
      if (res.ok && (same || req.url.includes('fonts.g'))) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    }).catch(() => caches.match(req).then((r) => r || caches.match('index.html')))
  );
});
