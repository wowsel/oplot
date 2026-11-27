import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import type { BuildingKind } from '../../src/sim';
import { GROUND_MARGIN, groundSize, scatter, terrainAt } from '../../src/view/ground';
import {
  buildingBox, buildingLook, buildingSpriteKeys, pickSprite, shade, unitBox, unitLook, unitSpriteKeys, type BuildingFace, brokenWallSource } from '../../src/view/sprites';

const face = (over: Partial<BuildingFace>): BuildingFace => ({
  spotId: 'T1', kind: 'tower', variantId: 'arrowtower', level: 2, fallen: false, w: 1, h: 1, ...over,
});

describe('names of sprites', () => {
  it('looks a building up by its variant and level, then by its variant alone', () => {
    expect(buildingSpriteKeys(face({}))).toEqual(['building.arrowtower.2', 'building.arrowtower']);
  });

  it('names the castle by its level, whatever it has become', () => {
    expect(buildingSpriteKeys(face({ spotId: 'castle', kind: 'castle', variantId: null, level: 1, w: 2, h: 2 })))
      .toEqual(['building.castle.1', 'building.castle']);
    expect(buildingSpriteKeys(face({ spotId: 'castle', kind: 'castle', variantId: 'citadel', level: 3, w: 2, h: 2 })))
      .toEqual(['building.castle.3', 'building.castle']);
  });

  it('tells an upright wall from a flat one by its footprint', () => {
    expect(buildingSpriteKeys(face({ kind: 'wall', variantId: 'wall', level: 1, w: 1, h: 3 }))).toEqual(['building.wall.v.1', 'building.wall.v']);
    expect(buildingSpriteKeys(face({ kind: 'wall', variantId: 'wall', level: 3, w: 3, h: 1 }))).toEqual(['building.wall.h.3', 'building.wall.h']);
  });

  it('shows a fallen building as a ruin', () => {
    expect(buildingSpriteKeys(face({ fallen: true }))).toEqual(['building.ruin']);
  });

  it('names a unit by its kind', () => {
    expect(unitSpriteKeys('hound')).toEqual(['unit.hound']);
  });

  it('takes the most exact sprite the art has, and none when it has none', () => {
    const keys = buildingSpriteKeys(face({}));
    expect(pickSprite(keys, (k) => k === 'building.arrowtower.2' || k === 'building.arrowtower')).toBe('building.arrowtower.2');
    expect(pickSprite(keys, (k) => k === 'building.arrowtower')).toBe('building.arrowtower');
    expect(pickSprite(keys, () => false)).toBeNull();
  });
});

