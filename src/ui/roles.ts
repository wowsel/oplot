/**
 * What a squad is for, in one or two words: read from the unit's own data, so that a change of the
 * game changes the words. The most telling first; never more than two.
 */
import type { Content, LandDef } from '../sim';
import { STR, UI } from './strings';

export type RoleTag = 'shield' | 'hounds' | 'charge' | 'leap' | 'heal' | 'bless' | 'chain' | 'fireball' | 'sheep' | 'frenzy' | 'drawn' | 'pierce' | 'shoot' | 'armor' | 'fast';

/** Every role the unit's data shows, the most telling first. */
export function allRoles(content: Content, unitId: string): RoleTag[] {
  const u = Object.hasOwn(content.units, unitId) ? content.units[unitId] : undefined;
  if (!u) return [];
  const a = u.attack;
  const out: RoleTag[] = [];
  // Enemies near are turned on it, away from what stands beside.
  if ((u.taunt ?? 0) > 0) out.push('shield');
  // Its blow holds the fast ones, or it seeks them out before the rest.
  if (a?.hold?.against?.trait === 'fast' || a?.bonus?.trait === 'fast') out.push('hounds');
  if (a?.charge) out.push('charge');
  // He strikes the faster the longer he fights, and those he strikes turn on him.
  if (a?.frenzy) out.push('frenzy');
  if (a?.draws?.overTaunt) out.push('drawn');
  if (a?.leap) out.push('leap');
  // The order's two: one mends and blesses and does not fight, the other strikes many at once.
  if (a?.heal) out.push('heal');
  if (a?.bless) out.push('bless');
  if (a?.chain) out.push('chain');
  if (a?.look === 'fireball') out.push('fireball');
  if (a?.sheep) out.push('sheep');
  if (a?.damageType === 'piercing') out.push('pierce');
  if (a?.projectileSpeed !== undefined) out.push('shoot');
  if (u.armor === 'heavy') out.push('armor');
  const king = content.king ? content.units[content.king.unit] : undefined;
  if (king && u.speed >= king.speed) out.push('fast');
  return out;
}

/** The one or two roles shown as tags. */
export const rolesOf = (content: Content, unitId: string): RoleTag[] => allRoles(content, unitId).slice(0, 2);

/**
 * The tags of a squad in words, for the land of the battle. Where infantry holds enemies on the road
 * (`pinning`) a blade says first how many he holds — from the game's data — and one more thing of his
 * own; that he covers buildings or stops hounds is not said there: nothing but the castle is struck,
 * and hounds are only fast.
 */
export function roleWords(content: Content, land: Pick<LandDef, 'pinning'> | undefined, unitId: string): string[] {
  const roles = allRoles(content, unitId);
  const hands = land?.pinning === true && Object.hasOwn(content.units, unitId) ? content.units[unitId].pins ?? 0 : 0;
  if (hands <= 0) return roles.slice(0, 2).map((r) => UI.roles[r]);
  return [UI.holdsTag(hands), ...roles.filter((r) => r !== 'shield' && r !== 'hounds').slice(0, 1).map((r) => UI.roles[r])];
}

/**
 * The holding's limits for a kind of soldier, from the game's data: the kinds of enemy only his kind
 * holds (`pinOnlyBy` names him), and those his hands do not hold (it names others). By unit id.
 */
export function holdLimits(content: Content, unitId: string): { only: string[]; never: string[] } {
  const only: string[] = [], never: string[] = [];
  for (const [id, u] of Object.entries(content.units)) {
    if (u.pinOnlyBy === undefined) continue;
    (u.pinOnlyBy.includes(unitId) ? only : never).push(id);
  }
  return { only, never };
}

/** How far from its post a squad told to hold steps on a land of the holding, in cells; undefined where the game has no such leash. */
export const holdLeash = (content: Content, land: Pick<LandDef, 'pinning'> | undefined): number | undefined =>
  (land?.pinning === true ? content.combat.holdLeash : undefined);

/** The line of a house on offer, on such a land: what the house is (the first sentence of its own line), and what a man of it holds. */
export function holdingNote(content: Content, land: Pick<LandDef, 'pinning'> | undefined, unitId: string | undefined, desc: string): string {
  const hands = land?.pinning === true && unitId !== undefined && Object.hasOwn(content.units, unitId) ? content.units[unitId].pins ?? 0 : 0;
  if (hands <= 0) return desc;
  const first = desc.split(/(?<=\.)\s/)[0];
  const limits = holdLimits(content, unitId!);
  const name = (id: string): string => (Object.hasOwn(STR, `unit.${id}`) ? STR[`unit.${id}`] : id);
  return `${first} ${UI.holdingOffer(hands, limits.only.map(name), limits.never.map(name))}`;
}
