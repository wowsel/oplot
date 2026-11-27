/**
 * The mix: how loud each sound is against the others, on top of the levelling the art pipeline
 * did (every sound to the same loudness) and of the list's own `gain`. Nobody can listen where the
 * game is made, so the numbers come from measuring a busy night offline (see the dev hook
 * `audioReport`): the sounds heard many times a second sit well under the rare ones that tell the
 * player something has happened.
 */
export const MIX: Readonly<Record<string, number>> = {
  // Many times a second on a busy night: arrows, blows, the enemy at the walls, deaths.
  'arrow.loose': 0.21,
  'arrow.hit': 0.25,
  'bolt.loose': 0.28,
  'blade.swing': 0.25,
  'blade.hit': 0.32,
  bite: 0.32,
  'club.hit': 0.35,
  'building.hit': 0.32,
  'wall.hit': 0.28,
  'enemy.die': 0.28,
  'ally.die': 0.4,
  // The same blows and shots in each kind's own voice: where the plain ones sit, a heavy hand a little above.
  'strike.knight': 0.34,
  'strike.spearman': 0.3,
  'strike.shieldbearer': 0.32,
  'strike.infiltrator': 0.32,
  'strike.brute': 0.4,
  'shoot.bowman': 0.21,
  'shoot.crossbowman': 0.28,
  'shoot.kingbow': 0.3,
  // The order: a bolt every 2.4 s from each mage, its burst, the clerics' mending (heard at most once in 0.4 s).
  'shoot.mage': 0.26,
  'magebolt.hit': 0.34,
  'strike.cleric': 0.26,
  // The mage's two spells and where the fireball lands; the berserkers, whose blows come thick at the top of their frenzy, a little under the others; the cry of that top, once for a squad.
  'mage.lightning': 0.34,
  'mage.fireball': 0.28,
  'fireball.hit': 0.36,
  'strike.berserker': 0.26,
  'berserker.frenzy': 0.45,
  // Those that fly: a bite at a building, and the pack heard coming.
  'strike.bat': 0.24,
  'bat.swarm': 0.5,
  // The tar tower: a throw every 1.2 s from each with someone alight and its burst — heavy, but under the catapult; the bed of burning tar, one for all the towers, low under everything.
  'strike.tar.throw': 0.3,
  'strike.tar.splash': 0.32,
  'ambient.tar.burn': 0.3,
  // The catapult's stone of fire, in place of its plain launch, and the tarred catching fire from it: heard no more than once in a third of a second.
  'strike.catapult.fire': 0.45,
  'strike.catapult.ignite': 0.42,
  // Now and then: the catapult, the ram.
  'stone.launch': 0.6,
  'stone.impact': 0.6,
  'ram.hit': 0.75,
  // The player's own deeds by day.
  build: 0.8,
  upgrade: 0.7,
  repair: 0.9,
  coin: 0.6,
  // The interface: never louder than a blow.
  'ui.click': 0.3,
  'ui.deny': 0.3,
  'ui.open': 0.3,
  'squad.order': 0.3,
  // What the player must hear: the turn of the night and the day, a building falling, the king.
  'night.horn': 1.2,
  'dawn.bell': 1.1,
  'building.fall': 1,
  'king.fall': 1,
  'king.return': 0.9,
  ability: 0.9,
  // An enemy turned into a sheep: rare (at most once a second), and the player should know it happened.
  sheep: 0.6,
};

/** The share of its levelled loudness a sound is played at. */
export const mixOf = (key: string): number => MIX[key] ?? 1;
