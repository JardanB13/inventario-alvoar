// Guarda a tela do sistema no celular: abre na hora, mesmo com o servidor dormindo ou sem sinal.
// Os dados (/api) nunca são guardados aqui: sempre vão direto para o servidor.
// Ao mudar a versão aqui, mude também o ?v= dos arquivos no index.html (o navegador guarda os scripts pelo endereço)
const CACHE = 'inventario-alvoar-v23';
const TELA = ['./', 'index.html', 'config.js', 'manifest.webmanifest', 'icon-192.png', 'css/app.css',
  'js/nucleo.js', 'js/regras.js', 'js/dados.js', 'js/excel.js', 'js/conferente.js', 'js/analista.js', 'js/app.js'];

self.addEventListener('install', e => {
  // cache: 'reload' busca no GitHub, não na cópia de 10 minutos do navegador
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(TELA.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.pathname.includes('/api/') || u.pathname.endsWith('/saude') || u.pathname.endsWith('/vivo')) return;
  const mesmoSite = u.origin === location.origin, excel = u.hostname === 'cdn.jsdelivr.net';
  if (!mesmoSite && !excel) return;
  // Tenta a versão nova primeiro; se o servidor demorar (dormindo) ou não houver sinal, usa a guardada
  e.respondWith(caches.open(CACHE).then(async c => {
    const guardado = await c.match(e.request, { ignoreSearch: mesmoSite });
    // no-cache: confere com o GitHub se o arquivo mudou (rápido quando não mudou), para a versão nova aparecer na hora
    const rede = fetch(mesmoSite ? e.request.url : e.request, mesmoSite ? { cache: 'no-cache', credentials: 'same-origin' } : undefined).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (!guardado) return rede;
    const espera = new Promise(ok => setTimeout(() => ok(guardado), mesmoSite ? 4000 : 0));
    return Promise.race([rede.catch(() => guardado), espera]);
  }));
});
