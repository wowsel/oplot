import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { createGame, createWorld, shotOf, type GameState, type UnitState } from '../../src/sim';
import { landFacts, variantWords } from '../../src/ui/cards/info';
import { placeRole } from '../../src/ui/cards/place';
import { flightsTonight } from '../../src/ui/hud/roads';
import { STR, UI } from '../../src/ui/strings';
import { igniters, tarTowers, tarred } from '../../src/view/tar';
import { SoundCues, type Ear } from '../../src/app/sounds';

const march = createWorld(CONTENT, 'serpentine');
const walls = createWorld(CONTENT, 'greenford');

describe('a land of the march says what its towers are there', () => {
  it('the words of the tar tower and the catapult are the land\'s own, and the other lands keep theirs', () => {
    for (const id of ['tartower', 'catapult']) {
      expect(variantWords(march, id)).toBe(STR[`variant.${id}.march`]);
      expect(variantWords(walls, id)).toBe(STR[`variant.${id}.desc`]);
      expect(landFacts(walls, 'tower', id)).toBe('');
    }
    expect(landFacts(march, 'tower', 'arrowtower')).toBe('');
  });

  it('with the land\'s numbers: the tar\'s reach and its slowing by level, the stone and its fire', () => {
    const aura = CONTENT.buildings.tower.variants.find((v) => v.id === 'tartower')!.aura!;
    const tar = landFacts(march, 'tower', 'tartower');
    expect(tar).toContain(String(aura.march!.radius).replace('.', ','));
    for (const m of aura.march!.slowMul as readonly number[]) expect(tar).toContain(String(Math.round((1 - m) * 100)));
    expect(tar).not.toContain(`радиус ${aura.radius},`);
    const shot = shotOf(march, { kind: 'tower', variantId: 'catapult' })!;
    const stone = landFacts(march, 'tower', 'catapult');
    expect(stone).toContain(`камень ${shot.damage}`);
    const from = shot.ignite!.dps.findIndex((d) => d > 0) + 1;
    expect(from).toBeGreaterThan(1);
    expect(stone).toContain(`с ${from}-го уровня`);
    for (const d of shot.ignite!.dps.filter((x) => x > 0)) expect(stone).toContain(String(d));
  });
});

describe('what a tower spot is good for, by its place', () => {
  it('every tower spot of the march has a part, the three kinds of part are all there, and no spot of another land has one', () => {
    const roles = march.land.spots.filter((s) => s.kind === 'tower').map((s) => placeRole(march, s.id));
    expect(roles.every((r) => r !== null)).toBe(true);
    for (const r of ['tar', 'catapult', 'arrows']) expect(roles.filter((x) => x === r).length).toBeGreaterThanOrEqual(2);
    for (const r of roles) expect(UI.placeRole[r!].length).toBeGreaterThan(10);
    expect(walls.land.spots.every((s) => placeRole(walls, s.id) === null)).toBe(true);
    expect(march.land.spots.filter((s) => s.kind !== 'tower').every((s) => placeRole(march, s.id) === null)).toBe(true);
  });

  it('a spot inside a turn is tar\'s: more of the road is within tar\'s reach of it than of any spot that is not', () => {
    const reach = 3;
    const cells = (id: string): number => {
      const s = march.land.spots.find((x) => x.id === id)!;
      let n = 0;
      for (const lane of march.land.lanes) for (let i = 0; i + 1 < lane.points.length; i += 1) {
        const a = lane.points[i], b = lane.points[i + 1], steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 4);
        for (let k = 0; k < steps; k += 1) if (Math.hypot(a.x + ((b.x - a.x) * k) / steps - s.x - 0.5, a.y + ((b.y - a.y) * k) / steps - s.y - 0.5) <= reach) n += 1;
      }
      return n;
    };
    const spots = march.land.spots.filter((s) => s.kind === 'tower');
    const tar = spots.filter((s) => placeRole(march, s.id) === 'tar').map((s) => cells(s.id));
    const rest = spots.filter((s) => placeRole(march, s.id) !== 'tar').map((s) => cells(s.id));
    expect(Math.min(...tar)).toBeGreaterThan(Math.max(...rest));
  });
});

