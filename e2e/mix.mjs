// The mix by numbers, not a check (asked for by name: `sh e2e/docker.sh mix`): each sound alone,
// then a busy late night — its theme, its sounds and ten seconds of battle — mixed offline.
import { load, openPage } from './lib.mjs';

export async function mix(browser, url) {
  console.log('\nthe mix, measured');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await openPage(context, 'mix');
  await load(page, url);
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(400);
  await page.evaluate(() => window.__oplot.playBot('sensible', (st) =>
    st.phase === 'night' && st.day >= 9 && st.units.filter((u) => u.side === 'enemy').length >= 16));
  const night = await page.evaluate(() => window.__oplot.state.day);
  const timeline = await page.evaluate(() => window.__oplot.recordSteps(300));
  const counts = {};
  for (const { cue } of timeline) counts[cue.key] = (counts[cue.key] ?? 0) + 1;
  console.log(`  night ${night}: ${timeline.length} sounds asked for in 10 s of battle: ${Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}`);
  const r = await page.evaluate((tl) => window.__oplot.audioReport(tl), timeline);
  console.log('  each sound alone (peak dBFS, loudest 400 ms LUFS, length s, × mix gain):');
  for (const [k, v] of Object.entries(r.keys)) console.log(`    ${k.padEnd(14)} ${String(v.peak).padStart(6)} ${String(v.loudest).padStart(6)} ${String(v.seconds).padStart(5)}`);
  console.log(`  the mix: ${JSON.stringify(r.mix)}`);
  await context.close();
}
