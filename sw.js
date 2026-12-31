/* Sogatira Sim v1.6.3 — Service Worker */
const CACHE = 'tug-of-war-sim-v1.6.3';
const ASSETS = [
  './', './index.html', './styles.css?v=1.6.3',
  './db.js?v=1.6.3', './engine.js?v=1.6.3', './arena.js?v=1.6.3', './faces.js?v=1.6.3',
  './audio.js?v=1.6.3', './bulk.js?v=1.6.3', './countdown.js?v=1.6.3', './elo.js?v=1.6.3',
  './career.js?v=1.6.3', './tourney.js?v=1.6.3', './hof.js?v=1.6.3', './profile.js?v=1.6.3',
  './compare.js?v=1.6.3', './broadcast.js?v=1.6.3', './app.js?v=1.6.3',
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
