/**
 * The words of the banner a night opens with: which night, and who comes from where, read from the
 * same scouts' report the day showed.
 */
import { STR } from '../strings';
import { UI } from '../strings';
import { gateFace, type GateFace } from './gates';
import type { ScoutGate } from './squads';

/** The longest line of gates by name the banner still shows whole, on a phone too. */
export const BANNER_FITS = 64;

export interface BannerText {
  title: string;
  line: string;
}

/** «a», «a и b», «a, b и c». */
export function listOf(words: readonly string[]): string {
  if (words.length <= 1) return words[0] ?? '';
  return `${words.slice(0, -1).join(', ')} ${UI.and} ${words[words.length - 1]}`;
}

/** An enemy's name for the banner: many of them, or one, in small letters. */
export function enemyName(enemy: string, count: number): string {
  const table = count === 1 ? UI.enemiesOne : UI.enemiesMany;
  if (Object.hasOwn(table, enemy)) return table[enemy];
  return (Object.hasOwn(STR, `unit.${enemy}`) ? STR[`unit.${enemy}`] : enemy).toLowerCase();
}

/** The banner of night `night` of `nights`, for the scouts' report `gates`. */
export function bannerText(gates: readonly ScoutGate[], night: number, nights: number, faces: readonly GateFace[] = []): BannerText {
  const title = night >= nights ? UI.lastNight : UI.nightBanner(night);
  // Gate by gate under the names the land gives them, while that is short enough for one line.
  const named = gates.map((g) => `${gateFace(faces, g.gateId).name}: ${listOf(g.enemies.map((e) => enemyName(e.enemy, e.count)))}`).join('; ');
  if (faces.length > 0 && gates.length > 0 && gates.length <= 2 && named.length <= BANNER_FITS) return { title, line: named };
  // Otherwise side by side, each with the kinds that come from it: two gates on one side are one part of it.
  const bySide: { from: string; kinds: { enemy: string; count: number }[] }[] = [];
  for (const g of gates) {
    const { from } = gateFace(faces, g.gateId);
    let row = bySide.find((r) => r.from === from);
    if (!row) {
      row = { from, kinds: [] };
      bySide.push(row);
    }
    for (const e of g.enemies) {
      const kind = row.kinds.find((k) => k.enemy === e.enemy);
      if (kind) kind.count += e.count;
      else row.kinds.push({ enemy: e.enemy, count: e.count });
    }
  }
  const parts = bySide.map((r) => `${r.from} — ${listOf(r.kinds.map((e) => enemyName(e.enemy, e.count)))}`);
  const line = parts.length > 0 ? parts.join(', ') : UI.quietNight;
  return { title, line: line.charAt(0).toUpperCase() + line.slice(1) };
}