describe('stand-ins', () => {
  it('has a look for every building and every variant of the game', () => {
    for (const kind of Object.keys(CONTENT.buildings) as BuildingKind[]) {
      const plain = buildingLook(kind, null);
      expect(plain.tall).toBeGreaterThan(0);
      for (const v of CONTENT.buildings[kind].variants) {
        const look = buildingLook(kind, v.id);
        expect(look.body).toMatch(/^#[0-9a-f]{6}$/);
        expect(look.roof).toMatch(/^#[0-9a-f]{6}$/);
        if (kind !== 'wall') expect(look.letter, v.id).toHaveLength(1);
      }
    }
  });

  it('tells the variants of one building apart by letter or by roof', () => {
    for (const kind of Object.keys(CONTENT.buildings) as BuildingKind[]) {
      const seen = new Set(CONTENT.buildings[kind].variants.map((v) => {
        const look = buildingLook(kind, v.id);
        return `${look.letter}|${look.roof}`;
      }));
      expect(seen.size, kind).toBe(CONTENT.buildings[kind].variants.length);
    }
  });

  it('survives a variant it has never heard of', () => {
    expect(buildingLook('tower', 'tar')).toEqual(buildingLook('tower', null));
    expect(buildingLook('tower', 'constructor')).toEqual(buildingLook('tower', null));
  });

  it('has a look for every unit of the game, in the colours of its side', () => {
    const marks = new Map<string, string>();
    for (const def of Object.values(CONTENT.units)) {
      const look = unitLook(def.id, def.side);
      expect(look.radius).toBeGreaterThan(0.2);
      expect(look.crown === true || look.mark.length === 1, def.id).toBe(true);
      marks.set(def.id, `${look.mark}|${look.fill}`);
    }
    // No two kinds look the same.
    expect(new Set(marks.values()).size).toBe(marks.size);
    expect(unitLook('king', 'ally').crown).toBe(true);
  });

  it('gives an unknown unit a disc of its side with its first letter', () => {
    expect(unitLook('harpy', 'enemy').mark).toBe('H');
    expect(unitLook('harpy', 'enemy').fill).not.toBe(unitLook('militia', 'ally').fill);
  });

  it('anchors a building at the bottom of its footprint and a unit under its feet', () => {
    const b = buildingBox(buildingLook('tower', 'arrowtower'), 1, 1);
    expect(b.anchorX).toBe(0.5);
    expect(b.anchorY).toBeGreaterThan(0.9);
    expect(b.anchorY).toBeLessThan(1);
    const u = unitBox(unitLook('king', 'ally'));
    expect(u.anchorY).toBeGreaterThan(0.8);
    expect(u.anchorY).toBeLessThan(1);
  });

  it('mixes colours with white and with black', () => {
    expect(shade('#808080', 0)).toBe('#808080');
    expect(shade('#808080', 1)).toBe('#ffffff');
    expect(shade('#808080', -1)).toBe('#000000');
    expect(shade('#000000', 0.5)).toBe('#808080');
  });
});

describe('the painted ground', () => {
  const land = CONTENT.lands.greenford;

  it('reads the land inside its borders', () => {
    expect(terrainAt(land, 0, 0)).toBe('.');
    expect(terrainAt(land, 15, 0)).toBe('=');
    expect(terrainAt(land, 10, 0)).toBe('#');
    expect(terrainAt(land, 0, land.height - 1)).toBe('~');
  });

  it('runs roads, rock and water on beyond the land and grows forest elsewhere', () => {
    expect(terrainAt(land, -2, 9)).toBe('=');
    expect(terrainAt(land, land.width + 1, 9)).toBe('=');
    expect(terrainAt(land, 15, -3)).toBe('=');
    expect(terrainAt(land, -2, 3)).toBe('F');
    expect(terrainAt(land, 10, -1)).toBe('#');
    expect(terrainAt(land, 5, land.height + 2)).toBe('~');
    expect(terrainAt(land, -1, land.height + 1)).toBe('~');
    // A road does not spread round the corner of the land.
    expect(terrainAt(land, -1, -1)).toBe('F');
  });

  it('scatters the same way every time', () => {
    expect(scatter(3, 4, 5)).toBe(scatter(3, 4, 5));
    expect(scatter(3, 4, 5)).not.toBe(scatter(4, 3, 5));
    for (let i = 0; i < 200; i += 1) {
      const v = scatter(i, -i, i * 7);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('is the land with a strip around it', () => {
    expect(groundSize(land)).toEqual({ w: (land.width + GROUND_MARGIN * 2) * 64, h: (land.height + GROUND_MARGIN * 2) * 48 });
  });
});

describe('a fallen wall', () => {
  const wall = { spotId: 'W1', kind: 'wall' as const, variantId: 'wall', level: 2 as const, fallen: true };

  it('is looked for as one broken wall along its length before the heap of any ruin', () => {
    expect(buildingSpriteKeys({ ...wall, w: 1, h: 3 })).toEqual(['building.wall.v.ruin', 'building.ruin']);
    expect(buildingSpriteKeys({ ...wall, w: 3, h: 1 })).toEqual(['building.wall.h.ruin', 'building.ruin']);
  });

  it('leaves every other ruin a heap', () => {
    expect(buildingSpriteKeys({ spotId: 'T1', kind: 'tower', variantId: 'arrowtower', level: 1, fallen: true, w: 1, h: 1 })).toEqual(['building.ruin']);
  });

  it('is cut from the whole wall where the art has no picture of a broken one', () => {
    expect(brokenWallSource({ ...wall, w: 1, h: 3 })).toBe('building.wall.v');
    expect(brokenWallSource({ ...wall, w: 3, h: 1 })).toBe('building.wall.h');
    expect(brokenWallSource({ ...wall, fallen: false, w: 3, h: 1 })).toBeNull();
    expect(brokenWallSource({ spotId: 'T1', kind: 'tower', variantId: 'arrowtower', level: 1, fallen: true, w: 1, h: 1 })).toBeNull();
  });
});

describe('a variant without a picture of its own', () => {
  it('borrows the picture of the first variant of its building, at the same level', async () => {
    const { baseVariant, borrowedSpriteKeys, variantBadge } = await import('../../src/view/sprites');
    const { CONTENT } = await import('../../src/content');
    const [first, second] = CONTENT.buildings.mill.variants.map((v) => v.id);
    expect(baseVariant(CONTENT, 'mill', second)).toBe(first);
    expect(baseVariant(CONTENT, 'mill', first)).toBeNull();
    expect(baseVariant(CONTENT, 'castle', 'citadel')).toBeNull();
    expect(baseVariant(CONTENT, 'mill', null)).toBeNull();
    const face = { spotId: 'M1', kind: 'mill' as const, variantId: 'bakery', level: 2 as const, fallen: false, w: 1, h: 1 };
    expect(borrowedSpriteKeys(face, first)).toEqual([`building.${first}.2`, `building.${first}`]);
    expect(borrowedSpriteKeys({ ...face, fallen: true }, first)).toEqual([]);
    expect(borrowedSpriteKeys(face, null)).toEqual([]);
    // The badge is the variant's own: the same every time, another for another variant, a letter always.
    expect(variantBadge('bakery')).toEqual(variantBadge('bakery'));
    expect(variantBadge('bakery').color).not.toBe(variantBadge('deepmine').color);
    expect(variantBadge('bakery').letter).toBe('Х');
    expect(variantBadge('somethingNew').letter).toBe('S');
  });
});
