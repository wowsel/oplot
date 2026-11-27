/**
 * The three squads of the archers' house, measured against each other: bowmen, crossbowmen and
 * infiltrators, levels 1 to 3, on the first land, against what each is meant for.
 *
 *   RUN=archers npm run balance
 *   CAND=name                      only this candidate of the infiltrators' numbers (the game's own is `now`)
 *
 * The scene: the west wall [W1] stands and does not fall; the enemies come by the west gate, walk the
 * lane and stop at the wall, as they do in the game. The squad holds a post in the yard, a cell and
 * a half behind the wall: everyone at the wall is within reach of all three weapons, and nobody at the
 * wall turns on the squad, so that the squads are compared by what they do to the enemy.
 * (a) twelve marauders, (b) six hounds, (c) three armoured and a ram, (d) the chief alone.
 * (Without a wall the enemies stop round a mine, and those on its far side are out of the shooters'
 * reach for good from any post the raiders do not notice: the time to kill all is then no number.)
 * And (a) once more without a wall, the mine [R1] for the enemies to stop at and the post two cells
 * from the road, where the marauders turn on the squad: the men lost when it is left alone.
 * A house costs the same whichever squad it keeps, so «per gold» and «per house» are one number.
 * The seconds are those of the fight, from the first blow that lands to the last enemy's fall; the
 * damage a second is over them. Each cell is the mean of three plays with the post half a cell to one side, in place, half a cell to the other.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { it } from 'vitest';
import { CONTENT } from '../src/content';
import {
  KING_ID, applyCommand, createGame, createWorld, drainEvents, slotPoint, step,
  type Content, type GameState, type Spawn, type UnitAttackDef, type World,
} from '../src/sim';

const pack = (enemy: string, count: number, atSec = 0): Spawn[] =>
  Array.from({ length: count }, (_, i) => ({ atTick: 1 + Math.round(atSec * 30) + Math.floor(i / 3) * 10, gateId: 'west', enemy, offset: [0, 0.6, -0.6][i % 3] }));

const SCENES: Record<string, { title: string; spawns: () => Spawn[]; open?: true }> = {
  a: { title: '12 marauders', spawns: () => pack('marauder', 12) },
  b: { title: '6 hounds', spawns: () => pack('hound', 6) },
  c: { title: '3 armoured + ram', spawns: () => [...pack('armored', 3), ...pack('ram', 1, 1)] },
  d: { title: 'the chief', spawns: () => pack('chief', 1) },
  near: { title: '12 marauders, no wall, post by the road', spawns: () => pack('marauder', 12), open: true },
};
const SQUADS = ['bowmen', 'crossbowmen', 'infiltrators'] as const;
const LIMIT_SEC = 240;

/** The infiltrators' numbers that are tried: the game's own, and candidates. */
const CANDIDATES: Record<string, Partial<UnitAttackDef> | null> = {
  now: null,
  ...(JSON.parse(process.env.CANDS ?? '{}') as Record<string, Partial<UnitAttackDef>>),
};

function contentWith(attack: Partial<UnitAttackDef> | null): Content {
  if (!attack) return CONTENT;
  const unit = CONTENT.units.infiltrator;
  return { ...CONTENT, units: { ...CONTENT.units, infiltrator: { ...unit, attack: { ...unit.attack, ...attack } } } };
}

interface Cell { sec: number; dps: number; lost: number; left: number }

