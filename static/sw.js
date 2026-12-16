// Gece Masası — service worker
// Yalnızca görünüm dosyalarını (CSS, simgeler) önbelleğe alır. Sayfalar ve
// /api istekleri her zaman ağdan gelir: kişisel veri (notlar, görevler)
// cihazda saklanmaz. İnternet yoksa sade bir "çevrimdışı" sayfası gösterilir.
const CACHE = 'masa-v1';
const SHELL = [
  '/static/desk.css',
  '/static/auth.css',
  '/static/icons/icon-192.png',
  '/static/icons/icon-512.png',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const OFFLINE_HTML = `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Çevrimdışı</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#16110d;color:#f1e7d8;
font:16px/1.5 system-ui,sans-serif;text-align:center;padding:24px}h1{font:600 1.6rem Georgia,serif;margin:0 0 6px}
p{color:#b8a994;margin:0 0 18px}button{background:#f0a73c;color:#26170a;border:0;border-radius:8px;
padding:11px 18px;font-weight:700;cursor:pointer}</style></head><body><div>
<h1>Masa şu an çevrimdışı</h1><p>İnternet bağlantın gelince kaldığın yerden devam edersin.</p>
<button onclick="location.reload()">Tekrar dene</button></div></body></html>`;

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Sayfa açılışları: her zaman ağ; yoksa çevrimdışı sayfası
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() =>
      new Response(OFFLINE_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
    return;
  }

  // Statik dosyalar: önce ağ (yeni sürüm hemen gelsin), yoksa önbellek
  if (url.pathname.startsWith('/static/')) {
    event.respondWith(caches.open(CACHE).then(cache =>
      fetch(req).then(res => {
        if (res.ok) cache.put(req, res.clone());
        return res;
      }).catch(() => cache.match(req, { ignoreSearch: true }))
    ));
  }
  // /api ve geri kalan her şey: dokunma (doğrudan ağ)
});
