/** Which of the things that happen in a battle the panels have to show, and how soon. */
import type { GameEvent } from '../sim';

/** After these the panels show something different at once. */
const NOW = new Set<GameEvent['type']>([
  'built', 'upgraded', 'repaired', 'income', 'kingFell', 'kingReturned', 'nightStarted', 'nightEnded', 'dayStarted',
  'battleEnded', 'squadOrdered', 'buildingDestroyed',
]);
/** After these a number on the panels has changed: the count of enemies, the soldiers of a squad. The next frame is soon enough. */
const NEXT_FRAME = new Set<GameEvent['type']>(['unitDied']);

/**
 * How soon the panels are to be redrawn after a batch of events: at once, with the next frame, or
 * not for these at all. Blows, shots and steps are no news to the panels: what they change (the
 * health of the castle, the wait for the ability) is looked at a few times a second anyway.
 */
export function uiNeed(events: readonly GameEvent[]): 'now' | 'frame' | 'none' {
  let need: 'frame' | 'none' = 'none';
  for (const e of events) {
    if (NOW.has(e.type)) return 'now';
    if (NEXT_FRAME.has(e.type)) need = 'frame';
  }
  return need;
}
