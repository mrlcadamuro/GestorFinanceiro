// Guarda a "casca" do app para abrir rápido e funcionar sem internet.
// Dados e IA sempre vão para a rede.
const CACHE = 'rumo-v5';
const SHELL = ['/app', '/styles.css', '/core.js', '/app.js', '/manifest.webmanifest', '/icons/icon-192.png', '/brand/logo.svg'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== 'gf-share').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // Compartilhar com o app (Android): guarda o texto/imagem e abre o app para ler
  if (e.request.method === 'POST' && url.origin === location.origin && url.pathname === '/share') {
    e.respondWith((async () => {
      try {
        const f = await e.request.formData(); const c = await caches.open('gf-share');
        const text = [f.get('title'), f.get('text'), f.get('url')].filter(Boolean).join('\n');
        if (text) await c.put('/share/text', new Response(text));
        const img = f.get('image'); if (img && img.size) await c.put('/share/image', new Response(img, { headers: { 'content-type': img.type } }));
      } catch (err) {}
      return Response.redirect('/app?share=1', 303);
    })());
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // rede primeiro (pega atualizações), cache se estiver offline
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request).then(r => r || (url.pathname.startsWith('/app') ? caches.match('/app') : undefined)))
  );
});
