/** The fingerprint of the game's data: what a golden battle and a person's replay are told apart by. */
import type { Content } from '../sim';

/**
 * The fingerprint of the game's data, without what plan 14 adds and what has no say with the empty
 * loadout: the modifiers and the two fields of the loadout's rules. FNV-1a, 32 bits, as hex.
 */
export function contentPrint(content: Content): string {
  const { mods: _mods, economy, ...rest } = content;
  const { loadoutLimits: _limits, defaultLoadout: _default, ...plainEconomy } = economy as Content['economy'] & { loadoutLimits?: unknown; defaultLoadout?: unknown };
  const text = JSON.stringify({ ...rest, economy: plainEconomy });
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}
