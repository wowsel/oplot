/**
 * The gates of a land as the player is told of them: each has a side (where it lies from the
 * castle), an arrow pointing there, a name in Russian and a colour of its own, the same on the
 * scouts' list, on the field and at the edge of the screen. No gate is ever shown by its id.
 */
import type { LandDef } from '../../sim';
import { STR } from '../strings';
import { UI } from '../strings';

export type Side = 'west' | 'east' | 'north' | 'south';

export interface GateFace {
  gateId: string;
  side: Side;
  /** ← ↑ → ↓: where the gate lies from the castle. */
  arrow: string;
  name: string;
  /** As in «с севера — гончие». */
  from: string;
  /** The gate's own colour, as #rrggbb and as a number. */
  color: string;
  tint: number;
}

/** Banner colours, told apart at a glance and from the blue of the player's own men. */
export const GATE_TINTS: readonly number[] = [0xe2533a, 0xe0a92e, 0xb06ae0, 0x2fb7a3, 0xe07fb0, 0x9aa84a];

const ARROWS: Record<Side, string> = { west: '←', east: '→', north: '↑', south: '↓' };

/** The side of the land a gate lies on, seen from the castle. */
export function sideOf(land: LandDef, gate: { x: number; y: number }): Side {
  const cx = land.castle.x + land.castle.w / 2, cy = land.castle.y + land.castle.h / 2;
  const dx = gate.x + 0.5 - cx, dy = gate.y + 0.5 - cy;
  // Measured as shares of the land, so that a wide land does not make every gate a western or an eastern one.
  if (Math.abs(dx) / land.width >= Math.abs(dy) / land.height) return dx < 0 ? 'west' : 'east';
  return dy < 0 ? 'north' : 'south';
}

/** The faces of a land's gates, in the land's own order. */
export function gateFaces(land: LandDef): GateFace[] {
  const sides = land.gates.map((g) => sideOf(land, g));
  return land.gates.map((g, i) => {
    const side = sides[i];
    const key = `gate.${land.id}.${g.id}`;
    const own = Object.hasOwn(STR, key) ? STR[key] : null;
    let name = own ?? UI.sideName[side];
    // Two nameless gates on one side are told apart by their place along it.
    const twins = land.gates.filter((o, k) => sides[k] === side && !Object.hasOwn(STR, `gate.${land.id}.${o.id}`));
    if (own === null && twins.length > 1) {
      const along = side === 'north' || side === 'south' ? 'x' : 'y';
      const rank = [...twins].sort((a, b) => a[along] - b[along]).indexOf(g);
      const words = along === 'x' ? UI.sidePlaceAcross : UI.sidePlaceDown;
      name = `${name}, ${rank === 0 ? words[0] : rank === twins.length - 1 ? words[2] : words[1]}`;
    }
    const tint = GATE_TINTS[i % GATE_TINTS.length];
    return {
      gateId: g.id, side, arrow: ARROWS[side], name,
      from: UI.fromSide[side],
      color: `#${tint.toString(16).padStart(6, '0')}`, tint,
    };
  });
}

/** The face of one gate; a gate the land does not have is given a plain one, never its id. */
export function gateFace(faces: readonly GateFace[], gateId: string): GateFace {
  return faces.find((f) => f.gateId === gateId)
    ?? { gateId, side: 'north', arrow: '•', name: UI.gateUnknown, from: UI.gateUnknownFrom, color: '#e2533a', tint: 0xe2533a };
}
