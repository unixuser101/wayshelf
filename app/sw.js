/* Wayshelf offline helper: keeps the app itself on the phone so it opens with no signal. The trips and photos are in
   the phone's own storage (IndexedDB), not here. A new version is taken when the traveller isn't busy (app.js decides). */
var CACHE = 'wayshelf-__BUILD__';
// app.css and app.js carry the version in their address (index.html asks for them so), which the website's CDN has
// never kept, so a new version is always the new files
var SHELL = ['./', 'index.html', 'app.css?v=__BUILD__', 'app.js?v=__BUILD__','manifest.json', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'icons/favicon-48.png', 'icons/tailorway.svg', 'edition.js', 'icons/symbol-480.png', 'fonts/Montserrat-latin.woff2', 'fonts/OpenSans-latin.woff2',
  'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/qrcode.js', 'heritage.json?v=__BUILD__', 'world.json?v=__BUILD__', 'places.json?v=__BUILD__', 'help.json?v=__BUILD__', 'collections.json?v=__BUILD__'];

self.addEventListener('install', function (ev) {
  // fetched fresh from the website, never from the browser's own cache (which the site lets keep files for a week),
  // or a new version would be put together from the old version's files
  ev.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(SHELL.map(function (u) {
      return fetch(new Request(u, { cache: 'reload' })).then(function (r) { if (!r.ok) throw new Error(u + ' ' + r.status); return c.put(u, r); });
    }));
  }).then(function () {
    // takes over at once: an older Wayshelf may never hand over (b94 only did when its band was tapped), and the page
    // reloads itself onto the new version, saving anything being written first
    return self.skipWaiting();
  }));
});
self.addEventListener('activate', function (ev) {
  ev.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('wayshelf-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('message', function (ev) { if (ev.data === 'skip') self.skipWaiting(); });
self.addEventListener('fetch', function (ev) {
  var req = ev.request;
  var url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;     // weather and place lookups go straight out
  if (url.searchParams.has('fresh')) return;                              // the app asking the website for the newest version
  if (req.mode === 'navigate') {
    ev.respondWith(caches.match('index.html').then(function (r) { return r || fetch(req); }));
    return;
  }
  ev.respondWith(caches.match(req, { ignoreSearch: true }).then(function (r) { return r || fetch(req); }));
});
