// CDM Portal service worker
// Bump CACHE when you want to force every device to drop old files.
const CACHE = 'cdm-portal-v1';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'cdm.png', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
const CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Only our own files and the pinned Supabase library are cached.
  // Everything else (Supabase database/API calls, etc.) always goes straight to the network,
  // so grades and accounts are never served stale.
  const own = url.origin === location.origin;
  const lib = req.url.startsWith(CDN);
  if (!own && !lib) return;

  if (lib) { // versioned file: cache first
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res; })));
    return;
  }

  // own files: network first (new deploys show up right away), cache when offline
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error())))
  );
});
