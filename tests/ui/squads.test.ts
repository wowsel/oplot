import { gateFaces } from '../../src/ui/hud/gates';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { applyCommand, createGame, createWorld, type GameState } from '../../src/sim';
import { pick, scoutByGate, squadBadges } from '../../src/ui/hud/squads';
import { UI } from '../../src/ui/strings';

const world = createWorld(CONTENT, 'greenford');
const fresh = (): GameState => {
  const s = createGame(world, { seed: 9 });
  s.gold = 500;
  return s;
};
const build = (s: GameState, spotId: string, variantId: string): void => {
  expect(applyCommand(s, world, { type: 'build', spotId, variantId })).toEqual({ ok: true });
};

describe('the badges of the squads', () => {
  it('are none before a barracks is built, and towers and mills bring none', () => {
    const s = fresh();
    expect(squadBadges(s, world)).toEqual([]);
    build(s, 'T1', 'arrowtower');
    build(s, 'M1', 'windmill');
    expect(squadBadges(s, world)).toEqual([]);
  });

  it('are one per barracks, in the order of the land\'s spots whatever the order of building', () => {
    const s = fresh();
    build(s, 'BA1', 'crossbowmen');
    build(s, 'BI1', 'spearmen');
    build(s, 'BA2', 'bowmen');
    const order = world.land.spots.map((x) => x.id).filter((id) => ['BA1', 'BI1', 'BA2'].includes(id));
    const badges = squadBadges(s, world);
    expect(badges.map((b) => b.spotId)).toEqual(order);
    const bi1 = badges.find((b) => b.spotId === 'BI1')!;
    expect(bi1.report).toMatchObject({ unit: 'spearman', mode: 'hold', fighting: false });
    expect(bi1.report.alive).toBe(bi1.report.size);
    expect(bi1.report.size).toBe(CONTENT.buildings.infantry.variants.find((v) => v.id === 'spearmen')!.squad!.size);
  });

  it('show what the squad was told', () => {
    const s = fresh();
    build(s, 'BI1', 'spearmen');
    applyCommand(s, world, { type: 'squadFollow', squads: ['BI1'] });
    expect(squadBadges(s, world)[0].report.mode).toBe('follow');
    applyCommand(s, world, { type: 'squadHome', squads: ['BI1'] });
    expect(squadBadges(s, world)[0].report.mode).toBe('hold');
  });
});

describe('choosing squads', () => {
  const all = ['BA2', 'BI1', 'BA1'];

  it('chooses one squad at a time, and lets it go on the second tap', () => {
    expect(pick([], 'BI1', all)).toEqual(['BI1']);
    expect(pick(['BI1'], 'BA1', all)).toEqual(['BA1']);
    expect(pick(['BA1'], 'BA1', all)).toEqual([]);
  });

  it('chooses all with «Все», and lets all go on the second tap', () => {
    expect(pick([], 'all', all)).toEqual(all);
    expect(pick(['BI1'], 'all', all)).toEqual(all);
    expect(pick(all, 'all', all)).toEqual([]);
  });

  it('narrows all down to one', () => {
    expect(pick(all, 'BI1', all)).toEqual(['BI1']);
  });

  it('does not choose a squad that is not there, and forgets those that are gone', () => {
    expect(pick(['BI1', 'BX'], 'nobody', all)).toEqual(['BI1']);
    expect(pick([], 'all', [])).toEqual([]);
  });
});

describe('the scouts\' report', () => {
  it('lists tonight\'s enemies gate by gate, as the land\'s schedule has them', () => {
    const s = fresh();
    const gates = scoutByGate(s, world);
    const night = CONTENT.lands.greenford.nights[0];
    const total = night.reduce((n, w) => n + w.units.reduce((m, u) => m + u.count, 0), 0);
    expect(gates.reduce((n, g) => n + g.total, 0)).toBe(total);
    expect(new Set(gates.map((g) => g.gateId))).toEqual(new Set(night.map((w) => w.gateId)));
    for (const g of gates) {
      expect(g.total).toBe(g.enemies.reduce((n, e) => n + e.count, 0));
      // Groups of one kind through one gate are added up.
      expect(new Set(g.enemies.map((e) => e.enemy)).size).toBe(g.enemies.length);
    }
  });

  it('keeps the order of the land\'s gates and leaves out a gate nobody comes through', () => {
    const s = fresh();
    for (let day = 1; day <= CONTENT.economy.nights; day += 1) {
      s.day = day;
      const ids = scoutByGate(s, world).map((g) => g.gateId);
      const order = world.land.gates.map((g) => g.id).filter((id) => ids.includes(id));
      expect(ids).toEqual(order);
      const used = new Set(CONTENT.lands.greenford.nights[day - 1].map((w) => w.gateId));
      expect(new Set(ids)).toEqual(used);
    }
  });

  it('has a name for every gate of the land', () => {
    for (const f of gateFaces(world.land)) expect(f.name, f.gateId).not.toBe(f.gateId);
  });
});