describe('those that fly by a way of their own', () => {
  const flies = (enemy: string): boolean => CONTENT.units[enemy]?.behaviour === 'flyer';
  const firstNight = march.land.nights.findIndex((n) => n.some((w) => w.units.some((u) => flies(u.enemy)))) + 1;
  const at = (day: number): GameState => { const s = createGame(march, { seed: 4 }); s.day = day; return s; };

  it('are told of on the day of their night, at their gates, and said to be the first only once', () => {
    expect(firstNight).toBeGreaterThan(1);
    expect(flightsTonight(at(firstNight - 1), march)).toEqual({ flights: [], first: false });
    const now = flightsTonight(at(firstNight), march);
    const gates = [...new Set(march.land.nights[firstNight - 1].filter((w) => w.units.some((u) => flies(u.enemy))).map((w) => w.gateId))];
    expect(now.first).toBe(true);
    expect(now.flights.map((f) => f.gateId).sort()).toEqual(gates.sort());
    const later = march.land.nights.findIndex((n, i) => i >= firstNight && n.some((w) => w.units.some((u) => flies(u.enemy)))) + 1;
    expect(later).toBeGreaterThan(firstNight);
    expect(flightsTonight(at(later), march).first).toBe(false);
    expect(flightsTonight(at(later), march).flights.length).toBeGreaterThan(0);
  });

  it('a land where they keep to the road has nothing to tell', () => {
    const s = createGame(walls, { seed: 4 });
    for (let day = 1; day <= walls.land.nights.length; day += 1) { s.day = day; expect(flightsTonight(s, walls).flights).toEqual([]); }
  });
});

describe('tar that covers, and the stone that lights it', () => {
  const ear: Ear = { toScreen: (x, y) => ({ x: x * 10, y: y * 10 }), width: 400, height: 300 };
  function night(level: 1 | 2): { state: GameState; tar: string; cat: string; foe: UnitState } {
    const state = createGame(march, { seed: 3 });
    state.phase = 'night';
    const [a, b] = march.land.spots.filter((s) => s.kind === 'tower');
    state.buildings[a.id] = { spotId: a.id, kind: 'tower', variantId: 'tartower', level: 1, hp: 100, ruined: false, destroyedTonight: false, growth: 0 } as GameState['buildings'][string];
    state.buildings[b.id] = { spotId: b.id, kind: 'tower', variantId: 'catapult', level, hp: 100, ruined: false, destroyedTonight: false, growth: 0 } as GameState['buildings'][string];
    const foe = { id: 700, kind: 'marauder', side: 'enemy', x: a.x + 1.5, y: a.y + 1.5, hp: 10, maxHp: 10, speed: 1, damage: 1, cooldown: 0, attacking: false, effects: [], enemy: null, soldier: null } as unknown as UnitState;
    state.units.push(foe);
    return { state, tar: a.id, cat: b.id, foe };
  }

  it('the tar tower of the march has no fire of its own; one covered in tar is its target and is dark', () => {
    const { state, tar, foe } = night(2);
    foe.effects.push({ kind: 'tarred', ticksLeft: 60, pct: 0 });
    const towers = tarTowers(state, march);
    const t = towers.find((x) => x.spotId === tar)!;
    expect(t.fire).toBe(false);
    expect(t.tarred.map((u) => u.id)).toEqual([700]);
    expect(t.burning).toEqual([]);
    const who = tarred(state, towers, igniters(state, march));
    expect([...who.tarred]).toEqual([700]);
    expect(who.ignited.size).toBe(0);
  });

  it('only a catapult whose stones are of fire at its level lights; its burning is told from any other', () => {
    const one = night(1), two = night(2);
    expect(igniters(one.state, march).size).toBe(0);
    expect([...igniters(two.state, march)]).toEqual([two.cat]);
    two.foe.effects.push({ kind: 'tarred', ticksLeft: 60, pct: 0 }, { kind: 'burn', ticksLeft: 60, dps: 10, damageType: 'piercing', source: { spotId: two.cat, via: 'effect' } } as UnitState['effects'][number]);
    const who = tarred(two.state, tarTowers(two.state, march), igniters(two.state, march));
    expect([...who.ignited]).toEqual([700]);
    expect(who.burning.has(700)).toBe(true);
  });

  it('the catching of fire is heard once for a pack, and not again at once', () => {
    const { state, cat, foe } = night(2);
    const table = new SoundCues();
    state.tick = 100;
    expect(table.tar(state, march, ear).cues.map((c) => c.key)).not.toContain('strike.catapult.ignite');
    foe.effects.push({ kind: 'tarred', ticksLeft: 60, pct: 0 }, { kind: 'burn', ticksLeft: 60, dps: 10, damageType: 'piercing', source: { spotId: cat, via: 'effect' } } as UnitState['effects'][number]);
    const other = { ...foe, id: 701, x: foe.x + 0.5, effects: [...foe.effects] } as UnitState;
    state.units.push(other);
    state.tick = 101;
    expect(table.tar(state, march, ear).cues.filter((c) => c.key === 'strike.catapult.ignite')).toHaveLength(1);
    state.tick = 102;
    expect(table.tar(state, march, ear).cues.filter((c) => c.key === 'strike.catapult.ignite')).toHaveLength(0);
  });

  it('a stone of fire leaves in its own voice; a plain stone in the plain one', () => {
    for (const level of [1, 2] as const) {
      const { state, cat } = night(level);
      const keys = new SoundCues().cues([{ type: 'buildingShot', spotId: cat, projectileId: 1, targetId: 700 } as never], state, march, ear).map((c) => c.key);
      expect(keys).toEqual([level === 2 ? 'strike.catapult.fire' : 'stone.launch']);
    }
  });
});