function play(world: World, squad: string, level: number, sceneId: string, dx: number): Cell {
  const sc = SCENES[sceneId];
  const s: GameState = createGame(world, { seed: 7, loadout: { perks: ['army'], mutations: [] } });
  const tell = (cmd: Parameters<typeof applyCommand>[2]): void => { const r = applyCommand(s, world, cmd); if (!r.ok) throw new Error(`${cmd.type}: ${r.reason}`); };
  s.gold = 99999;
  const stop = sc.open ? 'R1' : 'W1';
  tell({ type: 'build', spotId: stop, variantId: sc.open ? 'goldmine' : 'wall' });
  tell({ type: 'build', spotId: 'BA2', variantId: squad });
  if (level >= 2) { tell({ type: 'upgrade', spotId: 'castle', variantId: 'court' }); tell({ type: 'upgrade', spotId: 'BA2' }); }
  if (level >= 3) { tell({ type: 'upgrade', spotId: 'castle' }); tell({ type: 'upgrade', spotId: 'BA2' }); }
  tell({ type: 'squadHold', squads: ['BA2'], ...(sc.open ? { x: 5.5 + dx, y: 11.5 } : { x: 11.5, y: 9.5 + dx * 0.6 }) });
  for (const u of s.units) {
    if (!u.soldier) continue;
    const place = slotPoint(world, s.squads[u.soldier.squad].post, u.soldier.slot);
    u.x = place.x; u.y = place.y;
  }
  tell({ type: 'startNight' });
  s.buildings[stop].hp = 1e9;
  const spawns = sc.spawns().sort((a, b) => a.atTick - b.atTick);
  // One more that never comes: the night does not end when the last enemy falls.
  s.spawns = [...spawns, { atTick: 10_000_000, gateId: 'west', enemy: 'marauder' }];
  const king = s.units.find((u) => u.id === KING_ID)!;
  king.x = 16; king.y = 13.5; king.cooldown = 10_000_000;
  const men = s.units.filter((u) => u.soldier?.squad === 'BA2').length;
  const total = spawns.reduce((a, sp) => a + world.content.units[sp.enemy].hp, 0);
  let killed = 0, t = 0, first = -1;
  drainEvents(s);
  for (; t < LIMIT_SEC * 30 && killed < spawns.length; t += 1) {
    step(s, world);
    for (const e of drainEvents(s)) {
      if (e.type === 'unitDied' && world.content.units[e.kind]?.side === 'enemy') killed += 1;
      // The fight begins with the first blow that lands on an enemy: the walk to the wall is nobody's merit.
      else if (first < 0 && e.type === 'unitHit' && s.units.some((u) => u.id === e.unitId && u.side === 'enemy')) first = t;
    }
    s.buildings[stop].hp = 1e9;
    if (!s.units.some((u) => u.soldier?.squad === 'BA2')) break;
  }
  const left = s.units.filter((u) => u.side === 'enemy' && u.hp > 0).reduce((a, u) => a + u.hp, 0) + s.spawns.slice(0, -1).reduce((a, sp) => a + world.content.units[sp.enemy].hp, 0);
  const fought = Math.max(1, t - Math.max(0, first)) / 30;
  return { sec: killed === spawns.length ? fought : Infinity, dps: (total - left) / fought, lost: men - s.units.filter((u) => u.soldier?.squad === 'BA2').length, left: spawns.length - killed };
}

it('measures the archers\' three squads', () => {
  const out: string[] = [];
  const only = process.env.CAND;
  for (const [name, attack] of Object.entries(CANDIDATES)) {
    if (only && name !== only) continue;
    const world = createWorld(contentWith(attack), 'greenford');
    const a = world.content.units.infiltrator.attack;
    out.push('', `### ${name}: stab ${a.damage} ${a.damageType}, every ${a.intervalSec} s, poison ${a.leap?.poison ? `${a.leap.poison.dps}/s ${a.leap.poison.damageType} for ${a.leap.poison.sec} s` : 'none'}`, '',
      '| scene | level | bowmen: s / dps / lost | crossbowmen: s / dps / lost | infiltrators: s / dps / lost | bowmen faster than infiltrators | infiltrators faster than crossbowmen |', '|---|---|---|---|---|---|---|');
    for (const sceneId of Object.keys(SCENES)) for (const level of [1, 2, 3]) {
      const cell = Object.fromEntries(SQUADS.map((squad) => {
        const plays = [-0.5, 0, 0.5].map((dx) => play(world, squad, level, sceneId, dx));
        const mean = (f: (c: Cell) => number): number => plays.reduce((x, c) => x + f(c), 0) / plays.length;
        return [squad, { sec: mean((c) => c.sec), dps: mean((c) => c.dps), lost: mean((c) => c.lost), left: mean((c) => c.left) }];
      })) as Record<(typeof SQUADS)[number], Cell>;
      const show = (c: Cell): string => `${Number.isFinite(c.sec) ? c.sec.toFixed(1) : `— (${c.left.toFixed(1)} left)`} / ${c.dps.toFixed(1)} / ${c.lost.toFixed(1)}`;
      // «Faster» by the damage a second: it is there also when not everybody was killed.
      const ratio = (x: Cell, y: Cell): string => (y.dps > 0 ? `${((x.dps / y.dps - 1) * 100).toFixed(0)}%` : '—');
      out.push(`| ${sceneId}: ${SCENES[sceneId].title} | ${level} | ${show(cell.bowmen)} | ${show(cell.crossbowmen)} | ${show(cell.infiltrators)} | ${ratio(cell.bowmen, cell.infiltrators)} | ${ratio(cell.infiltrators, cell.crossbowmen)} |`);
    }
  }
  mkdirSync('balance/.out/archers', { recursive: true });
  writeFileSync(`balance/.out/archers/${only ?? 'table'}.md`, out.join('\n') + '\n');
  console.log(out.join('\n'));
}, 3_600_000);
