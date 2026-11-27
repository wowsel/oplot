// Packs the painted ground for the game: public/assets/ground.png -> public/assets/ground.webp.
// The PNG is the art pipeline's output and stays out of the built game; the game loads the WebP.
// Run it in the browser check's container after the ground has been repainted:
//   docker run --rm --network none -e HOME=/tmp -v "$PWD":/work -w /work mcr.microsoft.com/playwright:v1.63.0-noble node tools/ground/webp.mjs [quality]
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { serve } from '../../e2e/server.mjs';

const quality = Number(process.argv[2] ?? 0.86);
const out = process.argv[3] ?? 'public/assets/ground.webp';
const server = await serve('public');
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`${server.url}/manifest.webmanifest`);
const b64 = await page.evaluate(async (q) => {
  const img = new Image();
  img.src = '/assets/ground.png';
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  canvas.getContext('2d').drawImage(img, 0, 0);
  const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/webp', q));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}, quality);
await writeFile(out, Buffer.from(b64, 'base64'));
const png = await readFile('public/assets/ground.png');
console.log(`${out}: ${(Buffer.from(b64, 'base64').length / 1e6).toFixed(2)} MB at quality ${quality} (png ${(png.length / 1e6).toFixed(2)} MB)`);
await browser.close();
await server.close();
