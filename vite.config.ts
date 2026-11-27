import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import preact from '@preact/preset-vite';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * The art pipeline leaves its working files next to the art: the ground as a 12 MB PNG and a
 * preview of the whole set. The built game does not carry them: it loads the ground as WebP
 * (made by tools/ground/webp.mjs), and keeps the JPEG only when there is no WebP.
 */
function leanArt(): Plugin {
  let out = 'dist';
  return {
    name: 'oplot-lean-art',
    apply: 'build',
    configResolved(config) {
      out = config.build.outDir;
    },
    closeBundle() {
      const assets = join(out, 'assets');
      const drop = ['preview.png'];
      // The working pictures of each land's ground: the game asks for the WebP, and for the JPEG only where there is no WebP.
      for (const name of readdirSync(assets)) {
        const m = /^(ground(\.[\w-]+)?)\.(png|jpg)$/.exec(name);
        if (!m) continue;
        if (m[3] === 'png' || existsSync(join(assets, `${m[1]}.webp`))) drop.push(name);
      }
      for (const name of drop) rmSync(join(assets, name), { force: true });
    },
  };
}

/**
 * The service worker, written at the end of the build: the files of this build to put away at
 * install (the shell: the page, its code and styles, the icons, the small pictures of the lands for the first screen; not the art), a name for the build,
 * and the code of `src/sw`. Pictures and sounds are kept when they are first asked for.
 */
function serviceWorker(): Plugin {
  let out = 'dist';
  return {
    name: 'oplot-service-worker',
    apply: 'build',
    configResolved(config) {
      out = config.build.outDir;
    },
    closeBundle() {
      const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
        .flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [relative(out, join(dir, e.name)).split(sep).join('/')]));
      const shell = ['', ...files(out).filter((f) =>
        f === 'index.html' || f === 'boot.js' || f === 'manifest.webmanifest' || f.startsWith('icons/') || f.startsWith('cards/') || /^assets\/index-[\w-]+\.(js|css)$/.test(f))].sort();
      const build = createHash('sha256').update(shell.join('\n')).update(readFileSync(join(out, 'index.html'))).digest('hex').slice(0, 12);
      const code = (name: string): string => readFileSync(join('src', 'sw', name), 'utf8').replace(/^export /gm, '');
      const text = [
        `// Made by the build (vite.config.ts) from src/sw. Build ${build}.`,
        `const BUILD = ${JSON.stringify(build)};`,
        `const SHELL = ${JSON.stringify(shell)};`,
        code('strategy.js'),
        code('worker.js'),
      ].join('\n');
      writeFileSync(join(out, 'sw.js'), text);
    },
  };
}

/** The git commit the game is built from: told by the builder of the image (OPLOT_COMMIT), else asked of git here, else unknown. */
function commit(): string {
  const told = (process.env.OPLOT_COMMIT ?? '').trim();
  if (/^[0-9a-f]{7,40}$/.test(told)) return told.slice(0, 12);
  try {
    return execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || 'unknown';
  } catch {
    return 'unknown';
  }
}

export default defineConfig({
  define: { __OPLOT_COMMIT__: JSON.stringify(commit()) },
  // Relative paths: the built game works from any folder of a static host.
  base: './',
  plugins: [preact(), leanArt(), serviceWorker()],
  // Nothing is served to the outside: the development and preview servers listen on this machine only.
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' },
  build: {
    target: 'es2022',
    // Phaser alone is larger than the default warning limit.
    chunkSizeWarningLimit: 2000,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    // Whole battles are played by bots in some tests: on a busy machine five seconds are not always enough.
    testTimeout: 30_000,
  },
});
