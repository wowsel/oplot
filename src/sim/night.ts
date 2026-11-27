import { CASTLE_SPOT } from './defs';
import { buildingsInOrder, variantOf } from './buildings';
import { frameOf } from './frame';
import { restoreKing } from './king';
import { runMorningHooks } from './mods/events';
import { freeAllies } from './movement';
import { nightSeed } from './rng';
import { flag } from './mods/flags';
import { scoreBonusPct } from './mods/own';
import { dayLimit, fallenIncomePct, incomeOf, maxHp, nextGrowth, refillHp, staysRuined } from './rules';
import { keepUp, settlePosts } from './orders';
import { recallAll } from './mopup';
import { muster } from './squads';
import { emit, type GameState } from './state';
import { nightSchedule, spawnsOf } from './waves';
import type { World } from './world';

/** Turns the day into the night. The generator restarts, so the same night always plays the same way. */
export function startNight(state: GameState, world: World): void {
  if (state.phase !== 'day') throw new Error(`startNight called during ${state.phase}`);
  // Modifiers that change the schedule draw from the night's own generator. A faulty schedule is
  // refused here, and the battle is left as it was.
  const dayRng = state.rng;
  state.rng = nightSeed(state.seed, state.day);
  state.pulledTicks = 0;
  try {
    state.spawns = spawnsOf(world, nightSchedule(state, world));
  } catch (fault) {
    state.rng = dayRng;
    throw fault;
  }
  state.phase = 'night';
  state.dayTicksLeft = null;
  state.tick = 0;
  state.king.fallsTonight = 0;
  restoreKing(state, world);
  muster(state, world);
  // Whatever was built since the last step may stand where one of the player's units does.
  freeAllies(state, world, frameOf(state, world));
  emit(state, { type: 'nightStarted', day: state.day });
}

/**
 * Closes the current night: defeat if the castle fell, otherwise the night's score — what the castle's
 * health gives, less a penalty for each fall of the king and for each building lost that night, never
 * below zero, and more by what the loadout's mutations add — then either victory (after the last night) or the morning.
 */
export function endNight(state: GameState, world: World): void {
  if (state.phase !== 'night') throw new Error(`endNight called during ${state.phase}`);
  state.timers = [];
  // A squad out after the night's last enemy is back at its post.
  recallAll(state);
  // A volley not yet loosed does not outlive the night.
  delete state.king.volley;
  // The enemies leave the field, and the shots in the air with them; the player's units stay on it by day.
  state.units = state.units.filter((u) => u.side !== 'enemy');
  state.spawns = [];
  state.pulledTicks = 0;
  state.nextUnitId = 1;
  state.projectiles = [];
  state.nextProjectileId = 1;
  state.reload = {};
  delete state.pinRest;
  state.tick = 0;
  const castle = state.buildings[CASTLE_SPOT];
  if (castle.hp <= 0) {
    state.phase = 'lost';
    emit(state, { type: 'battleEnded', result: 'lost' });
    return;
  }
  const { nightScoreBase, nightScoreCastle, nightScoreKingFall, nightScoreBuildingLost, nights } = world.content.economy;
  // What the castle's health gives, less what the night cost: the king's falls and the buildings
  // that went down. A wall is there to be broken; it costs nothing.
  const held = Math.round(nightScoreBase + (nightScoreCastle * castle.hp) / maxHp(state, world, castle));
  const kingFalls = state.king.fallsTonight;
  const buildingsLost = Object.values(state.buildings).filter((b) => b.destroyedTonight && b.kind !== 'wall').length;
  const fallPenalty = kingFalls * nightScoreKingFall, buildingPenalty = buildingsLost * nightScoreBuildingLost;
  // The mutations of the loadout make every night worth more. The night's score is rounded here, and
  // the battle's is the sum of its nights: with no mutation the number is what it always was.
  const score = Math.round((Math.max(0, held - fallPenalty - buildingPenalty) * (100 + scoreBonusPct(world.content, state.loadout, world.land.id))) / 100);
  state.nightScores.push(score);
  emit(state, { type: 'nightEnded', day: state.day, score, held, kingFalls, fallPenalty, buildingsLost, buildingPenalty });
  if (state.day >= nights) {
    state.phase = 'won';
    emit(state, { type: 'battleEnded', result: 'won' });
    return;
  }
  runMorning(state, world);
}

/**
 * Ruins, income and growth, building by building, as the night left things; then every building that
 * is not a ruin is brought to full health; then the next day begins.
 */
function runMorning(state: GameState, world: World): void {
  const buildings = buildingsInOrder(state, world);
  for (const b of buildings) {
    const fell = b.destroyedTonight;
    if (fell && staysRuined(state, world, b)) b.ruined = true;

    // A ruin pays nothing, whatever a modifier promises the fallen; one that fell and stands again
    // pays the share a modifier lets it, rounded down.
    const share = fell && !b.ruined ? fallenIncomePct(state, world, b) : 0;
    const amount = b.ruined ? 0 : fell ? (share > 0 ? Math.floor((incomeOf(state, world, b) * share) / 100) : 0) : incomeOf(state, world, b);

    if (variantOf(world, b)?.income?.type === 'growth') {
      // A morning spent rebuilding counts as the first morning of a new count, unless a modifier keeps the count.
      const startsOver = fell && !flag(state, world, 'keepGrowthWhenFallen');
      b.growth = b.ruined ? 0 : nextGrowth(state, world, startsOver ? { ...b, growth: 0 } : b);
    }
    b.destroyedTonight = false;

    if (amount > 0) {
      state.gold += amount;
      emit(state, fell ? { type: 'income', spotId: b.spotId, amount, fallen: true } : { type: 'income', spotId: b.spotId, amount });
    }
  }
  runMorningHooks(state, world);
  refillHp(state, world, buildings.filter((b) => !b.ruined));
  restoreKing(state, world);
  // What rebuilt itself may stand on a squad's post. The fallen soldiers are back; those still on the
  // field walk to their posts by themselves.
  const frame = frameOf(state, world);
  settlePosts(state, world, frame);
  keepUp(state, world);
  muster(state, world);
  state.day += 1;
  state.phase = 'day';
  state.rng = nightSeed(state.seed, state.day);
  state.dayTicksLeft = dayLimit(state, world);
  emit(state, { type: 'dayStarted', day: state.day });
}

/**
 * One simulation step of a day. Does nothing unless a modifier limits the day; when the limit runs
 * out, the night starts by itself.
 */
export function tickDay(state: GameState, world: World): void {
  if (state.phase !== 'day' || state.dayTicksLeft === null) return;
  state.dayTicksLeft -= 1;
  if (state.dayTicksLeft <= 0) startNight(state, world);
}
