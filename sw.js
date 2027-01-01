/* Sogatira Sim v1.7.1 — Service Worker */
const CACHE = 'tug-of-war-sim-v1.7.1';
const ASSETS = [
  './', './index.html', './styles.css?v=1.7.1',
  './db.js?v=1.7.1', './engine.js?v=1.7.1', './arena.js?v=1.7.1', './faces.js?v=1.7.1',
  './audio.js?v=1.7.1', './bulk.js?v=1.7.1', './countdown.js?v=1.7.1', './elo.js?v=1.7.1',
  './career.js?v=1.7.1', './tourney.js?v=1.7.1', './hof.js?v=1.7.1', './profile.js?v=1.7.1',
  './compare.js?v=1.7.1', './broadcast.js?v=1.7.1', './app.js?v=1.7.1',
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
