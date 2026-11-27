/** Plan 24: the battles people play come as envelopes of journals; the reading plays them back and measures them as the bots' are measured. */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { battlesIn, battlesOf } from '../../balance/lib/replays';
import {
  LIMITS, RECKLESS, SENSIBLE, battleMarkdown, battlesTable, botRow, contentPrint, packLog, playGame, readBattle, recordGame, unpackLog,
  type RecordOptions, type ReplayEnvelope,
} from '../../src/balance';
import { CONTENT, STR } from '../../src/content';
import { applyCommand, createWorld, replay, sealLog, type BattleLog } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');
const META: RecordOptions['meta'] = {
  battleId: '0123456789abcdef0123456789abcdef', clientId: 'fedcba9876543210fedcba9876543210', nick: 'бот', commit: 'test000', content: contentPrint(CONTENT),
  difficulty: 'normal', startedAt: '2026-10-05T10:00:00.000Z', device: { w: 1280, h: 720, touch: false },
};
const LOADOUT = { perks: ['loan', 'unbreakable', 'army', 'masons'], mutations: [] };
const read = (envelopes: readonly ReplayEnvelope[]) => readBattle(envelopes, CONTENT, contentPrint);
const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

describe('a bot\'s battle put into envelopes', () => {
  const recorded = recordGame(WORLD, RECKLESS, 7, { meta: META, loadout: LOADOUT, limits: { ...LIMITS, nights: 5 } });

  it('is the battle it would have been without the journal', () => {
    const plain = playGame(WORLD, RECKLESS, 7, { ...LIMITS, nights: 5, loadout: LOADOUT });
    expect(recorded.nights).toEqual(plain.nights);
  }, 120_000);

  it('played on a level that is gone is not played out: each segment says so, and nothing is read from it', () => {
    // Plan 34: the game has one level a land. The envelope keeps the word, always 'normal'; an old battle may say another.
    const old = read(copy(recorded.envelopes).map((e) => ({ ...e, difficulty: 'nightmare' })));
    expect(old.difficulty).toBe('nightmare');
    expect(old.segments.every((s) => !s.ok && /^level removed/.test(s.why ?? ''))).toBe(true);
    expect(old.nights).toEqual([]);
    expect(read(copy(recorded.envelopes)).segments.every((s) => s.ok)).toBe(true);
  }, 120_000);

  it('is a segment a morning, each sealed, the king\'s moves packed', () => {
    expect(recorded.envelopes.map((e) => e.segment)).toEqual(recorded.nights.map((_, i) => i + 1));
    for (const e of recorded.envelopes) {
      expect(e).toMatchObject({ v: 1, battleId: META.battleId, landId: 'greenford', seed: 7, difficulty: 'normal', dev: false, reloads: 0 });
      // The loadout as the battle keeps it: the same perks, in the game's own order.
      expect([...e.loadout.perks].sort()).toEqual([...LOADOUT.perks].sort());
      expect(e.log!.outcome).not.toBeNull();
      expect(e.log!.entries.some((x) => Array.isArray(x))).toBe(true);
      expect(e.log!.entries.filter((x) => !Array.isArray(x) && x.cmd.type === 'move')).toEqual([]);
    }
    // And it travels as JSON.
    expect(copy(recorded.envelopes)).toEqual(recorded.envelopes);
  });

  it('is read back night by night with the numbers playGame wrote down', () => {
    const r = read(copy(recorded.envelopes));
    expect(r.segments.map((s) => s.ok)).toEqual(recorded.envelopes.map(() => true));
    expect(r.nights.map((n) => n.record)).toEqual(recorded.nights);
    expect(r.nights.every((n) => n.finished)).toBe(true);
    expect(r.scores).toEqual(recorded.envelopes.at(-1)!.nights);
    expect(r.scoresMatch).toBe(true);
    expect(r.kingFalls).toBe(recorded.nights.reduce((a, n) => a + n.kingFell, 0));
    expect(r.reloads).toBe(0);
  }, 120_000);

  it('tells the days: what was bought and for how much, the gold at nightfall, the squads and the scouts\' word', () => {
    const r = read(copy(recorded.envelopes));
    expect(r.days.map((d) => d.day)).toEqual(recorded.nights.map((n) => n.night));
    for (const [i, d] of r.days.entries()) {
      expect(d.goldAtNightfall).toBe(recorded.nights[i].goldLeft);
      expect(d.goldSpent).toBe(d.purchases.reduce((a, p) => a + p.cost, 0));
      expect(d.forecast.length).toBeGreaterThan(0);
      expect(d.beforeReload).toEqual([]);
    }
    expect(r.days[0].purchases.length).toBeGreaterThan(0);
    expect(r.days[0].purchases[0]).toMatchObject({ what: 'built', level: 1 });
    expect(r.days[0].purchases[0].cost).toBeGreaterThan(0);
    expect(r.days.some((d) => d.squads.length > 0)).toBe(true);
  }, 120_000);

  it('tells the nights: who killed, who fell and where, where the king was', () => {
    const r = read(copy(recorded.envelopes));
    for (const n of r.nights) {
      expect(Object.values(n.kills).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
      expect(Object.values(n.king).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
      expect(n.falls.filter((f) => f.who === 'king').length).toBe(n.record.kingFell);
      for (const f of n.falls) { expect(f.near.length).toBeGreaterThan(0); expect(f.atSec).toBeLessThanOrEqual(n.record.seconds + 1e-9); }
      // The recorder marks the night's ends by the steps, with no pause and no haste.
      expect(n.pausedSec).toBe(0);
      expect(n.fastSec).toEqual({});
    }
    // Who dealt the damage: the same names as the kills, and nobody kills without having hurt.
    for (const n of r.nights) {
      for (const who of Object.keys(n.kills)) expect(n.damage[who] ?? 0, `night ${n.record.night}, ${who}`).toBeGreaterThan(0);
      for (const x of n.standing) {
        expect(x.toSec - x.fromSec).toBeGreaterThanOrEqual(1.5);
        expect(['leash', 'no-way', 'wall', 'bodies', 'nothing']).toContain(x.why);
        expect(x.squad).toMatch(/^BI\d$/);
      }
    }
    // The brute of the fifth night: when he came, how long he lived, who wore him down.
    const brutes = r.nights[4].lives.filter((l) => l.kind === 'brute');
    expect(brutes).toHaveLength(1);
    expect(brutes[0].gateId).toBe('north');
    expect(brutes[0].cameSec).toBeGreaterThan(0);
    expect(brutes[0].livedSec).toBeGreaterThan(1);
    expect(brutes[0].cameSec + brutes[0].livedSec).toBeLessThanOrEqual(r.nights[4].record.seconds + 1e-9);
    if (brutes[0].fell) expect(Object.values(brutes[0].by).reduce((x, y) => x + y, 0)).toBeGreaterThanOrEqual(CONTENT.units.brute.hp - 1e-6);
    expect(r.nights.slice(0, 4).every((n) => n.lives.length === 0)).toBe(true);
    const text = battleMarkdown(r, null);
    expect(text).toContain('- Урон по врагам: ');
    expect(text).toContain('- Вожаки и громилы:');
    const sources = new Set(r.nights.flatMap((n) => Object.keys(n.kills)));
    expect([...sources].some((s) => s === 'king' || s === 'king.ability')).toBe(true);
    expect([...sources].every((s) => /^(king|king\.ability|squad:\w+|tower:\w+|perk:[\w.]+|other)$/.test(s))).toBe(true);
  }, 120_000);

  it('refuses a segment whose journal does not come to its digest, names it and its commit, and reads the others', () => {
    const broken = copy(recorded.envelopes);
    broken[1].log!.outcome!.digest = 'deadbeef';
    broken[1].commit = 'abc1234';
    const r = read(broken.map((e, i) => ({ ...e, file: `0${i + 1}.json` })));
    expect(r.segments.map((s) => s.ok)).toEqual(recorded.envelopes.map((_, i) => i !== 1));
    expect(r.segments[1]).toMatchObject({ segment: 2, file: '02.json', commit: 'abc1234' });
    expect(r.segments[1].why).toMatch(/played out differently/);
    expect(r.nights.map((n) => n.record.night)).toEqual(recorded.nights.map((n) => n.night).filter((n) => n !== 2));
    const text = battleMarkdown(r, null);
    expect(text).toMatch(/Отрезок 2 \(02\.json\) отвергнут/);
    expect(text).toMatch(/abc1234/);
  }, 120_000);

  it('says so when the content is another, and refuses what does not fit rather than misreading it', () => {
    const other = copy(recorded.envelopes).map((e) => ({ ...e, content: '00000000' }));
    other[0].log!.base.gold += 1;
    const r = read(other);
    expect(r.content).toBe('00000000');
    expect(r.segments[0].ok).toBe(false);
    expect(r.segments[0].why).toMatch(/print is 00000000/);
    expect(battleMarkdown(r, null).split('\n')[0]).toMatch(/Содержимое другое/);
  }, 120_000);

  it('is reported: the verdict, the nights, the days; and one row in the table of battles', () => {
    const r = read(copy(recorded.envelopes));
    const bots = { commit: 'test000', seeds: 2, rows: { reckless: botRow([1, 2].map((seed) => playGame(WORLD, RECKLESS, seed, { ...LIMITS, nights: 2, loadout: LOADOUT }))) } };
    const text = battleMarkdown(r, bots);
    for (const part of ['# Партия 01234567 — бот', '## Вердикт', '## Ночи', '### Ночь 1', '## Дни', '### День 1', 'Разведка на ночь', 'Убийства:', '`reckless`: побед']) expect(text).toContain(part);
    expect(battleMarkdown(r, null)).toContain('Строк ботов для этой земли и набора нет');
    expect(r.verdict.free.every((n) => r.nights[n - 1].record.kingFell === 0 && r.nights[n - 1].record.lost === 0)).toBe(true);
    const table = battlesTable([r]).split('\n');
    expect(table).toHaveLength(3);
    expect(table[2]).toContain(`| бот | 1280×720 | greenford | ${r.loadout.perks.join(', ')} | left | ${r.score} |`);
    expect(table[2]).toContain('test000');
  }, 120_000);
});

describe('a battle with mutations', () => {
  const loadout = { perks: ['loan', 'masons'], mutations: ['swift', 'costOfError'] };
  const recorded = recordGame(WORLD, SENSIBLE, 7, { meta: META, loadout, limits: { ...LIMITS, nights: 3 } });

  it('is read back as it was played, and its score — the mutations\' share in it — is the screen\'s', () => {
    const r = read(copy(recorded.envelopes));
    expect(r.segments.every((x) => x.ok)).toBe(true);
    expect(r.loadout.mutations).toEqual(['swift', 'costOfError']);
    expect(r.scoresMatch).toBe(true);
    expect(r.scores).toHaveLength(3);
    // Two mutations make a night worth more than the thousand a night gives without.
    expect(Math.max(...r.scores)).toBeGreaterThan(1000);
    expect(r.nights.map((n) => n.record)).toEqual(recorded.nights);
  }, 120_000);

  it('is reported with its mutations named apart from the perks, in the game\'s words where it has them', () => {
    const r = read(copy(recorded.envelopes));
    expect(battleMarkdown(r, null, STR)).toContain('набор: Ссуда, Каменщики; мутации: Скороходы, Цена ошибки');
    expect(battleMarkdown(r, null)).toContain('набор: loan, masons; мутации: swift, costOfError');
    expect(battlesTable([r], STR).split('\n')[2]).toContain('| Ссуда, Каменщики; мутации: Скороходы, Цена ошибки |');
    const bare = { ...r, loadout: { perks: [], mutations: ['horde'] } };
    expect(battleMarkdown(bare, null, STR)).toContain('набор: без перков; мутации: Орда');
  }, 120_000);
});

describe('a battle saved, loaded and played on', () => {
  const bought: string[] = [];
  const recorded = recordGame(WORLD, SENSIBLE, 3, {
    meta: META, limits: { ...LIMITS, nights: 2 }, reloadOnDay: 3,
    beforeReload: (state, world) => {
      // What the player bought before he closed the page: the journal of it never came.
      state.gold += 100;
      const spot = world.land.spots.find((s) => !state.buildings[s.id] && s.kind === 'tower')!;
      expect(applyCommand(state, world, { type: 'build', spotId: spot.id, variantId: 'arrowtower' }).ok).toBe(true);
      bought.push(spot.id);
    },
  });

  it('comes as segments with a number missing and the count of loads', () => {
    expect(recorded.games).toHaveLength(2);
    expect(recorded.envelopes.map((e) => e.segment)).toEqual([1, 2, 4, 5]);
    expect(recorded.envelopes.map((e) => e.reloads)).toEqual([0, 0, 1, 1]);
    expect(recorded.envelopes[2].marks[0]).toMatchObject({ kind: 'continued', day: 3 });
  });

  it('is stitched: the nights before and after the load in one row, measured as playGame measured them', () => {
    const r = read(copy(recorded.envelopes));
    expect(r.segments.every((s) => s.ok)).toBe(true);
    expect(r.nights.map((n) => n.record)).toEqual(recorded.nights);
    expect(r.nights.map((n) => n.record.night)).toEqual([1, 2, 3, 4]);
    expect(r.reloads).toBe(1);
    expect(r.scoresMatch).toBe(true);
  }, 120_000);

  it('finds what was bought before the load by setting the two starting states side by side', () => {
    const r = read(copy(recorded.envelopes));
    const day3 = r.days.find((d) => d.day === 3)!;
    expect(day3.reloads).toBe(1);
    expect(day3.beforeReload).toEqual([{ what: 'built', spotId: bought[0], kind: 'tower', variantId: 'arrowtower', level: 1 }]);
    expect(r.days.filter((d) => d.day !== 3).every((d) => d.beforeReload.length === 0 && d.reloads === 0)).toBe(true);
    expect(battleMarkdown(r, null)).toMatch(/До перезагрузки/);
  }, 120_000);
});

describe('the packing of a journal', () => {
  it('turns the king\'s moves into rows and back, and leaves the rest as it is', () => {
    const log: BattleLog = {
      base: recordGame(WORLD, SENSIBLE, 1, { meta: META, limits: { ...LIMITS, nights: 1 } }).envelopes[0].log!.base,
      outcome: { day: 2, phase: 'day', tick: 0, digest: '00000000' },
      entries: [
        { day: 1, phase: 'day', tick: 0, cmd: { type: 'build', spotId: 'T1', variantId: 'arrowtower' } },
        { day: 1, phase: 'day', tick: 3, cmd: { type: 'move', x: 0.5, y: -0.25 } },
        { day: 1, phase: 'night', tick: 9, cmd: { type: 'move', x: 0, y: 0 } },
      ],
    };
    const packed = packLog(log);
    expect(packed.entries.slice(1)).toEqual([[1, 'd', 3, 0.5, -0.25], [1, 'n', 9, 0, 0]]);
    expect(unpackLog(copy(packed))).toEqual(log);
  }, 60_000);
});

/**
 * The game's own records (src/app/replays.ts of the game): segments from nought, the phase of a packed
 * move as 0 or 1, the marks by the segment's own clock and without the night's ends, notes without a
 * journal. Built here from the game's types by hand, round the journals of a bot's battle.
 */
describe('a battle in the envelopes the game sends', () => {
  const APP_KEYS = ['battleId', 'clientId', 'commit', 'content', 'dev', 'device', 'difficulty', 'landId', 'loadout', 'log', 'marks', 'nick', 'nights', 'refused', 'reloads', 'seed', 'segment', 'startedAt', 'v'];
  const recorded = recordGame(WORLD, RECKLESS, 7, { meta: META, loadout: LOADOUT, limits: { ...LIMITS, nights: 5 }, shape: 'app' });
  const ours = recordGame(WORLD, RECKLESS, 7, { meta: META, loadout: LOADOUT, limits: { ...LIMITS, nights: 5 } });
  /** A stretch the player left before nightfall: the journal up to there, sealed where he left. */
  const cutBeforeNight = (env: ReplayEnvelope): ReplayEnvelope => {
    const whole = unpackLog(env.log!);
    const cut: BattleLog = { base: whole.base, entries: whole.entries.slice(0, whole.entries.findIndex((e) => e.cmd.type === 'startNight')), outcome: null };
    sealLog(replay(CONTENT, cut).state, cut);
    return { ...copy(env), log: copy(packLog(cut, true)), partial: true, marks: [{ atMs: 5000, kind: 'left' }], nights: [...cut.base.nightScores] };
  };

  it('is the game\'s shape: the keys, the numbers of the segments, the phase of a move as a number', () => {
    expect(recorded.envelopes.map((e) => e.segment)).toEqual([0, 1, 2, 3, 4]);
    for (const e of recorded.envelopes) {
      expect(Object.keys(e).sort()).toEqual(APP_KEYS);
      const moves = e.log!.entries.filter((x) => Array.isArray(x));
      expect(moves.length).toBeGreaterThan(0);
      expect(moves.every((m) => m[1] === 0 || m[1] === 1)).toBe(true);
      expect(e.marks).toEqual([]);
    }
  });

  it('reads to the same numbers as playGame and as our own shape', () => {
    const r = read(copy(recorded.envelopes));
    expect(r.segments.map((s) => s.ok)).toEqual([true, true, true, true, true]);
    expect(r.nights.map((n) => n.record)).toEqual(recorded.nights);
    const same = read(copy(ours.envelopes));
    expect(r.nights.map(({ pausedSec: _p, fastSec: _f, ...n }) => n)).toEqual(same.nights.map(({ pausedSec: _p, fastSec: _f, ...n }) => n));
    expect(r.days).toEqual(same.days);
    expect(r.scores).toEqual(same.scores);
    // Without marks of the night's ends there is no pause of a night to tell.
    expect(r.nights.every((n) => n.pausedSec === null && n.fastSec === null)).toBe(true);
  }, 120_000);

  it('counts the pause and the pace over the day and its night together, by the segment\'s own clock', () => {
    const envs = copy(recorded.envelopes);
    envs[0].marks = [
      { atMs: 1000, kind: 'paused' }, { atMs: 4000, kind: 'resumed' }, { atMs: 10_000, kind: 'speed', value: 2 }, { atMs: 25_000, kind: 'speed', value: 1 },
      { atMs: 26_000, kind: 'hidden' }, { atMs: 28_500, kind: 'shown' }, { atMs: 30_000, kind: 'speed', value: 2 },
    ];
    envs[1].marks = [{ atMs: 500, kind: 'paused' }, { atMs: 2500, kind: 'resumed' }];
    const r = read(envs);
    expect(r.days[0].clock).toEqual({ pausedSec: 3, fastSec: { x2: 15 }, hiddenSec: 2.5, open: ['x2'] });
    expect(r.days[1].clock).toEqual({ pausedSec: 2, fastSec: {}, hiddenSec: 0, open: [] });
    expect(r.days[2].clock).toBeNull();
    expect(r.nights[0].pausedSec).toBeNull();
    const text = battleMarkdown(r, null, STR);
    expect(text).toContain('Пауза и ускорение за день и ночь (по часам игрока): пауза 3.0 с, ×2 15.0 с, страница скрыта 2.5 с; на последней отметке ещё шло: ×2');
    expect(text).toContain('Пауза и ускорение по ночам не разнесены');
  }, 120_000);

  it('reads a battle with a stretch left and loaded again, a note without a journal, a journal too long, and a surrender', () => {
    const e = recorded.envelopes;
    const plain = read(copy(e));
    expect(plain.days[1].purchases.length).toBeGreaterThan(0);
    const total = e[4].log!.base.nightScores.reduce((a, b) => a + b, 0);
    const battle: ReplayEnvelope[] = [
      copy(e[0]),
      // Day 2: bought, left for the lands before nightfall; then the battle was loaded from the morning's save and the day played again.
      { ...cutBeforeNight(e[1]), segment: 1 },
      { ...copy(e[1]), segment: 2, reloads: 1, marks: [{ atMs: 0, kind: 'continued' }] },
      // Day 3: the page went away — a small note; then loaded and played again.
      { ...copy(e[2]), segment: 3, reloads: 1, log: null, partial: true, refused: [], marks: [{ atMs: 7000, kind: 'left' }] },
      { ...copy(e[2]), segment: 4, reloads: 2, marks: [{ atMs: 0, kind: 'continued' }] },
      // Day 4: the journal was too long to send.
      { ...copy(e[3]), segment: 5, reloads: 2, log: null, truncated: true, refused: [] },
      // Day 5: the player gave the battle up before nightfall.
      { ...cutBeforeNight(e[4]), segment: 6, reloads: 2, partial: undefined, end: { result: 'surrendered', day: 5, total } },
    ];
    const r = read(copy(battle));
    expect(r.segments.map((s) => s.ok)).toEqual([true, true, true, false, true, false, true]);
    expect(r.segments.map((s) => s.absent)).toEqual([undefined, undefined, undefined, 'left', undefined, 'truncated', undefined]);
    expect(r.segments[1].partial).toBe(true);
    // The nights that came with their journals, as playGame measured them; night 4 came without.
    expect(r.nights.map((n) => n.record)).toEqual(recorded.nights.slice(0, 3));
    // The day played twice is told once, and what the load undid is named.
    expect(r.days[1].purchases).toEqual(plain.days[1].purchases);
    expect(r.days[1].undone).toEqual(plain.days[1].purchases);
    expect(r.days[1].goldSpent).toBe(plain.days[1].goldSpent);
    expect(r.days[1].reloads).toBe(1);
    expect(r.days[1].beforeReload).toEqual([]);
    expect(r.days[2].purchases).toEqual(plain.days[2].purchases);
    expect(r.reloads).toBe(2);
    expect(r.result).toBe('surrendered');
    expect(r.score).toBe(total);
    expect(r.scoresMatch).toBe(true);
    const text = battleMarkdown(r, null, STR);
    expect(text).toMatch(/Отрезок 3: журнала нет\*\* — страница ушла/);
    expect(text).toMatch(/Отрезок 5: журнала нет\*\* — он оказался длиннее/);
    expect(text).toMatch(/Отрезок 1 неполный/);
    expect(text).not.toMatch(/отвергнут/);
    expect(text).toContain('Итог: **сдался**');
    expect(text).toContain('Отменено загрузкой');
    expect(battlesTable([r], STR).split('\n')[2]).toContain('без журнала 2');
  }, 120_000);

  it('reads the fuller of two files of one segment: the note of a page that went away, and the journal that came after', () => {
    const e = copy(recorded.envelopes);
    const note: ReplayEnvelope = { ...copy(e[1]), log: null, partial: true, refused: [], marks: [{ atMs: 900, kind: 'left' }] };
    for (const list of [[e[0], note, ...e.slice(1)], [...e, note]]) {
      const r = read(list);
      expect(r.segments.map((s) => s.ok)).toEqual([true, true, true, true, true]);
      expect(r.nights.map((n) => n.record)).toEqual(recorded.nights);
    }
  }, 120_000);

  it('names things as the player sees them when given the game\'s texts, ids of squads and spots in brackets', () => {
    const r = read(copy(recorded.envelopes));
    const text = battleMarkdown(r, null, STR);
    expect(text).toContain('Земля «Зелёный брод» (greenford)');
    for (const perk of ['Ссуда', 'Несокрушимый', 'Армия', 'Каменщики']) expect(text).toContain(perk);
    expect(text).toMatch(/построено [А-Яа-яё ]+ \[[A-Z]+\d\] ур\. 1 \(\d+\)/);
    expect(text).toMatch(/Отряды к ночи: [А-Яа-яё]+ \[B[AI]\d\] ×\d (стоит|за королём)/);
    expect(text).toMatch(/Разведка на ночь: (Западные|Восточные|Северные) ворота: /);
    expect(text).toMatch(/Убийства: .*(Король|\[B[AI]\d\]) \d+/);
    expect(text).toContain('| выстояли |');
    for (const id of ['marauder', 'hound', 'armored', 'held', 'built ', 'squad:', 'gate:', ' hold ']) expect(text).not.toContain(id);
    expect(battlesTable([r], STR).split('\n')[2]).toContain('| Зелёный брод |');
    // Without the texts the report keeps the ids, as before.
    expect(battleMarkdown(r, null)).toContain('| held |');
  }, 120_000);
});

describe('the files of the battles on the disk', () => {
  const root = join('balance', '.out', `test-replays-${process.pid}`);
  const recorded = recordGame(WORLD, SENSIBLE, 5, { meta: META, limits: { ...LIMITS, nights: 3 }, shape: 'app' });
  const other = recordGame(WORLD, SENSIBLE, 6, { meta: { ...META, battleId: 'aaaaaaaa11112222333344445555ffff' }, limits: { ...LIMITS, nights: 1 }, shape: 'app' });
  const put = (date: string, env: ReplayEnvelope): void => {
    const dir = join(root, date, env.battleId);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${String(env.segment).padStart(2, '0')}.json`), JSON.stringify(env));
  };
  beforeAll(() => {
    rmSync(root, { recursive: true, force: true });
    const [a, b, c] = recorded.envelopes;
    put('2026-10-05', a);
    // The page went away during the second stretch before midnight, the player came back and the stretch came whole after it.
    put('2026-10-05', { ...copy(b), log: null, partial: true, refused: [], marks: [{ atMs: 100, kind: 'left' }] });
    put('2026-10-06', b);
    put('2026-10-06', c);
    put('2026-10-06', other.envelopes[0]);
    writeFileSync(join(root, '2026-10-06', 'notes.json'), '{"not": "a record"}');
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('gathers a battle from under two dates, and names what is not a record', () => {
    const { battles, skipped } = battlesIn(root);
    expect(battles.map((b) => b.length).sort()).toEqual([1, 4]);
    expect(skipped).toHaveLength(1);
    expect(skipped[0]).toMatch(/notes\.json: not a replay envelope/);
    const mine = battles.find((b) => b[0].battleId === META.battleId)!;
    const r = read(mine);
    expect(r.segments.map((s) => s.ok)).toEqual([true, true, true]);
    expect(r.nights.map((n) => n.record)).toEqual(recorded.nights);
  }, 120_000);

  it('finds a battle by its id or the first eight characters of it, and by its directory under one of the dates', () => {
    for (const word of [META.battleId, META.battleId.slice(0, 8), join(root, '2026-10-05', META.battleId)]) {
      const { battles } = battlesOf(word, root);
      expect(battles).toHaveLength(1);
      expect(battles[0].map((e) => e.file).sort()).toEqual([
        join(root, '2026-10-05', META.battleId, '00.json'), join(root, '2026-10-05', META.battleId, '01.json'),
        join(root, '2026-10-06', META.battleId, '01.json'), join(root, '2026-10-06', META.battleId, '02.json'),
      ]);
    }
    expect(battlesOf(join(root, '2026-10-06', META.battleId, '02.json'), root).battles[0]).toHaveLength(1);
    expect(() => battlesOf('0000ffff', root)).toThrow(/no battle 0000ffff/);
    expect(() => battlesOf('not-an-id', root)).toThrow(/not a battle's id/);
  });
});
