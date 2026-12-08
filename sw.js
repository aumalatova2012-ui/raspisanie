// Service worker: приложение открывается из кэша сразу, даже без интернета.
// При изменении файлов приложения увеличь номер версии, чтобы телефон подтянул новое.
const VERSION = 'raspisanie-v3';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // cache: 'reload' — берём свежие файлы с сервера, а не из HTTP-кэша браузера
    await Promise.all(SHELL.map(async url => {
      const resp = await fetch(new Request(url, { cache: 'reload' }));
      if (!resp.ok) throw new Error('Не скачался ' + url);
      await cache.put(url, resp);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

// Обновить файл в кэше в фоне, если есть сеть
async function refresh(cache, key, req) {
  try {
    const resp = await fetch(req, { cache: 'no-cache' });
    if (resp.ok && !resp.redirected) await cache.put(key, resp.clone());
    return resp;
  } catch (e) { return null; }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // Файлы данных: только сеть. Без сети честно отвечаем ошибкой,
  // приложение возьмёт данные, загруженные в память телефона.
  if (url.pathname.includes('/data/')) {
    e.respondWith(fetch(req).catch(() => new Response('{"error":"offline"}', {
      status: 503, headers: { 'Content-Type': 'application/json' } })));
    return;
  }

  // Открытие приложения: всегда index.html из кэша, обновление в фоне
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(VERSION);
      const cached = await cache.match('./index.html') || await cache.match('./');
      const fresh = refresh(cache, './index.html', './index.html');
      if (cached) { e.waitUntil(fresh); return cached; }
      return (await fresh) || new Response('<meta charset="utf-8"><p style="font:18px sans-serif;padding:24px">Нет интернета, а приложение ещё не сохранилось на телефон. Открой его один раз с интернетом.</p>',
        { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    })());
    return;
  }

  // Остальное (иконки, манифест): из кэша, иначе из сети
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) { e.waitUntil(refresh(cache, req, req)); return cached; }
    const fresh = await refresh(cache, req, req);
    return fresh || new Response('', { status: 504 });
  })());
});
