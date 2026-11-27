/**
 * The mop-up. Found in a battle with the king down (plan 26, «Хрупкий король», seed 1, the second night
 * on the first land): one marauder chewed through a wall, a barracks and the castle for 561 seconds
 * while every squad held its post, out of sight of it. The same without any mutation: the king away,
 * the squads at home, the night's last enemy at a wall on the far side of the land.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import {
  CASTLE_SPOT, MOPUP_AFTER_SEC, MOPUP_ENEMIES, applyCommand, createGame, createWorld, dist, drainEvents, footprintOf, centreOf, isOpen, sortiePost, spawnEnemy, step,
  type Command, type Content, type GameEvent, type GameState, type UnitState, type World,
} from '../../src/sim';

/** The game without the king: he is down, or on the other side of the land. */
const NO_KING: Content = { ...CONTENT, king: null };
const WORLD = createWorld(NO_KING, 'greenford');
/** The north lane's wall, and the barracks of the yard. */
const WALL = WORLD.lanes.get('north')!.def.wallSpotId!;
const HOUSES = WORLD.land.spots.filter((s) => s.kind === 'infantry' || s.kind === 'archers').map((s) => s.id);

function order(state: GameState, cmd: Command, world: World = WORLD): void {
  expect(applyCommand(state, world, cmd)).toEqual({ ok: true });
}

/** A night with the wall of the north pass and these squads, to which nobody comes by the schedule. */
function night(squads: Record<string, string>, world: World = WORLD): GameState {
  const s = createGame(world, { seed: 5 });
  s.gold = 999;
  if (world.spots.has(WALL)) order(s, { type: 'build', spotId: WALL, variantId: 'wall' }, world);
  for (const [spotId, variantId] of Object.entries(squads)) order(s, { type: 'build', spotId, variantId }, world);
  order(s, { type: 'startNight' }, world);
  s.spawns = [];
  s.events = [];
  return s;
}

function run(state: GameState, seconds: number, world: World = WORLD): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds * 30) && state.phase === 'night'; i += 1) {
    step(state, world);
    events.push(...drainEvents(state));
  }
  return events;
}

const alive = (s: GameState): UnitState[] => s.units.filter((u) => u.side === 'enemy' && u.hp > 0);
const out = (s: GameState): string[] => Object.entries(s.squads).filter(([, q]) => q.sortie !== undefined).map(([id]) => id);

describe('the place of the fault', () => {
  it('is out of the blades\' sight: the wall of the north pass is further from their posts than a soldier goes from his', () => {
    const s = night({ BI1: 'spearmen', BI2: 'shieldbearers', BA1: 'bowmen', BA2: 'crossbowmen' });
    const wall = centreOf(footprintOf(WORLD, WALL)!);
    // The bowmen of the north-east house do reach it from their post; the other three squads do not stir.
    for (const id of HOUSES.filter((h) => h !== 'BA1')) expect(dist(s.squads[id].post, wall), id).toBeGreaterThan(CONTENT.combat.soldierLeash);
  });
});

