import { describe, expect, it } from 'vitest';
import { uiNeed } from '../../src/app/uiEvents';
import type { GameEvent } from '../../src/sim';

const hit: GameEvent = { type: 'unitHit', unitId: 3, amount: 4, source: { kind: 'unit', id: 0 } as never };
const struck: GameEvent = { type: 'unitStruck', unitId: 0, targetIds: [3] };
const shot: GameEvent = { type: 'unitShot', unitId: -2, projectileId: 9, targetId: 3 };
const landed: GameEvent = { type: 'projectileLanded', projectileId: 9, x: 1, y: 1, hitIds: [3] };
const attacked: GameEvent = { type: 'unitAttacked', unitId: 3, spotId: 'W1' };
const spawned: GameEvent = { type: 'unitSpawned', unitId: 4, kind: 'hound', gateId: 'west' };
const died: GameEvent = { type: 'unitDied', unitId: 3, kind: 'hound', x: 1, y: 1, source: { kind: 'unit', id: 0 } as never };

describe('when the panels are redrawn', () => {
  it('is not at every blow, shot and step of a fight: those wait for the panels\' own slow beat', () => {
    expect(uiNeed([hit, struck, shot, landed, attacked, hit, hit])).toBe('none');
    expect(uiNeed([])).toBe('none');
    // An enemy coming through a gate was already counted among those still to come.
    expect(uiNeed([spawned])).toBe('none');
    expect(uiNeed([{ type: 'unitUnstuck', unitId: 3, x: 1, y: 1, spotId: null }])).toBe('none');
    expect(uiNeed([{ type: 'abilityUsed', unitId: 0, ability: 'rush', dirX: 1, dirY: 0 }])).toBe('none');
  });

  it('is on the next frame when someone falls: the count of enemies and of a squad\'s soldiers change', () => {
    expect(uiNeed([hit, died, hit])).toBe('frame');
  });

  it('is at once when the player did something or the hour changed', () => {
    const now: GameEvent[] = [
      { type: 'built', spotId: 'T1' }, { type: 'upgraded', spotId: 'T1', level: 2 }, { type: 'repaired', spotId: 'R1' },
      { type: 'income', spotId: 'castle', amount: 5 }, { type: 'kingFell', source: { kind: 'unit', id: 3 } as never }, { type: 'kingReturned' },
      { type: 'nightStarted', day: 1 }, { type: 'nightEnded', day: 1, score: 1000, held: 1000, kingFalls: 0, fallPenalty: 0, buildingsLost: 0, buildingPenalty: 0 }, { type: 'dayStarted', day: 2 },
      { type: 'battleEnded', result: 'lost' }, { type: 'squadOrdered', spotId: 'BI1', mode: 'hold', x: 1, y: 1 },
      { type: 'buildingDestroyed', spotId: 'W1', source: { kind: 'unit', id: 3 } as never },
    ];
    for (const e of now) expect(uiNeed([hit, e, died]), e.type).toBe('now');
  });
});
