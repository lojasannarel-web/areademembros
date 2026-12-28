/* Service worker da área Pilates Cristão.
   Cache só da casca pública do app. Nada de dado de aluna,
   nada de rota /api/ autenticada, nada de material. */
const CACHE = 'pilates-cristao-casca-v5';
const CASCA = ['/', '/manifest.webmanifest', '/pc-marca.png', '/membros-visual.css', '/pc-ui.js', '/pc-extras.js'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(CASCA))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  /* Rotas da API e material: sempre rede, nunca cache. */
  if (url.pathname.startsWith('/api/') && url.pathname !== '/api/icon') return;
  if (url.pathname === '/quiz.html') return;

  if (req.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html')) {
    /* Rede primeiro para nunca prender versão velha. */
    event.respondWith(
      fetch(req)
        .then((resp) => {
          if(resp.ok && resp.type==='basic') {
            const copia = resp.clone();
            event.waitUntil(caches.open(CACHE).then((cache) => cache.put('/', copia)));
          }
          return resp;
        })
        .catch(() => caches.match('/'))
    );
    return;
  }

  if (CASCA.includes(url.pathname + url.search) || url.pathname === '/manifest.webmanifest') {
    event.respondWith(
      caches.match(req).then((guardado) => {
        const rede = fetch(req).then((resp) => {
          const copia = resp.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copia));
          return resp;
        }).catch(() => guardado);
        return guardado || rede;
      })
    );
  }
});
