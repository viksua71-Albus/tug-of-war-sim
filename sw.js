/* Sogatira Sim v1.6.2 — Service Worker */
const CACHE = 'tug-of-war-sim-v1.6.2';
const ASSETS = [
  './', './index.html', './styles.css?v=1.6.2',
  './db.js?v=1.6.2', './engine.js?v=1.6.2', './arena.js?v=1.6.2', './faces.js?v=1.6.2',
  './audio.js?v=1.6.2', './bulk.js?v=1.6.2', './countdown.js?v=1.6.2', './elo.js?v=1.6.2',
  './career.js?v=1.6.2', './tourney.js?v=1.6.2', './hof.js?v=1.6.2', './profile.js?v=1.6.2',
  './compare.js?v=1.6.2', './broadcast.js?v=1.6.2', './app.js?v=1.6.2',
  './manifest.json', './icons/icon.svg'
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
