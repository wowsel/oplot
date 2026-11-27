import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { NO_ART, WALK_FASTEST, WALK_SLOWEST, artScale, cellsPerCycle, frameAt, walkAdvance, groundFiles, groundOf, levelFactors, mirrored, placementOf, readArt, walkKey } from '../../src/view/art';
import { CELL_H, CELL_W } from '../../src/view/camera';
import { buildingSpriteKeys, pickSprite, unitSpriteKeys, baseKind, baseVariant, borrowedSpriteKeys } from '../../src/view/sprites';

const raw = {
  version: 1, cell: { w: 64, h: 48 }, density: 2, ground: { file: 'ground.png', w: 3328, h: 1440 },
  sprites: {
    'unit.king': { file: 'sprites/unit.king.png', w: 111, h: 112, anchorX: 0.399, anchorY: 0.95, cellsWide: 0.87 },
    'unit.king.walk': { file: 'sprites/unit.king.walk.png', w: 2100, h: 116, anchorX: 0.5, anchorY: 0.95, cellsWide: 1.17, frames: 14, frameW: 150, fps: 12 },
    'building.castle.1': { file: 'sprites/building.castle.1.png', w: 309, h: 279, anchorX: 0.501, anchorY: 0.96, cellsWide: 2.41 },
  },
};

describe('the list of the art', () => {
  it('is read with its sprites, its strips of frames and its ground', () => {
    const art = readArt(raw);
    expect(art.density).toBe(2);
    expect(art.ground).toEqual({ file: 'ground.png', w: 3328, h: 1440 });
    expect([...art.sprites.keys()]).toEqual(['unit.king', 'unit.king.walk', 'building.castle.1']);
    expect(art.sprites.get('unit.king')).toMatchObject({ file: 'sprites/unit.king.png', w: 111, h: 112, anchorX: 0.399, strip: null });
    expect(art.sprites.get('unit.king.walk')!.strip).toEqual({ frames: 14, frameW: 150, fps: 12 });
  });

  it('is empty, and no error, when the file is not a list at all', () => {
    for (const bad of [null, undefined, 7, 'text', [], { sprites: 'none' }, { sprites: [] }]) {
      const art = readArt(bad);
      expect(art.sprites.size, JSON.stringify(bad)).toBe(0);
      expect(art.ground).toBeNull();
    }
    expect(readArt({ version: 1, sprites: {} })).toEqual(NO_ART);
  });

  it('leaves out an entry that cannot be drawn by, and keeps the rest', () => {
    const art = readArt({
      ...raw,
      sprites: {
        ...raw.sprites,
        'no.file': { w: 10, h: 10 },
        'no.size': { file: 'a.png', w: 0, h: 10 },
        'not.a.number': { file: 'a.png', w: 'wide', h: 10 },
        'up.and.out': { file: '../../secret.png', w: 10, h: 10 },
        'elsewhere': { file: 'https://example.org/a.png', w: 10, h: 10 },
        'absolute': { file: '/etc/a.png', w: 10, h: 10 },
        'bad.strip': { file: 'a.png', w: 100, h: 10, frames: 3, frameW: 50 },
        'half.frames': { file: 'a.png', w: 100, h: 10, frames: 2.5 },
        'fine': { file: 'sprites/fine.png', w: 10, h: 10 },
      },
    });
    expect([...art.sprites.keys()]).toEqual(['unit.king', 'unit.king.walk', 'building.castle.1', 'fine']);
    // A missing anchor is the middle of the bottom edge.
    expect(art.sprites.get('fine')).toMatchObject({ anchorX: 0.5, anchorY: 1 });
  });

  it('does without a ground whose entry makes no sense', () => {
    expect(readArt({ ...raw, ground: null }).ground).toBeNull();
    expect(readArt({ ...raw, ground: { file: '../g.png', w: 1, h: 1 } }).ground).toBeNull();
    expect(readArt({ ...raw, ground: { file: 'g.png', w: -1, h: 1 } }).ground).toBeNull();
  });

  it('reads the frame of a blow and of a shot, and only a frame the sheet has', () => {
    const art = readArt({
      version: 1, cell: { w: 64, h: 48 }, density: 2,
      sprites: {
        'unit.marauder.strike': { file: 's.png', w: 800, h: 100, frames: 8, frameW: 100, fps: 16, hitFrame: 5 },
        'unit.bowman.shoot': { file: 'b.png', w: 600, h: 100, frames: 6, frameW: 100, fps: 12, releaseFrame: 4 },
        'unit.hound.strike': { file: 'h.png', w: 600, h: 100, frames: 6, frameW: 100, fps: 12, hitFrame: 6 },
        'unit.ram.strike': { file: 'r.png', w: 600, h: 100, frames: 6, frameW: 100, fps: 12, hitFrame: 2.5 },
        'unit.king': { file: 'k.png', w: 100, h: 100, hitFrame: 0 },
      },
    });
    expect(art.sprites.get('unit.marauder.strike')).toMatchObject({ hitFrame: 5, releaseFrame: null });
    expect(art.sprites.get('unit.bowman.shoot')).toMatchObject({ hitFrame: null, releaseFrame: 4 });
    expect(art.sprites.get('unit.hound.strike')!.hitFrame).toBeNull();
    expect(art.sprites.get('unit.ram.strike')!.hitFrame).toBeNull();
    expect(art.sprites.get('unit.king')!.hitFrame).toBeNull();
  });

  it('guesses the width of a frame and the pace when a strip does not say', () => {
    const art = readArt({ sprites: { s: { file: 's.png', w: 120, h: 10, frames: 4 } } });
    expect(art.sprites.get('s')!.strip).toEqual({ frames: 4, frameW: 30, fps: 12 });
  });
});

