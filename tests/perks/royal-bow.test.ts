/** Plan 14, part C: «Королевский лук». */
import { describe, expect, it } from 'vitest';
import { CONTENT as GAME } from '../../src/content';
import { PERKS } from '../../src/content/perks';
import { CONTENT } from '../fixture';
import {
  CASTLE_SPOT, KING_ID, applyCommand, createGame, createWorld, damageUnit, digestOf, drainEvents, endNight, fromSave, kingAbility, kingOf, kingWeapon,
  restoreKing, spawnEnemy, step, toSave,
  type Content, type DamageSource, type GameEvent, type GameState, type ModDef, type UnitState,
} from '../../src/sim';
import { PERK_CONTENT, WORLD, battle, foe, night, quiet, tell } from './fixtures';

type Hit = Extract<GameEvent, { type: 'unitHit' }>;
const hits = (events: GameEvent[], via?: 'attack' | 'ability'): Hit[] => events.filter((e): e is Hit => e.type === 'unitHit' && (via === undefined || e.source.via === via));
/** An enemy that stands where it is put: it neither walks nor is pushed about by the test's geometry. */
function post(s: GameState, kind: string, x: number, y: number, hp = 100000): UnitState {
  const u = foe(s, kind, x, y, hp);
  u.speed = 0;
  return u;
}
/** The king at a place of the test's own, far from his own walls. */
function kingAt(s: GameState, x = 13, y = 13): UnitState {
  const u = kingOf(s)!;
  u.x = x; u.y = y;
  return u;
}
const at = (king: UnitState, distance: number, degrees: number): [number, number] =>
  [king.x + distance * Math.cos((degrees * Math.PI) / 180), king.y + distance * Math.sin((degrees * Math.PI) / 180)];