describe('the mop-up', () => {
  it('sends the nearest free squad after the night\'s last enemy once it has been at a building for six seconds, and brings it home', () => {
    const s = night({ BI1: 'spearmen', BI2: 'shieldbearers' });
    const home = { BI1: { ...s.squads.BI1.post }, BI2: { ...s.squads.BI2.post } };
    const e = spawnEnemy(s, WORLD, 'marauder', 'north');
    // It walks down to the wall and sets about it; nobody stirs.
    let events: GameEvent[] = [];
    for (let i = 0; i < 20 * 30 && !events.some((x) => x.type === 'unitAttacked' && x.spotId === WALL); i += 1) events = run(s, 1 / 30);
    expect(events.some((x) => x.type === 'unitAttacked' && x.spotId === WALL)).toBe(true);
    expect(out(s)).toEqual([]);
    // Six seconds of blows later one squad is out, and only one.
    for (let i = 0; i < 30 * 30 && out(s).length === 0 && s.phase === 'night'; i += 1) { step(s, WORLD); drainEvents(s); }
    expect(out(s)).toHaveLength(1);
    const sent = out(s)[0] as 'BI1' | 'BI2';
    expect(s.squads[sent].sortie).toEqual({ unit: e.id, home: home[sent] });
    expect(dist(s.squads[sent].post, e)).toBeLessThan(1.5);
    // The nearer of the two.
    const other = sent === 'BI1' ? 'BI2' : 'BI1';
    expect(dist(home[sent], e)).toBeLessThanOrEqual(dist(home[other], e));
    expect(s.squads[other].post).toEqual(home[other]);
    // It gets there and kills it; the night is over well before the wall is, and the squad's post is its own again.
    events = run(s, 60);
    expect(s.phase).toBe('day');
    expect(events.some((x) => x.type === 'unitDied' && x.unitId === e.id)).toBe(true);
    expect(s.buildings[WALL].hp).toBeGreaterThan(0);
    expect(s.buildings[CASTLE_SPOT].hp).toBe(CONTENT.buildings.castle.hp[0]);
    expect(s.squads[sent]).toEqual({ post: home[sent], mode: 'hold' });
    expect(out(s)).toEqual([]);
  });

  it('waits its six seconds: an enemy that has only just come to the building is nobody\'s yet', () => {
    const s = night({ BI1: 'spearmen' });
    spawnEnemy(s, WORLD, 'marauder', 'north');
    const events: GameEvent[] = [];
    let blows = 0;
    while (out(s).length === 0 && s.phase === 'night' && events.length < 100_000) {
      step(s, WORLD);
      const now = drainEvents(s);
      blows += now.filter((x) => x.type === 'unitAttacked').length;
      events.push(...now);
    }
    // A marauder strikes once a second.
    expect(blows).toBeGreaterThanOrEqual(MOPUP_AFTER_SEC);
    expect(blows).toBeLessThanOrEqual(MOPUP_AFTER_SEC + 2);
  });

  it('is not for a night that still has enemies to come, nor for a field with more than four of them', () => {
    const more = night({ BI1: 'spearmen' });
    more.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
    spawnEnemy(more, WORLD, 'marauder', 'north');
    run(more, 60);
    expect(out(more)).toEqual([]);
    expect(more.squads.BI1.sortie).toBeUndefined();

    const many = night({ BI1: 'spearmen' });
    for (let i = 0; i <= MOPUP_ENEMIES; i += 1) spawnEnemy(many, WORLD, 'marauder', 'north', [0, 0.6, -0.6][i % 3]);
    expect(alive(many)).toHaveLength(MOPUP_ENEMIES + 1);
    run(many, 30);
    expect(alive(many)).toHaveLength(MOPUP_ENEMIES + 1);
    expect(out(many)).toEqual([]);
  });

  it('gives way to the player: a squad called off goes where it is told and is not sent again that night', () => {
    const s = night({ BI1: 'spearmen' });
    const home = { ...s.squads.BI1.post };
    spawnEnemy(s, WORLD, 'marauder', 'north');
    for (let i = 0; i < 60 * 30 && out(s).length === 0; i += 1) { step(s, WORLD); drainEvents(s); }
    expect(out(s)).toEqual(['BI1']);
    order(s, { type: 'squadHome', squads: ['BI1'] });
    expect(s.squads.BI1).toEqual({ post: home, mode: 'hold', stay: true });
    run(s, 30);
    expect(s.phase).toBe('night');
    expect(s.squads.BI1).toEqual({ post: home, mode: 'hold', stay: true });
    // A refused order calls nobody off.
    const t = night({ BI1: 'spearmen' });
    spawnEnemy(t, WORLD, 'marauder', 'north');
    for (let i = 0; i < 60 * 30 && out(t).length === 0; i += 1) { step(t, WORLD); drainEvents(t); }
    expect(applyCommand(t, WORLD, { type: 'squadHold', squads: ['BI1'], x: -50, y: -50 }).ok).toBe(false);
    expect(out(t)).toEqual(['BI1']);
  });

  it('sends the next squad when the one that went has fallen to the last man', () => {
    const s = night({ BI1: 'spearmen', BI2: 'shieldbearers' });
    const home = { BI1: { ...s.squads.BI1.post }, BI2: { ...s.squads.BI2.post } };
    const e = spawnEnemy(s, WORLD, 'marauder', 'north');
    e.maxHp = 1e6; e.hp = 1e6;
    for (let i = 0; i < 60 * 30 && out(s).length === 0; i += 1) { step(s, WORLD); drainEvents(s); }
    const first = out(s)[0] as 'BI1' | 'BI2', other = first === 'BI1' ? 'BI2' : 'BI1';
    // The squad falls on its way.
    for (const u of s.units) if (u.soldier?.squad === first) u.hp = 0;
    run(s, 1);
    // A squad of nobody is after nobody: its post is its own again...
    expect(s.squads[first]).toEqual({ post: home[first], mode: 'hold' });
    // ...and the enemy, still at the wall, is the other squad's after its six seconds.
    run(s, MOPUP_AFTER_SEC + 2);
    expect(out(s)).toEqual([other]);
    expect(s.squads[other].sortie!.unit).toBe(e.id);
  });

  it('holds those who shoot at a shot\'s length from the enemy, on the side they came from, not under its blows', () => {
    const s = night({ BA2: 'crossbowmen' });
    const home = { ...s.squads.BA2.post };
    const e = spawnEnemy(s, WORLD, 'marauder', 'north');
    e.maxHp = 1e6; e.hp = 1e6;
    for (let i = 0; i < 60 * 30 && out(s).length === 0; i += 1) { step(s, WORLD); drainEvents(s); }
    expect(out(s)).toEqual(['BA2']);
    const range = CONTENT.units.crossbowman.attack.range;
    const post = s.squads.BA2.post;
    expect(dist(post, e)).toBeGreaterThan(range - 1.5);
    expect(dist(post, e)).toBeLessThanOrEqual(range - 0.5);
    expect(dist(post, home)).toBeLessThan(dist(e, home));
    // They walk there and shoot; nobody of them is within the marauder's reach.
    const events = run(s, 20);
    expect(events.some((x) => x.type === 'unitShot' && x.targetId === e.id)).toBe(true);
    for (const u of s.units) if (u.soldier?.squad === 'BA2') expect(dist(u, e)).toBeGreaterThan(2);
  });

  it('finds those who shoot a place to stand when the straight one is built over', () => {
    // Found in the owner's game under the order played by the probe (seed 1, night 10): the chief stood
    // at (7.3, 10.0) chewing the west mine, the mages of the north pass were sent from (13.1, 6.7), and
    // the point a shot's length from him on their side lay in the west wall's place — so their post
    // stayed where it was, they never came, and, a squad being out for him, no other was sent.
    const enemy = { x: 7.3, y: 10.0 }, home = { x: 13.1, y: 6.7 }, back = CONTENT.units.mage.attack.range - 1;
    const k = back / dist(home, enemy);
    expect(isOpen(WORLD, enemy.x + (home.x - enemy.x) * k, enemy.y + (home.y - enemy.y) * k)).toBe(false);
    const post = sortiePost(WORLD, enemy, home, back, home);
    expect(post).not.toEqual(home);
    expect(isOpen(WORLD, post.x, post.y)).toBe(true);
    expect(dist(post, enemy)).toBeLessThanOrEqual(back + 1e-9);
    expect(dist(post, enemy)).toBeGreaterThan(1.5);
    // On the side they come from, not round the back of him.
    expect(dist(post, home)).toBeLessThan(dist(enemy, home));
    // Where the straight point is free it is the one taken, as before; the blades stand on the enemy.
    const free = { x: 15.5, y: 4.3 }, from = { x: 11.5, y: 11.5 }, q = sortiePost(WORLD, free, from, 3.5, from);
    expect(dist(q, free)).toBeCloseTo(3.5, 9);
    expect(dist(q, from)).toBeCloseTo(dist(free, from) - 3.5, 9);
    expect(sortiePost(WORLD, free, from, 0, from)).toEqual(free);
  });

  it('forgets by the morning that a squad was called off', () => {
    const s = night({ BI1: 'spearmen', BI2: 'shieldbearers' });
    const e = spawnEnemy(s, WORLD, 'marauder', 'north');
    for (let i = 0; i < 60 * 30 && out(s).length === 0; i += 1) { step(s, WORLD); drainEvents(s); }
    const sent = out(s)[0];
    order(s, { type: 'squadHome', squads: [sent] });
    e.hp = 0.01;
    // The other squad goes in its turn and ends the night.
    run(s, 120);
    expect(s.phase).toBe('day');
    for (const q of Object.values(s.squads)) expect(q).toEqual({ post: q.post, mode: 'hold' });
  });

  it('leaves alone a squad that follows the king, and the squads of a land of the march', () => {
    const world = createWorld(CONTENT, 'greenford');
    const s = night({ BI1: 'spearmen' }, world);
    order(s, { type: 'squadFollow', squads: ['BI1'] }, world);
    // The king goes to the south-west corner and stays there.
    const king = s.units.find((u) => u.kind === 'king')!;
    king.x = 2.5; king.y = 14.5;
    spawnEnemy(s, world, 'marauder', 'north');
    run(s, 45, world);
    expect(s.phase).toBe('night');
    expect(s.squads.BI1.mode).toBe('follow');
    expect(s.squads.BI1.sortie).toBeUndefined();

    const march = createWorld({ ...NO_KING, lands: { ...NO_KING.lands, greenford: { ...NO_KING.lands.greenford, march: true } } }, 'greenford');
    const m = night({ BI1: 'spearmen' }, march);
    spawnEnemy(m, march, 'marauder', 'north');
    run(m, 60, march);
    expect(m.squads.BI1.sortie).toBeUndefined();
  });

  it('does not stir while the king is at the enemy himself', () => {
    const world = createWorld(CONTENT, 'greenford');
    const s = night({ BI1: 'spearmen' }, world);
    const e = spawnEnemy(s, world, 'marauder', 'north');
    e.maxHp = 1e6; e.hp = 1e6;
    const king = s.units.find((u) => u.kind === 'king')!;
    for (let i = 0; i < 40 * 30; i += 1) {
      // He stands two cells from it wherever it goes, and does it no harm that matters.
      king.x = e.x + 2; king.y = e.y;
      step(s, world);
      drainEvents(s);
    }
    expect(s.squads.BI1.sortie).toBeUndefined();
  });
});