describe('putting a picture on the field', () => {
  const art = readArt(raw);

  it('takes as many cells as the art says: two pixels of a picture to a point', () => {
    expect(artScale(art)).toBe(0.5);
    const castle = placementOf(art, art.sprites.get('building.castle.1')!);
    expect(castle.w).toBeCloseTo(154.5, 9);
    // The castle's footprint is two cells: the picture is a little wider, as its `cellsWide` says.
    expect(castle.w / CELL_W).toBeCloseTo(raw.sprites['building.castle.1'].cellsWide, 2);
    expect(castle.h).toBeCloseTo(139.5, 9);
    expect(castle.anchorY).toBe(0.96);
  });

  it('takes one frame of a strip, not the whole strip', () => {
    const walk = placementOf(art, art.sprites.get('unit.king.walk')!);
    expect(walk.w).toBe(75);
    expect(walk.h).toBe(58);
  });

  it('follows a list made for another cell', () => {
    const big = readArt({ ...raw, cell: { w: 128, h: 96 }, density: 1 });
    expect(artScale(big)).toBe(0.5);
    expect(artScale(readArt({ ...raw, cell: { w: 32, h: 24 }, density: 1 }))).toBe(2);
  });

  it('keeps the feet in place when the picture is mirrored', () => {
    expect(mirrored(0.399)).toBeCloseTo(0.601, 9);
    expect(mirrored(0.5)).toBe(0.5);
  });

  it('walks through the frames of a strip at its pace and round again', () => {
    const strip = { frames: 14, fps: 12 };
    expect(frameAt(strip, 0)).toBe(0);
    expect(frameAt(strip, 1000 / 12 + 1)).toBe(1);
    expect(frameAt(strip, 1000)).toBe(12);
    expect(frameAt(strip, (14 * 1000) / 12 + 1)).toBe(0);
    expect(frameAt(strip, -50)).toBe(0);
    for (let ms = 0; ms < 5000; ms += 37) expect(frameAt(strip, ms)).toBeLessThan(14);
  });

  it('asks for the ground in its lightest format first', () => {
    expect(groundFiles('ground.png')).toEqual(['ground.webp', 'ground.jpg', 'ground.png']);
    expect(groundFiles('land/ground.jpg')).toEqual(['land/ground.webp', 'land/ground.jpg']);
  });
});

