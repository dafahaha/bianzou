/* 变奏 · Service Worker
   App Shell 预缓存，离线可用；/api 一律走网络 */
const V = 'bianzou-v16-8';
const SHELL = [
  './',
  './index.html',
  './app.css',
  './manifest.webmanifest',
  './js/almanac.js',
  './js/rhythm.js',
  './js/store.js',
  './js/notify.js',
  './js/sound.js',
  './js/ink.js',
  './js/paper.js',
  './js/ai.js',
  './js/ui.js',
  './js/focus.js',
  './js/sync.js',
  './js/app.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-64.png'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(V).then(c => c.addAll(SHELL))
  );
});

/* 用户在提示条上点了「换成新版」才接管，避免打断正在写的东西 */
self.addEventListener('message', e => {
  if (e.data && e.data.type === 'skip') self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== V).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.pathname.startsWith('/api/')) return; // 交给网络
  /* 隧道地址是随时会变的东西，缓存了就会把壳指到死掉的域名上 */
  if (/\/tunnel\.json$/.test(url.pathname)) return;

  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(hit => {
      if (hit) {
        /* 后台悄悄更新 */
        fetch(req).then(res => {
          if (res && res.ok) caches.open(V).then(c => c.put(req, res.clone()));
        }).catch(() => {});
        return hit;
      }
      return fetch(req).then(res => {
        if (res && res.ok && url.origin === location.origin) {
          const copy = res.clone();
          caches.open(V).then(c => c.put(req, copy));
        }
        return res;
      }).catch(() => caches.match('./index.html'));
    })
  );
});

/* 点击通知回到应用 */
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window' }).then(list => {
      for (const c of list) if ('focus' in c) return c.focus();
      if (self.clients.openWindow) return self.clients.openWindow('./');
    })
  );
});

