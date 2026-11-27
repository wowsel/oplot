import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { STR } from '../../src/content/strings.ru';
import { createGame, createWorld, type LandDef } from '../../src/sim';
import { bannerText } from '../../src/ui/hud/banner';
import { gateFace, gateFaces, sideOf } from '../../src/ui/hud/gates';
import { scoutByGate } from '../../src/ui/hud/squads';

/** The game had levels once; these tests walked them. It has one now: the game's data as it is written. */
const DIFFICULTIES = ['the game'] as const;
const contentFor = (_level: string): typeof CONTENT => CONTENT;

const RUSSIAN = /^[А-ЯЁа-яё][А-ЯЁа-яё ,«»→-]*$/;
const land = (gates: { id: string; x: number; y: number }[]): LandDef => ({
  ...CONTENT.lands.greenford, width: 32, height: 18, castle: { x: 15, y: 8, w: 2, h: 2 },
  gates: gates.map((g) => ({ ...g, firstNight: 1 })),
}) as LandDef;

describe('the gates as the player is told of them', () => {
  it('have a side each, seen from the castle, and an arrow that points there', () => {
    const l = land([{ id: 'a', x: 0, y: 9 }, { id: 'b', x: 31, y: 9 }, { id: 'c', x: 16, y: 0 }, { id: 'd', x: 16, y: 17 }]);
    expect(l.gates.map((g) => sideOf(l, g))).toEqual(['west', 'east', 'north', 'south']);
    expect(gateFaces(l).map((f) => f.arrow)).toEqual(['←', '→', '↑', '↓']);
  });

  it('are named by their side when they have no name of their own, and two on one side are told apart', () => {
    const l = land([{ id: 'zzz', x: 0, y: 9 }, { id: 'q1', x: 10, y: 0 }, { id: 'q2', x: 20, y: 0 }]);
    expect(gateFaces(l).map((f) => f.name)).toEqual(['Запад', 'Север, левый', 'Север, правый']);
    expect(gateFaces(l).map((f) => f.from)).toEqual(['с запада', 'с севера', 'с севера']);
    // A gate nobody knows is still not shown by its id.
    expect(gateFace(gateFaces(l), 'nowhere').name).toBe('Ворота');
  });

  it('bear the names the land gives them', () => {
    for (const l of Object.values(CONTENT.lands)) {
      for (const f of gateFaces(l)) {
        const key = `gate.${l.id}.${f.gateId}`;
        if (Object.hasOwn(STR, key)) expect(f.name).toBe(STR[key]);
      }
    }
    expect(gateFaces(CONTENT.lands.stonepass).every((f) => Object.hasOwn(STR, `gate.stonepass.${f.gateId}`))).toBe(true);
  });

  it('have each a colour of their own on a land', () => {
    for (const l of Object.values(CONTENT.lands)) {
      const colors = gateFaces(l).map((f) => f.color);
      expect(new Set(colors).size, l.id).toBe(colors.length);
      for (const c of colors) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('never show a gate\'s id: every gate of every land has a Russian name, on the list and on the banner of every night', () => {
    for (const level of DIFFICULTIES) {
      for (const l of Object.values(contentFor(level).lands)) {
        const faces = gateFaces(l);
        const names = faces.map((f) => f.name);
        expect(new Set(names).size, l.id).toBe(names.length);
        for (const f of faces) {
          expect(f.name, `${l.id} ${f.gateId}`).toMatch(RUSSIAN);
          expect(f.from, `${l.id} ${f.gateId}`).toMatch(RUSSIAN);
        }
        const world = createWorld(contentFor(level), l.id);
        for (let night = 1; night <= CONTENT.economy.nights; night += 1) {
          const state = createGame(world, { seed: 2 });
          state.day = night;
          const { line } = bannerText(scoutByGate(state, world), night, CONTENT.economy.nights, faces);
          for (const g of l.gates) expect(line.toLowerCase().split(/[^a-zа-яё]+/), `${l.id} night ${night}`).not.toContain(g.id);
          expect(line, `${l.id} night ${night}`).not.toMatch(/[a-z]/i);
        }
      }
    }
  });
});
