// The service worker's own work: put this build's files away when it is installed, remove the
// stores of older builds when it takes over, and answer requests as strategyFor says. A new build
// takes over at the next start of the game, never in the middle of a battle.
/* global BUILD, SHELL, strategyFor, storeName, staleStores, self, caches, fetch */

const NETWORK_WAIT_MS = 3000;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(storeName(BUILD)).then((store) => store.addAll(SHELL.map((f) => (f === '' ? './' : f)))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(staleStores(names, BUILD).map((n) => caches.delete(n)))));
});

/** The network, but not for longer than a moment; then whatever was kept. */
async function networkFirst(request) {
  const store = await caches.open(storeName(BUILD));
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), NETWORK_WAIT_MS);
  try {
    const fresh = await fetch(request, { signal: abort.signal });
    if (fresh.ok) await store.put(request, fresh.clone());
    return fresh;
  } catch (e) {
    const kept = await store.match(request, { ignoreSearch: true });
    if (kept) return kept;
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function fromStore(request, keep) {
  const store = await caches.open(storeName(BUILD));
  const kept = await store.match(request);
  if (kept) return kept;
  const fresh = await fetch(request);
  if (keep && fresh.ok && fresh.status === 200) await store.put(request, fresh.clone());
  return fresh;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const way = strategyFor(request.url, self.registration.scope, SHELL);
  if (way === 'network-first') event.respondWith(networkFirst(request));
  else if (way === 'cache-first') event.respondWith(fromStore(request, true));
  else if (way === 'cache-on-use') event.respondWith(fromStore(request, true));
});
