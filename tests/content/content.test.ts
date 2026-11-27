import { describe, expect, it } from 'vitest';
import { CONTENT, STR } from '../fixture';
import type { BuildingKind } from '../../src/sim';

const kinds = Object.keys(CONTENT.buildings) as BuildingKind[];

describe('buildings', () => {
  it('are stored under their own kind', () => {
    for (const kind of kinds) expect(CONTENT.buildings[kind].kind).toBe(kind);
  });

  it('have unique variant ids across the whole game', () => {
    const ids = kinds.flatMap((k) => CONTENT.buildings[k].variants.map((v) => v.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('offer two variants each, except the wall, which has one', () => {
    for (const kind of kinds) expect(CONTENT.buildings[kind].variants).toHaveLength(kind === 'wall' ? 1 : 2);
  });

  it('get stronger with every level', () => {
    for (const kind of kinds) {
      const [a, b, c] = CONTENT.buildings[kind].hp;
      expect(a < b && b < c).toBe(true);
    }
  });

  it('cost 310 gold in total on the first land, castle included', () => {
    const full = (kind: BuildingKind) => CONTENT.buildings[kind].costs.reduce((a, b) => a + b, 0);
    const spots = CONTENT.lands.greenford.spots.reduce((sum, s) => sum + full(s.kind), 0);
    expect(spots + full('castle')).toBe(310);
  });

  it('leave a ruin only where a mine stood', () => {
    expect(kinds.filter((k) => CONTENT.buildings[k].ruinsWhenDestroyed)).toEqual(['mine']);
  });

  it('give income only through economic buildings', () => {
    for (const kind of kinds) {
      const paying = CONTENT.buildings[kind].variants.some((v) => v.income);
      expect(paying).toBe(CONTENT.buildings[kind].economic);
    }
  });
});

describe('modifiers', () => {
  it('of building variants have ids of their own, apart from perks and mutations', () => {
    const variants = kinds.flatMap((k) => CONTENT.buildings[k].variants);
    const ids = variants.flatMap((v) => (v.mod ? [v.mod.id] : []));
    expect(new Set(ids).size).toBe(ids.length);
    for (const v of variants) if (v.mod) expect(v.mod.id).toBe(`variant.${v.id}`);
    for (const id of ids) expect(Object.hasOwn(CONTENT.mods, id)).toBe(false);
  });

  it('of the loadout are stored under their own id; those of variants keep no state, timers or flags', () => {
    for (const [id, mod] of Object.entries(CONTENT.mods)) expect(mod.id).toBe(id);
    for (const k of kinds) {
      for (const v of CONTENT.buildings[k].variants) {
        expect(v.mod?.ownState).toBeUndefined();
        expect(v.mod?.onTimer).toBeUndefined();
        // A save is checked against flags before its buildings are known to be valid.
        expect(v.mod?.flags).toBeUndefined();
      }
    }
  });
});

describe('strings', () => {
  it('name every building, every variant and every land', () => {
    const keys = [
      ...kinds.map((k) => `building.${k}`),
      ...kinds.flatMap((k) => CONTENT.buildings[k].variants.flatMap((v) => [`variant.${v.id}.name`, `variant.${v.id}.desc`])),
      ...Object.keys(CONTENT.lands).map((id) => `land.${id}`),
    ];
    for (const key of keys) expect(STR[key], key).toMatch(/\S/);
  });
});
