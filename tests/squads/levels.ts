/** A barracks raised level by level by day, and what its squad is at each. */
import { expect } from 'vitest';
import {
  CASTLE_SPOT, applyCommand, buildingAt, createGame, createWorld, soldiersOf, squadOf,
  type Command, type Content, type GameState, type World,
} from '../../src/sim';

const tell = (s: GameState, world: World, cmd: Command): void => { expect(applyCommand(s, world, cmd)).toEqual({ ok: true }); };

/** A battle by day with a barracks of the variant at BI1, with gold to raise it. */
function barracks(content: Content, spotId: string, variantId: string): { s: GameState; world: World } {
  const world = createWorld(content, 'greenford');
  const s = createGame(world, { seed: 3 });
  s.gold = 9999;
  tell(s, world, { type: 'build', spotId, variantId });
  return { s, world };
}

/** The health and the damage of the squad at each of the three levels, the barracks raised by day with its soldiers on the field. */
export function byLevel(content: Content, spotId: string, variantId: string): { hp: number[]; damage: number[]; onField: number[][] } {
  const { s, world } = barracks(content, spotId, variantId);
  const out = { hp: [] as number[], damage: [] as number[], onField: [] as number[][] };
  const note = (): void => {
    const squad = squadOf(s, world, buildingAt(s, spotId)!)!;
    out.hp.push(squad.maxHp);
    out.damage.push(squad.damage);
    // The soldiers who stand there have the numbers of the barracks as it is now, in full health.
    const soldiers = soldiersOf(s, spotId);
    expect(soldiers).toHaveLength(squad.size);
    expect(soldiers.every((u) => u.hp === u.maxHp)).toBe(true);
    out.onField.push(soldiers.map((u) => u.maxHp));
  };
  note();
  tell(s, world, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
  tell(s, world, { type: 'upgrade', spotId });
  note();
  tell(s, world, { type: 'upgrade', spotId: CASTLE_SPOT });
  tell(s, world, { type: 'upgrade', spotId });
  note();
  return out;
}
