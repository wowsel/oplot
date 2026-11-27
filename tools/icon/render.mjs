// Renders the icons of the web app from public/icons/icon.svg. Run it in the browser check's container:
//   docker run --rm --network none -e HOME=/tmp -v "$PWD":/work -w /work mcr.microsoft.com/playwright:v1.63.0-noble node tools/icon/render.mjs
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const svg = await readFile('public/icons/icon.svg', 'utf8');
const browser = await chromium.launch();
for (const size of [192, 512]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  await page.screenshot({ path: `public/icons/icon-${size}.png` });
  await page.close();
}
await browser.close();
