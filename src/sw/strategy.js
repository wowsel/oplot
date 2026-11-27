// How the service worker answers each request: the page and the lists from the network first (with
// the stored copy when there is no network), the code of this build from its store, the pictures
// and sounds kept once they have been asked for. Plain JavaScript: the build copies it into sw.js.

/** The files that are fetched anew whenever there is a network: they name everything else. */
export const FRESH = ['', 'index.html', 'assets/manifest.json', 'assets/audio/audio.json', 'manifest.webmanifest', 'manifest.en.webmanifest', 'boot.js'];

/**
 * @param {string} url the address asked for
 * @param {string} scope the address of the game's folder, ending in '/'
 * @param {readonly string[]} shell the files of this build, relative to the folder
 * @returns {'network-first' | 'cache-first' | 'cache-on-use' | 'pass'}
 */
export function strategyFor(url, scope, shell) {
  if (!url.startsWith(scope)) return 'pass';
  const rest = url.slice(scope.length);
  const path = rest.split('#')[0].split('?')[0];
  if (path === 'sw.js') return 'pass';
  if (FRESH.includes(path)) return 'network-first';
  if (shell.includes(path)) return 'cache-first';
  if (path.startsWith('assets/')) return 'cache-on-use';
  return 'pass';
}

/** The name of the store of a build. */
export const storeName = (build) => `oplot-${build}`;

/** Of the stores there are, those of other builds: they are removed when this build takes over. */
export const staleStores = (names, build) => names.filter((n) => n.startsWith('oplot-') && n !== storeName(build));
