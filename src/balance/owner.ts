/**
 * The owner's own games, as his result screens show them: what a night's `nightEnded` says — the
 * share of the castle's health (from `held`), the king's falls, the buildings lost, walls apart.
 * They stand in the report beside the winners of the reference bot.
 */

/** One night of an owner's game. A thing the screen does not show, or that nobody wrote down, is null. */
export interface OwnerNight {
  score: number | null;
  /** The castle's health when the night ended, as a share of its full health. */
  castle: number | null;
  kingFalls: number | null;
  /** Buildings lost, walls apart. */
  buildingsLost: number | null;
  /** From his words, the screen is silent about them: whether a wall fell, whether the enemy got into the yard. */
  wallFell: boolean | null;
  yard: boolean | null;
}

export interface OwnerGame {
  id: string;
  /** The commit or the name of the build he played. */
  build: string;
  land: string;
  /** The level he played on, while the game had levels (plan 34 took them out): 'normal' is the game as it is. */
  level: string;
  won: boolean;
  /** What the build did not have yet: a game played before these is not a game on today's rules. */
  before: string[];
  total: number | null;
  kingFalls: number | null;
  /** Night by night, or null when only the totals are known. */
  nights: OwnerNight[] | null;
  note: string;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const numberOrNull = (v: unknown, what: string): number | null => {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`owner games: ${what} is not a number`);
  return v;
};
const flagOrNull = (v: unknown, what: string): boolean | null => {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'boolean') throw new Error(`owner games: ${what} is not yes or no`);
  return v;
};

/** The owner's games from the file's content. A file that is not what it should be is refused with the reason. */
export function ownerGames(raw: unknown): OwnerGame[] {
  if (!isObject(raw) || !Array.isArray(raw.games)) throw new Error('owner games: no list of games');
  return raw.games.map((g: unknown, i: number) => {
    if (!isObject(g)) throw new Error(`owner games: game ${i + 1} is not a record`);
    for (const key of ['id', 'build', 'land', 'level'] as const) if (typeof g[key] !== 'string') throw new Error(`owner games: game ${i + 1} has no ${key}`);
    if (typeof g.won !== 'boolean') throw new Error(`owner games: game ${i + 1} does not say whether it was won`);
    const nights = g.nights === null || g.nights === undefined ? null : g.nights;
    if (nights !== null && !Array.isArray(nights)) throw new Error(`owner games: nights of game ${i + 1} are not a list`);
    return {
      id: g.id as string, build: g.build as string, land: g.land as string, level: g.level as string, won: g.won,
      before: Array.isArray(g.before) ? g.before.map(String) : [],
      total: numberOrNull(g.total, `total of game ${i + 1}`),
      kingFalls: numberOrNull(g.kingFalls, `king's falls of game ${i + 1}`),
      nights: nights === null ? null : nights.map((n: unknown, k: number) => {
        if (!isObject(n)) throw new Error(`owner games: night ${k + 1} of game ${i + 1} is not a record`);
        const what = (field: string): string => `${field} of night ${k + 1} of game ${i + 1}`;
        const castle = numberOrNull(n.castle, what('castle'));
        if (castle !== null && (castle < 0 || castle > 1)) throw new Error(`owner games: ${what('castle')} is not a share`);
        return {
          score: numberOrNull(n.score, what('score')), castle, kingFalls: numberOrNull(n.kingFalls, what('falls')),
          buildingsLost: numberOrNull(n.buildingsLost, what('buildings lost')),
          wallFell: flagOrNull(n.wallFell, what('wall')), yard: flagOrNull(n.yard, what('yard')),
        };
      }),
      note: typeof g.note === 'string' ? g.note : '',
    };
  });
}

/**
 * The games a report sets beside the bots: those played on today's rules when there are any, and
 * otherwise all of them — an old game is better than none, and is not averaged with a new one.
 */
export function onTodaysRules(games: readonly OwnerGame[]): OwnerGame[] {
  const current = games.filter((g) => g.before.length === 0 && g.level === 'normal');
  return current.length > 0 ? current : [...games];
}

/** What the owner's games say of one night, over the games that have it written down: means, and null where nothing is known. */
export interface OwnerNightRow {
  night: number;
  games: number;
  castle: number | null;
  /** Share of his games in which the castle lost a twentieth or more that night. */
  castleHit: number | null;
  kingFalls: number | null;
  buildingsLost: number | null;
  wallFell: number | null;
  yard: number | null;
}

const meanOf = (xs: readonly (number | null)[]): number | null => {
  const known = xs.filter((x): x is number => x !== null);
  return known.length === 0 ? null : known.reduce((a, b) => a + b, 0) / known.length;
};

/** The owner's row of the table of pressure, night by night, over the games given. */
export function ownerRows(games: readonly OwnerGame[], nights: number): OwnerNightRow[] {
  const known = games.filter((g) => g.nights !== null);
  return Array.from({ length: nights }, (_, i) => {
    const of = known.map((g) => g.nights![i]).filter((n): n is OwnerNight => n !== undefined);
    const share = (xs: (boolean | null)[]): number | null => meanOf(xs.map((x) => (x === null ? null : x ? 1 : 0)));
    return {
      night: i + 1,
      games: of.length,
      castle: meanOf(of.map((n) => n.castle)),
      castleHit: share(of.map((n) => (n.castle === null ? null : 1 - n.castle >= 0.05))),
      kingFalls: meanOf(of.map((n) => n.kingFalls)),
      buildingsLost: meanOf(of.map((n) => n.buildingsLost)),
      wallFell: share(of.map((n) => n.wallFell)),
      yard: share(of.map((n) => n.yard)),
    };
  });
}