describe('levels of one building', () => {
  it('are left as painted when each is taller than the one before', () => {
    expect(levelFactors([264, 280, 296])).toEqual([1, 1, 1]);
  });

  it('are raised when a level came out no taller than the one before', () => {
    const [a, b, c] = levelFactors([200, 201, 207]);
    expect(a).toBe(1);
    expect(201 * b).toBeGreaterThan(200);
    expect(207 * c).toBeGreaterThan(201 * b);
    expect(b).toBeLessThan(1.1);
  });

  it('never shrink a level and never blow one up out of its plot', () => {
    const k = levelFactors([300, 100, 120]);
    expect(k.every((x) => x >= 1 && x <= 1.25)).toBe(true);
  });

  it('pass over a level that has no picture of its own', () => {
    expect(levelFactors([100, null, 90])).toEqual([1, 1, expect.closeTo(1.04 * 100 / 90, 9)]);
    expect(levelFactors([null, null, null])).toEqual([1, 1, 1]);
  });
});

describe('the art that came with the game', () => {
  const art = readArt(JSON.parse(readFileSync('public/assets/manifest.json', 'utf8')));
  const has = (key: string): boolean => art.sprites.has(key);

  it('is read whole', () => {
    const listed = Object.keys((JSON.parse(readFileSync('public/assets/manifest.json', 'utf8')) as { sprites: object }).sprites);
    expect([...art.sprites.keys()]).toEqual(listed);
    expect(art.ground).not.toBeNull();
  });

  it('covers the land exactly, cell for cell', () => {
    const land = CONTENT.lands.greenford;
    const k = artScale(art);
    expect(art.ground!.w * k).toBe(land.width * CELL_W);
    expect(art.ground!.h * k).toBe(land.height * CELL_H);
  });

  it('has a picture for every variant of every building at every level, the castle and the walls included', () => {
    for (const [kind, def] of Object.entries(CONTENT.buildings)) {
      for (const v of def.variants) {
        for (const level of [1, 2, 3] as const) {
          for (const [w, h] of kind === 'wall' ? [[1, 3], [3, 1]] : [[1, 1]]) {
            const face = { spotId: 'X', kind: kind as keyof typeof CONTENT.buildings, variantId: kind === 'castle' ? null : v.id, level, fallen: false, w, h };
            // Its own picture, or — until its own is painted — the one it borrows from the first variant of its building.
            const keys = [...buildingSpriteKeys(face), ...borrowedSpriteKeys(face, baseVariant(CONTENT, face.kind, face.variantId))];
            expect(pickSprite(keys, has), keys.join(' / ')).not.toBeNull();
          }
        }
      }
    }
    expect(has('building.ruin') && has('building.spot')).toBe(true);
  });

  it('has a picture for every unit of the game, and a walk only for a unit it has a picture of', () => {
    const kinds = [...Object.keys(CONTENT.units), ...(CONTENT.king ? ['king'] : [])];
    // Its own picture, or — until its own is painted — the picture of the kind it is made from.
    for (const kind of kinds) expect(pickSprite([...unitSpriteKeys(kind), ...unitSpriteKeys(baseKind(CONTENT, kind))], has), kind).not.toBeNull();
    for (const key of art.sprites.keys()) {
      if (!key.endsWith('.walk')) continue;
      expect(art.sprites.get(key)!.strip, key).not.toBeNull();
      expect(has(key.replace(/\.walk$/, '')), key).toBe(true);
    }
    expect(walkKey('hound')).toBe('unit.hound.walk');
  });

  it('keeps every file where the game can load it', () => {
    for (const e of art.sprites.values()) expect(() => readFileSync(`public/assets/${e.file}`), e.file).not.toThrow();
    expect(() => readFileSync('public/assets/ground.webp')).not.toThrow();
  });
});

