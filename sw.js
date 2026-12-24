/* Service Worker: sorgt dafür, dass die App offline funktioniert.
   Wenn ihr Dateien ändert, die Versionsnummer unten erhöhen (v1 -> v2),
   dann holen sich alle Handys die neue Fassung. */
const CACHE = 'tischrunde-v4';
const ASSETS = [
  './', './index.html', './styles.css', './app.js', './handy.js', './games.json', './fragen.json',
  './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Erst Netz versuchen (damit Änderungen schnell ankommen), bei schlechtem
// oder fehlendem Netz nach 3 Sekunden auf die gespeicherte Kopie zurückfallen.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req, { ignoreSearch: true });
    // Antwortet der Server mit einem Fehler (z. B. 404, weil die Seite gerade
    // nicht veröffentlicht ist), lieber die gespeicherte Kopie zeigen.
    const network = fetch(req).then((res) => {
      if (res && res.ok) { cache.put(req, res.clone()); return res; }
      return cached || res;
    });
    if (!cached) return network.catch(() => caches.match('./index.html'));
    const timeout = new Promise((resolve) => setTimeout(() => resolve(cached), 3000));
    return Promise.race([network.catch(() => cached), timeout]);
  })());
});