describe('«Королевский лук»: the bow', () => {
  it('shoots at an enemy whose edge is within five cells of the king\'s middle, and not at one a tenth further', () => {
    for (const [gap, shoots] of [[4.99, true], [5.1, false]] as const) {
      const s = night(['royalBow']);
      const king = kingAt(s);
      const target = post(s, 'marauder', king.x + gap + CONTENT.units.marauder.radius, king.y);
      drainEvents(s);
      step(s, WORLD);
      const shot = drainEvents(s).filter((e) => e.type === 'unitShot');
      expect(shot.length, `edge at ${gap}`).toBe(shoots ? 1 : 0);
      if (shoots) {
        expect(shot[0]).toMatchObject({ unitId: KING_ID, targetId: target.id });
        expect(s.projectiles).toHaveLength(1);
        expect(s.projectiles[0]).toMatchObject({ source: { unitId: KING_ID, via: 'attack' }, damage: 12, damageType: 'piercing' });
      }
    }
  });

  it('shows the king shooting only on the step he looses an arrow; with the air full he looses none, says nothing and stays ready', () => {
    const s = night(['royalBow']);
    const king = kingAt(s);
    post(s, 'marauder', king.x + 3, king.y);
    step(s, WORLD);
    expect(king.attacking).toBe(true);
    expect(king.cooldown).toBe(24);
    step(s, WORLD);
    expect(king.attacking).toBe(false);
    // The air is full.
    king.cooldown = 0;
    const full = Array.from({ length: CONTENT.combat.maxProjectiles }, (_, i) => ({ ...s.projectiles[0], id: 1000 + i, x: 1, y: 1, toX: 30, toY: 30, targetId: 99999, speed: 0.0001 }));
    s.projectiles = full;
    drainEvents(s);
    step(s, WORLD);
    expect(drainEvents(s).some((e) => e.type === 'unitShot' && e.unitId === KING_ID)).toBe(false);
    expect(king).toMatchObject({ attacking: false, cooldown: 0 });
    // The next step with room in the air: he shoots.
    s.projectiles = [];
    step(s, WORLD);
    expect(drainEvents(s).some((e) => e.type === 'unitShot' && e.unitId === KING_ID)).toBe(true);
    expect(king.attacking).toBe(true);
  });

  it('shoots over his own standing wall', () => {
    const s = night(['royalBow'], [['W1', 'wall']]);
    const king = kingAt(s, 9.5, 7.5);
    post(s, 'marauder', 5.5, 7.5);
    drainEvents(s);
    step(s, WORLD);
    expect(drainEvents(s).some((e) => e.type === 'unitShot' && e.unitId === KING_ID)).toBe(true);
    expect(king.attacking).toBe(true);
  });

  it('pierces: twelve and three tenths more to heavy armour, twelve to light', () => {
    const landed = (kind: string): number => {
      const s = night(['royalBow']);
      const king = kingAt(s);
      post(s, kind, king.x + 3, king.y);
      drainEvents(s);
      for (let i = 0; i < 30; i += 1) {
        step(s, WORLD);
        const hit = hits(drainEvents(s), 'attack').find((h) => h.source.unitId === KING_ID);
        if (hit) return hit.amount;
      }
      throw new Error('the arrow never landed');
    };
    expect(landed('armored')).toBeCloseTo(12 * 1.3, 10);
    expect(landed('marauder')).toBe(12);
  });

  it('costs the king a quarter of his health, on the field, after a night and after his return', () => {
    const full = CONTENT.units.king.hp * 0.75;
    const s = battle(['royalBow']);
    expect(kingOf(s)).toMatchObject({ hp: full, maxHp: full });
    quiet(s);
    expect(kingOf(s)).toMatchObject({ hp: full, maxHp: full });
    damageUnit(s, WORLD, KING_ID, 30, 'normal', { via: 'effect' });
    endNight(s, WORLD);
    expect(kingOf(s)).toMatchObject({ hp: full, maxHp: full });
    kingOf(s)!.hp = 1;
    restoreKing(s, WORLD);
    expect(kingOf(s)).toMatchObject({ hp: full, maxHp: full });
    // In the game's own numbers: seventy-five.
    const world = createWorld(GAME, 'greenford');
    expect(kingOf(createGame(world, { seed: 1, loadout: { perks: ['royalBow'], mutations: [] } }))!.maxHp).toBe(75);
  });

  it('is there after a save by day and a load: the loadout, the bow, the volley and the health', () => {
    const s = battle(['royalBow']);
    const loaded = fromSave(JSON.parse(JSON.stringify(toSave(s, WORLD))), PERK_CONTENT)!;
    expect(loaded.loadout).toEqual({ perks: ['royalBow'], mutations: [] });
    expect(kingWeapon(loaded, WORLD, CONTENT.king!)).toMatchObject({ range: 5, damageType: 'piercing', projectileSpeed: 14 });
    expect(kingAbility(loaded, WORLD, CONTENT.king!).kind).toBe('volley');
    expect(kingOf(loaded)!.maxHp).toBe(CONTENT.units.king.hp * 0.75);
  });

  it('does not shoot while he is told to walk, so nothing holds his feet; the volley is his on the walk; standing again, he shoots', () => {
    const s = night(['royalBow']);
    const king = kingAt(s);
    post(s, 'marauder', king.x + 3, king.y);
    tell(s, { type: 'move', x: 0, y: 1 });
    drainEvents(s);
    for (let i = 0; i < 15; i += 1) step(s, WORLD);
    expect(drainEvents(s).filter((e) => e.type === 'unitShot')).toEqual([]);
    expect(king.attacking).toBe(false);
    expect(king.effects.filter((e) => e.kind === 'slow')).toEqual([]);
    // He walked as far as he walks with nobody to shoot at.
    const alone = night(['royalBow']);
    const free = kingAt(alone);
    tell(alone, { type: 'move', x: 0, y: 1 });
    for (let i = 0; i < 15; i += 1) step(alone, WORLD);
    expect(king.y - 13).toBeGreaterThan(0.5);
    expect(king.y).toBeCloseTo(free.y, 9);
    // The volley is loosed on the walk.
    tell(s, { type: 'ability' });
    step(s, WORLD);
    expect(drainEvents(s).filter((e) => e.type === 'abilityUsed')).toHaveLength(1);
    // He stops: the bow speaks on the very next step, and the shot holds his feet as it did.
    tell(s, { type: 'move', x: 0, y: 0 });
    step(s, WORLD);
    expect(drainEvents(s).filter((e) => e.type === 'unitShot')).toHaveLength(1);
    const recoil = kingWeapon(s, WORLD, CONTENT.king!).recoil;
    expect(king.effects.filter((e) => e.kind === 'slow')).toHaveLength(recoil ? 1 : 0);
  });
});

