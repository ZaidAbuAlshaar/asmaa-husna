// النت أولاً (عشان التحديثات توصل)، والكاش احتياط لو النت ضعيف.
const CACHE = 'asmaa-v6'; // غيّر الرقم مع كل نسخة جديدة
const SHELL = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/match.js', 'js/push.js', 'js/quiz.js', 'js/names.js',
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

// ---------- التذكير اليومي ----------
// iOS بيلغي الاشتراك إذا وصل إشعار وما انعرض — فبنعرض إشي دايماً حتى لو الرسالة خربانة.
self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch { m = { body: e.data ? e.data.text() : '' }; }
  const title = m.title || 'الأسماء الحسنى';
  e.waitUntil(self.registration.showNotification(title, {
    body: m.body || 'كمّل حفظ أسماء الله الحسنى اليوم.',
    icon: 'icons/icon-192.png',
    badge: 'icons/icon-192.png',
    lang: 'ar', dir: 'rtl',
    tag: m.tag || 'daily',
    data: { url: m.url || self.registration.scope },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const c = cs.find((x) => x.url.startsWith(self.registration.scope));
    return c ? c.focus() : self.clients.openWindow(url);
  }));
});
