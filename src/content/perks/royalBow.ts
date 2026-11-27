/**
 * «Королевский лук». The king shoots five cells with a piercing arrow in place of his blade, and has
 * a volley over a cone in place of his rush. He has a quarter less health for it, and the raiders his
 * arrows hurt turn on him.
 */
import type { ModDef } from '../../sim/mods/types';

export const ROYAL_BOW: ModDef = {
  id: 'royalBow',
  kind: 'perk',
  group: 'king',
  records: [
    // The arrow turns the raider it hurts — the chief among them — on the king, a cell beyond the bow's
    // reach: he shoots from afar, but not for nothing. Hounds and rams go on as they were. Every shot
    // slows his own walking for a moment: he stands and shoots or he runs, not both.
    { slot: 'king.weapon', value: { damage: 12, damageType: 'piercing', intervalSec: 0.8, range: 5, projectileSpeed: 14, prefer: [{ trait: 'fast' }], draws: { behaviours: ['raider'], leash: 6 }, recoil: { slowMul: 0.2, sec: 0.8 } } },
    // Piercing, as the bow is.
    {
      slot: 'king.ability',
      value: { kind: 'volley', range: 6, arcDeg: 60, damage: 14, damageByLevel: [14, 20, 26], damageType: 'piercing', maxTargets: 6, cooldownSec: 10 },
    },
  ],
  stats: [{ stat: 'unit.maxHp', op: 'mul', value: 0.75, only: { units: ['king'] } }],
};