describe('«Королевский лук»: the volley', () => {
  /** A night with the king far from walls, facing east, an enemy two cells east of him to aim by. */
  const scene = (perks = ['royalBow'], world = WORLD) => {
    const s = world === WORLD ? night(perks) : (() => {
      const g = createGame(world, { seed: 5, loadout: { perks, mutations: [] } });
      expect(applyCommand(g, world, { type: 'startNight' })).toEqual({ ok: true });
      g.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
      return g;
    })();
    const king = kingAt(s);
    // He does not shoot his bow in these scenes: only the volley is looked at.
    king.cooldown = 10000;
    return { s, king };
  };
  const loose = (s: GameState, world = WORLD): GameEvent[] => {
    expect(applyCommand(s, world, { type: 'ability' })).toEqual({ ok: true });
    drainEvents(s);
    step(s, world);
    return drainEvents(s);
  };

  it('takes an enemy at the edge of its cone and leaves one just outside it', () => {
    const { s, king } = scene();
    const aim = post(s, 'marauder', ...at(king, 2, 0));
    const inside = post(s, 'marauder', ...at(king, 3, 29));
    const outside = post(s, 'marauder', ...at(king, 3, -31));
    const events = loose(s);
    expect(hits(events, 'ability').map((h) => h.unitId).sort()).toEqual([aim.id, inside.id].sort());
    expect(outside.hp).toBe(outside.maxHp);
    expect(events.filter((e) => e.type === 'abilityUsed')).toEqual([{ type: 'abilityUsed', unitId: KING_ID, ability: 'volley', dirX: 1, dirY: 0 }]);
  });

  it('takes the six nearest of eight in the cone, and nobody further than six cells', () => {
    const { s, king } = scene();
    const eight = Array.from({ length: 8 }, (_, i) => post(s, 'marauder', ...at(king, 1.5 + i * 0.5, (i % 3) * 8 - 8)));
    const far = post(s, 'marauder', king.x + 6.1 + CONTENT.units.marauder.radius, king.y);
    const struck = hits(loose(s), 'ability').map((h) => h.unitId);
    expect(struck).toEqual(eight.slice(0, 6).map((u) => u.id));
    expect(far.hp).toBe(far.maxHp);
  });

  it('deals 14, 20 and 26 by the castle\'s level', () => {
    for (const [level, damage] of [[1, 14], [2, 20], [3, 26]] as const) {
      const s = battle(['royalBow']);
      if (level >= 2) tell(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
      if (level >= 3) tell(s, { type: 'upgrade', spotId: CASTLE_SPOT });
      quiet(s);
      const king = kingAt(s);
      king.cooldown = 10000;
      post(s, 'marauder', king.x + 2, king.y);
      expect(hits(loose(s), 'ability').map((h) => h.amount)).toEqual([damage]);
    }
  });

  it('is aimed by the enemies as they stand on the step it is loosed, not as they stood at the command', () => {
    const { s, king } = scene();
    const mover = post(s, 'marauder', ...at(king, 2, 0));
    expect(applyCommand(s, WORLD, { type: 'ability' })).toEqual({ ok: true });
    // No event with the command, and no damage: the volley is only made ready.
    expect(drainEvents(s).some((e) => e.type === 'abilityUsed' || e.type === 'unitHit')).toBe(false);
    expect(s.king.volley).toEqual({ damage: 14 });
    [mover.x, mover.y] = at(king, 2, 90);
    step(s, WORLD);
    const events = drainEvents(s);
    const used = events.find((e) => e.type === 'abilityUsed') as Extract<GameEvent, { type: 'abilityUsed' }>;
    expect(used.dirX).toBeCloseTo(0, 10);
    expect(used.dirY).toBeCloseTo(1, 10);
    expect(hits(events, 'ability').map((h) => h.unitId)).toEqual([mover.id]);
    expect(s.king.volley).toBeUndefined();
  });

  it('does not make the king untouchable and does not move him', () => {
    const { s, king } = scene();
    const striker = post(s, 'marauder', king.x + 0.9, king.y);
    striker.attacking = true;
    striker.enemy!.targetUnit = KING_ID;
    const [x, y] = [king.x, king.y];
    const events = loose(s);
    expect(hits(events).some((h) => h.unitId === KING_ID && h.source.unitId === striker.id)).toBe(true);
    expect(king.hp).toBeLessThan(king.maxHp);
    expect([king.x, king.y]).toEqual([x, y]);
    expect(king.effects).toEqual([]);
  });

  it('spends its wait with nobody to hit, the way the king faces; a second command before it is ready is refused', () => {
    const { s } = scene();
    s.king.faceX = 0; s.king.faceY = -1;
    tell(s, { type: 'ability' });
    expect(applyCommand(s, WORLD, { type: 'ability' })).toEqual({ ok: false, reason: 'not-ready' });
    expect(s.king.abilityCooldown).toBe(300);
    drainEvents(s);
    step(s, WORLD);
    expect(drainEvents(s).filter((e) => e.type === 'abilityUsed')).toEqual([{ type: 'abilityUsed', unitId: KING_ID, ability: 'volley', dirX: 0, dirY: -1 }]);
    expect(s.king.abilityCooldown).toBe(299);
    expect(applyCommand(s, WORLD, { type: 'ability' })).toEqual({ ok: false, reason: 'not-ready' });
  });

  it('waits by what the modifiers make of its wait, and one step at the least', () => {
    const haste: ModDef = { id: 'haste', kind: 'perk', stats: [{ stat: 'king.abilityCooldownSec', op: 'mul', value: 0.5 }] };
    const instant: ModDef = { id: 'instant', kind: 'perk', stats: [{ stat: 'king.abilityCooldownSec', op: 'mul', value: 0 }] };
    const content: Content = { ...CONTENT, mods: { ...PERKS, haste, instant } };
    const world = createWorld(content, 'greenford');
    const a = scene(['royalBow', 'haste'], world).s;
    expect(applyCommand(a, world, { type: 'ability' })).toEqual({ ok: true });
    expect(a.king.abilityCooldown).toBe(150);
    const b = scene(['royalBow', 'instant'], world).s;
    expect(applyCommand(b, world, { type: 'ability' })).toEqual({ ok: true });
    expect(b.king.abilityCooldown).toBe(1);
    expect(applyCommand(b, world, { type: 'ability' })).toEqual({ ok: false, reason: 'not-ready' });
    step(b, world);
    expect(applyCommand(b, world, { type: 'ability' })).toEqual({ ok: true });
  });

  it('is taken from him unloosed by his fall, by his return and by the end of the night', () => {
    const fallen = scene().s;
    tell(fallen, { type: 'ability' });
    fallen.units = fallen.units.filter((u) => u.id !== KING_ID);
    step(fallen, WORLD);
    expect(fallen.king.onField).toBe(false);
    expect(fallen.king.volley).toBeUndefined();

    const back = scene().s;
    tell(back, { type: 'ability' });
    restoreKing(back, WORLD);
    expect(back.king.volley).toBeUndefined();

    const over = scene().s;
    tell(over, { type: 'ability' });
    endNight(over, WORLD);
    expect(over.king.volley).toBeUndefined();
    expect('volley' in over.king).toBe(false);
  });

  it('has its dead told to the modifiers as felled by the ability', () => {
    const felled: DamageSource[] = [];
    const scribe: ModDef = { id: 'scribe', kind: 'perk', onUnitDied: (_ctx, _unit, source) => { felled.push(source); } };
    const world = createWorld({ ...CONTENT, mods: { ...PERKS, scribe } }, 'greenford');
    const { s, king } = scene(['royalBow', 'scribe'], world);
    const weak = spawnEnemy(s, world, 'marauder', 'west');
    Object.assign(weak, { x: king.x + 2, y: king.y, hp: 5, maxHp: 5, speed: 0 });
    loose(s, world);
    expect(felled).toEqual([{ unitId: KING_ID, via: 'ability' }]);
  });
});

describe('«Королевский лук»: the rest', () => {
  it('leaves the rush as it was for a king without it', () => {
    const s = night([]);
    expect(kingAbility(s, WORLD, CONTENT.king!)).toEqual(CONTENT.king!.ability);
    expect(kingWeapon(s, WORLD, CONTENT.king!)).toEqual(CONTENT.units.king.attack);
    tell(s, { type: 'ability' });
    expect(s.king.dash).not.toBeNull();
    expect(s.king.volley).toBeUndefined();
    expect(drainEvents(s).some((e) => e.type === 'abilityUsed' && e.ability === 'dash')).toBe(true);
  });

  it('plays one seed as one night, step for step', () => {
    const play = (): string[] => {
      const s = battle(['royalBow'], [['BI1', 'spearmen']], 31);
      tell(s, { type: 'startNight' });
      const out: string[] = [];
      for (let i = 0; i < 3000 && s.phase === 'night'; i += 1) {
        if (i % 40 === 5 && kingOf(s) && s.king.abilityCooldown === 0) applyCommand(s, WORLD, { type: 'ability' });
        step(s, WORLD);
        out.push(digestOf(s) + JSON.stringify(s.events.splice(0)));
      }
      return out;
    };
    const a = play();
    expect(a.length).toBeGreaterThan(200);
    expect(play()).toEqual(a);
  });
});
