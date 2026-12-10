const CACHE_NAME = 'controle-semanal-v3';
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './manifest.json',
  './icon-512.png',
  './vendor/tailwind.js',
  './vendor/chart.umd.min.js'
];

// Hosts de assets estáticos de terceiros (CSS/JS/fontes). As APIs do
// Firebase/Firestore/Auth NÃO entram aqui: o próprio Firestore já gerencia
// seu cache offline e respostas de API nunca devem ser servidas do cache.
const RUNTIME_CACHE_HOSTS = [
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'cdnjs.cloudflare.com',
  'www.gstatic.com',
  'cdn.jsdelivr.net'
];

self.addEventListener('install', (event) => {
  // cache.addAll falha atomicamente se UM asset falhar, e a instalação
  // inteira é abortada — sem cache, nada funciona offline. Aqui cada
  // asset é guardado por conta própria: um falhar não impede os outros.
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        ASSETS_TO_CACHE.map((asset) =>
          cache.add(asset).catch((err) => {
            console.warn('[sw] não foi possível guardar no cache:', asset, err);
          })
        )
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);

  // Navegação (abrir/recarregar o app): sem isso, offline o navegador
  // mostra a tela "Ops! Você está off-line" em vez do app. Na falha de
  // rede, serve o index.html do cache — nunca resolve undefined.
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() =>
          caches
            .match(event.request)
            .then(
              (cached) =>
                cached || caches.match(new URL('./index.html', self.location.href))
            )
        )
    );
    return;
  }

  // Arquivos do próprio app: cache-first + atualização em segundo plano.
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        const networkFetch = fetch(event.request)
          .then((response) => {
            if (response && response.status === 200) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
            }
            return response;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    );
    return;
  }

  // CDN de terceiros (Font Awesome, Google Fonts, SDK do Firebase):
  // stale-while-revalidate — depois de um primeiro carregamento online,
  // funciona offline. Respostas opacas (no-cors) também são guardadas.
  if (!RUNTIME_CACHE_HOSTS.includes(url.hostname)) return;

  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(event.request).then((cached) => {
        const networkFetch = fetch(event.request)
          .then((response) => {
            if (response && (response.status === 200 || response.type === 'opaque')) {
              cache.put(event.request, response.clone());
            }
            return response;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    )
  );
});
