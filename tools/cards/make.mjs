// The small pictures of the lands for the first screen: public/cards/<land>.webp, a piece of the
// land's painted ground round its castle, with the castle standing on it. The first screen shows
// these and not the whole painted ground, which is megabytes and is for the battle.
// Run it in the browser check's container after the ground or the castle has been repainted, or a land added:
//   npm run build && docker run --rm --network none -e HOME=/tmp -v "$PWD":/work -w /work mcr.microsoft.com/playwright:v1.63.0-noble node tools/cards/make.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { serve } from '../../e2e/server.mjs';

/** The picture: three to two, as the card shows it, at twice and more its size on the screen. */
const W = 360, H = 240;
/** How many cells of the land the picture is wide. */
const CELLS = 9;
const QUALITY = 0.8;

const server = await serve('dist');
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`${server.url}/?dev=1`);
await page.waitForFunction(() => window.__oplot !== undefined);
const made = await page.evaluate(async ([w, h, cells, q]) => {
  const list = await (await fetch('./assets/manifest.json')).json();
  const load = async (file) => {
    const img = new Image();
    img.src = `./assets/${file}`;
    await img.decode();
    return img;
  };
  const castle = list.sprites['building.castle.1'];
  const castleImg = await load(castle.file);
  const out = {};
  for (const land of Object.values(window.__oplot.game.opts.content.lands)) {
    const entry = list.grounds?.[land.id] ?? (land.id === 'greenford' ? list.ground : null);
    if (!entry) continue;
    // The built game carries the ground in its light format; the art's own PNG is tried after it.
    const ground = await load(entry.file.replace(/\.png$/, '.webp')).catch(() => load(entry.file));
    // Points of the painted ground to a cell, across and down.
    const cw = ground.naturalWidth / land.width, ch = ground.naturalHeight / land.height;
    const cx = land.castle.x + land.castle.w / 2, foot = land.castle.y + land.castle.h;
    // The castle a little below the middle, the piece kept inside the land.
    const sw = cells * cw, sh = sw * (h / w);
    const sx = Math.max(0, Math.min(ground.naturalWidth - sw, cx * cw - sw / 2));
    const sy = Math.max(0, Math.min(ground.naturalHeight - sh, foot * ch - sh * 0.66));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(ground, sx, sy, sw, sh, 0, 0, w, h);
    const k = w / sw;
    const dw = castle.cellsWide * cw * k, dh = dw * (castle.h / castle.w);
    ctx.drawImage(castleImg, (cx * cw - sx) * k - dw * castle.anchorX, (foot * ch - sy) * k - dh * castle.anchorY, dw, dh);
    const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/webp', q));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    out[land.id] = btoa(s);
  }
  return out;
}, [W, H, CELLS, QUALITY]);
await mkdir('public/cards', { recursive: true });
for (const [id, b64] of Object.entries(made)) {
  const bytes = Buffer.from(b64, 'base64');
  await writeFile(`public/cards/${id}.webp`, bytes);
  console.log(`public/cards/${id}.webp: ${W}x${H}, ${(bytes.length / 1024).toFixed(1)} kB`);
}
await browser.close();
await server.close();