describe('the painted ground of each land', () => {
  it('is read from `grounds`, and the old single `ground` stands for the first land', () => {
    const art = readArt({
      ground: { file: 'ground.png', w: 3328, h: 1440 },
      grounds: { stonepass: { file: 'ground.stonepass.png', w: 3840, h: 1536 }, bad: { file: 7, w: 1, h: 1 } },
    });
    expect([...art.grounds.keys()]).toEqual(['stonepass']);
    expect(groundOf(art, 'stonepass')?.file).toBe('ground.stonepass.png');
    expect(groundOf(art, 'greenford')?.file).toBe('ground.png');
    expect(groundOf(art, 'elsewhere')).toBeNull();
    expect(groundFiles('ground.stonepass.png')).toEqual(['ground.stonepass.webp', 'ground.stonepass.jpg', 'ground.stonepass.png']);
  });

  it('is listed for every land in the art that came with the game', () => {
    const art = readArt(JSON.parse(readFileSync('public/assets/manifest.json', 'utf8')));
    for (const land of Object.keys(CONTENT.lands)) expect(groundOf(art, land), land).not.toBeNull();
  });
});

describe('the walk moves on by the ground covered', () => {
  const strip = { frames: 12, fps: 12 };
  const dt = 1 / 60;

  it('at the unit\'s own speed the sheet plays at its own pace', () => {
    // 1.75 cells a second: in a sixtieth of a second, a sixtieth of that.
    expect(walkAdvance(strip, 1.75, 1.75 * dt, dt)).toBeCloseTo(strip.fps * dt, 9);
    expect(cellsPerCycle(strip, 1.75)).toBeCloseTo(1.75, 9);
  });

  it('one slowed walks slower in his legs, by as much as he is slowed', () => {
    const own = walkAdvance(strip, 1.75, 1.75 * dt, dt);
    const slowed = walkAdvance(strip, 1.75, 1.75 * 0.6 * dt, dt);
    expect(slowed / own).toBeCloseTo(0.6, 9);
  });

  it('never slower or faster than a sheet bears', () => {
    const own = strip.fps * dt;
    expect(walkAdvance(strip, 1.75, 1.75 * 0.1 * dt, dt)).toBeCloseTo(own * WALK_SLOWEST, 9);
    expect(walkAdvance(strip, 1.75, 1.75 * 5 * dt, dt)).toBeCloseTo(own * WALK_FASTEST, 9);
    expect(walkAdvance(strip, 1.75, 0.5, 0)).toBe(0);
    expect(walkAdvance(strip, 1.75, Number.NaN, dt)).toBe(0);
  });

  it('a sheet that says how much ground a round of it covers is played by that', () => {
    const told = { ...strip, cellsPerCycle: 1.4 };
    expect(cellsPerCycle(told, 1.75)).toBe(1.4);
    // The same ground, a shorter round: more frames — here a quarter more.
    expect(walkAdvance(told, 1.75, 1.75 * dt, dt) / walkAdvance(strip, 1.75, 1.75 * dt, dt)).toBeCloseTo(1.25, 9);
    const art = readArt({ version: 1, cellPx: 64, sprites: { 'unit.x.walk': { file: 'a.png', w: 120, h: 10, frames: 12, fps: 12, cellsPerCycle: 1.4 }, 'unit.y.walk': { file: 'b.png', w: 120, h: 10, frames: 12 } } });
    expect(art.sprites.get('unit.x.walk')?.strip?.cellsPerCycle).toBe(1.4);
    expect(art.sprites.get('unit.y.walk')?.strip?.cellsPerCycle).toBeUndefined();
  });

  it('the same frames whatever the frames of the screen: sixty a second or twenty', () => {
    let fine = 0, coarse = 0;
    for (let i = 0; i < 60; i += 1) fine += walkAdvance(strip, 1.75, 1.75 * 0.8 / 60, 1 / 60);
    for (let i = 0; i < 20; i += 1) coarse += walkAdvance(strip, 1.75, 1.75 * 0.8 / 20, 1 / 20);
    expect(fine).toBeCloseTo(coarse, 9);
    expect(fine).toBeCloseTo(12 * 0.8, 9);
  });
});
