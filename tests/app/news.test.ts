import { describe, expect, it } from 'vitest';
import { newsOf, squadsAlive } from '../../src/app/news';
import type { GameEvent, GameState, World } from '../../src/sim';

const world = {
  spots: new Map([
    ['W1', { id: 'W1', kind: 'wall' }], ['BI1', { id: 'BI1', kind: 'infantry' }], ['BA1', { id: 'BA1', kind: 'archers' }],
    ['M1', { id: 'M1', kind: 'mill' }], ['C', { id: 'C', kind: 'castle' }],
  ]),
  land: { lanes: [{ gateId: 'west', wallSpotId: 'W1' }] },
} as unknown as World;
const man = (squad: string, hp = 10) => ({ hp, soldier: { squad, slot: 0 } });
const stateOf = (units: unknown[], buildings: Record<string, unknown> = {}): GameState => ({ units, buildings } as unknown as GameState);
const died = { type: 'unitDied', unitId: -3, kind: 'spearman', x: 1, y: 1, source: { via: 'effect' } } as unknown as GameEvent;
const fell = (spotId: string) => ({ type: 'buildingDestroyed', spotId, source: { via: 'effect' } } as unknown as GameEvent);

describe('the news of a step', () => {
  it('knows the squads that have a man alive', () => {
    expect([...squadsAlive(stateOf([man('BI1'), man('BA1', 0), { hp: 5, soldier: null }]))]).toEqual(['BI1']);
  });

  it('says a wall that fell, with its side', () => {
    expect(newsOf([fell('W1')], stateOf([]), world, new Set())).toEqual([{ kind: 'wall', gateId: 'west' }]);
  });

  it('says a mill or a barracks lost, and not the castle', () => {
    expect(newsOf([fell('M1'), fell('C')], stateOf([]), world, new Set())).toEqual([{ kind: 'lost', building: 'mill' }]);
  });

  it('says a squad wiped out when its last man dies, and only then', () => {
    const before = new Set(['BI1', 'BA1']);
    expect(newsOf([died], stateOf([man('BI1'), man('BA1')]), world, before)).toEqual([]);
    expect(newsOf([died], stateOf([man('BA1')]), world, before)).toEqual([{ kind: 'squad', barracks: 'infantry' }]);
  });

  it('does not say a squad twice when its barracks fell on the same step', () => {
    expect(newsOf([fell('BI1'), died], stateOf([]), world, new Set(['BI1']))).toEqual([{ kind: 'lost', building: 'infantry' }]);
  });

  it('says nothing of a step without deaths', () => {
    expect(newsOf([], stateOf([]), world, new Set(['BI1']))).toEqual([]);
  });

  it('calls a house of an order by its variant, and a tower a tower', () => {
    const land = {
      spots: new Map([['T1', { id: 'T1', kind: 'tower' }], ['T2', { id: 'T2', kind: 'tower' }]]),
      land: { lanes: [] },
      content: { buildings: { tower: { variants: [{ id: 'arrowtower' }, { id: 'mages', squad: { unit: 'mage', size: 2 } }] } } },
    } as unknown as World;
    const st = (units: unknown[]): GameState => ({ units, buildings: { T1: { spotId: 'T1', variantId: 'mages' }, T2: { spotId: 'T2', variantId: 'arrowtower' } } } as unknown as GameState);
    expect(newsOf([fell('T1'), fell('T2')], st([]), land, new Set())).toEqual([{ kind: 'lost', building: 'mages' }, { kind: 'lost', building: 'tower' }]);
    expect(newsOf([died], st([]), land, new Set(['T1']))).toEqual([{ kind: 'squad', barracks: 'mages', variant: 'mages' }]);
  });

  // A spot may take more than one kind of building (the serpentine's barracks spots): the news goes by what stands there.
  it('names a fallen squad by the house that stands on its spot, not by the spot', () => {
    const shields = { BA1: { spotId: 'BA1', kind: 'infantry', variantId: 'shieldbearers' } };
    expect(newsOf([died], stateOf([man('BA1', 0)], shields), world, new Set(['BA1']))).toEqual([{ kind: 'squad', barracks: 'infantry', variant: 'shieldbearers' }]);
    const bows = { BI1: { spotId: 'BI1', kind: 'archers', variantId: 'bowmen' } };
    expect(newsOf([died], stateOf([man('BI1', 0)], bows), world, new Set(['BI1']))).toEqual([{ kind: 'squad', barracks: 'archers', variant: 'bowmen' }]);
  });

  it('names a lost house the same way', () => {
    const shields = { BA1: { spotId: 'BA1', kind: 'infantry', variantId: 'shieldbearers' } };
    expect(newsOf([fell('BA1')], stateOf([], shields), world, new Set())).toEqual([{ kind: 'lost', building: 'infantry' }]);
  });
});
