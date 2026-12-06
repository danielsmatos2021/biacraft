// Service worker do BiaCraft: guarda o jogo no aparelho para abrir sem internet.
// - A página (index.html) vem da rede quando há internet (para pegar atualizações) e do cache quando não há.
// - Os outros arquivos (JS, ícones) vêm do cache; os nomes dos JS mudam a cada versão, então não ficam velhos.
const CACHE = 'biacraft-v2';
const SHELL = ['./', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png', './icon.svg'];

// arquivos citados pelo index.html (src="..." e href="...")
const assetsOf = (html) => [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]).filter((u) => !/^(https?:|data:|#)/.test(u));

async function cacheIndex(cache, res) {
  const html = await res.clone().text();
  await cache.put('./', res);
  const assets = assetsOf(html).map((u) => new URL(u, self.registration.scope).href);
  await Promise.all(assets.map(async (u) => { if (!(await cache.match(u))) await cache.add(u); }));
  // apaga JS/CSS de versões antigas (os mapas das cidades, baixados quando a pessoa joga nelas, ficam guardados)
  for (const req of await cache.keys()) {
    if (/\/assets\/[^?]*\.(js|css)$/.test(req.url) && !assets.includes(req.url)) await cache.delete(req);
  }
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL.slice(1));
    await cacheIndex(cache, await fetch('./', { cache: 'no-store' }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // contas/pagamento e painel do admin: sempre pela rede, nunca do cache
  if (url.pathname.includes('/api/') || url.pathname.endsWith('/admin.html') || url.pathname.endsWith('/admin')) return;

  if (req.mode === 'navigate') {
    // rede primeiro (no máximo 4 s), senão o jogo guardado
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await Promise.race([
          fetch(url.pathname, { cache: 'no-store' }),
          new Promise((_, rej) => setTimeout(() => rej(new Error('lento')), 4000)),
        ]);
        if (res.ok) { e.waitUntil(cacheIndex(cache, res.clone())); return res; }
      } catch { /* sem internet */ }
      return (await cache.match('./')) || Response.error();
    })());
    return;
  }

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req);
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok && /\/assets\//.test(url.pathname)) cache.put(req, res.clone());
    return res;
  })());
});
