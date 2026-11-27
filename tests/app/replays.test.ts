/** Plan 24: the record of a battle for the author — the envelope, the stretches, the queue. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { replay, type BattleLog } from '../../src/sim';
import { BattleSession } from '../../src/app/session';
import { GameStorage } from '../../src/app/storage';
import {
  QUEUE_KEY, QUEUE_LIMIT, ReplayOutbox, ReplayRecorder, contentPrint, fateOf, packLog, readStoredReplay, unpackLog,
  type ReplayEnvelope, type Sent,
} from '../../src/app/replays';
import { createGame, createWorld, fromSave, toSave } from '../../src/sim';
import { contentPrint as proofPrint } from '../proof/trace';

const memory = () => {
  const cells = new Map<string, string>();
  return { cells, getItem: (k: string) => cells.get(k) ?? null, setItem: (k: string, v: string) => { cells.set(k, v); }, removeItem: (k: string) => { cells.delete(k); } };
};

function rig(fates: Sent[] = [], on = () => true) {
  const store = memory();
  const sent: ReplayEnvelope[] = [];
  const notes: ReplayEnvelope[] = [];
  let t = 1_000_000;
  const timers: (() => void)[] = [];
  const outbox = new ReplayOutbox(store, async (body, keepalive) => {
    if (keepalive) { notes.push(JSON.parse(body) as ReplayEnvelope); return 'ok'; }
    const fate = fates.shift() ?? 'ok';
    if (fate === 'ok') sent.push(JSON.parse(body) as ReplayEnvelope);
    return fate;
  }, () => t, (fn) => { timers.push(fn); return 0 as unknown as ReturnType<typeof setTimeout>; });
  const recorder = new ReplayRecorder({ outbox, commit: 'abc1234', enabled: on, nick: () => '  Алёша  ', device: () => ({ w: 800, h: 400, touch: false }), now: () => t });
  return { store, sent, notes, outbox, recorder, timers, pass: (ms: number) => { t += ms; } };
}

/** A battle with a full purse and a defence built: it lives through its first nights. The purse is in the journal's base. */
function strong(seed: number, perks: string[] = []): BattleSession {
  const world = createWorld(CONTENT, 'greenford');
  const state = createGame(world, { seed, loadout: { perks, mutations: [] } });
  state.gold = 400;
  const s = new BattleSession(CONTENT, 'greenford', seed, state);
  for (const [spotId, variantId] of [['T1', 'arrowtower'], ['T2', 'arrowtower'], ['T3', 'arrowtower'], ['T4', 'arrowtower'], ['BI1', 'spearmen'], ['BI2', 'shieldbearers'], ['BA1', 'bowmen'], ['BA2', 'bowmen']]) {
    s.dispatch({ type: 'build', spotId, variantId });
  }
  return s;
}

const settle = () => new Promise((r) => setTimeout(r, 0));
/** Plays the night out with the king walking about, to the morning or the end. */
function night(s: BattleSession): void {
  s.dispatch({ type: 'startNight' });
  for (let i = 0; i < 200_000 && s.state.phase === 'night'; i += 1) {
    if (i % 40 === 0) s.dispatch({ type: 'move', x: Math.cos(i / 90), y: Math.sin(i / 90) });
    s.tick();
  }
}

describe('the record of a battle', () => {
  it('counts the content as the proof does', () => {
    expect(contentPrint(CONTENT)).toBe(proofPrint(CONTENT));
  });

  it('writes the king\'s walk short and reads it back the same', () => {
    const s = strong(5);
    s.log.entries.length = 0;
    s.dispatch({ type: 'move', x: 0.123456789, y: -1 });
    s.dispatch({ type: 'build', spotId: 'W1', variantId: 'wall' });
    night(s);
    const log = s.sealed!;
    const packed = packLog(log);
    expect(Array.isArray(packed.entries[0])).toBe(true);
    expect(Array.isArray(packed.entries[1])).toBe(false);
    expect(unpackLog(JSON.parse(JSON.stringify(packed)) as typeof packed)).toEqual(JSON.parse(JSON.stringify(log)) as BattleLog);
  });

  it('sends a stretch every morning; each plays back to its digest; the scores are the battle\'s', async () => {
    const r = rig();
    const s = strong(11, ['loan']);
    r.recorder.begin(s, () => false, null);
    s.dispatch({ type: 'build', spotId: 'W1', variantId: 'wall' });
    expect(s.dispatch({ type: 'build', spotId: 'W1', variantId: 'wall' }).ok).toBe(false);
    r.recorder.mark('paused');
    r.pass(700);
    r.recorder.mark('resumed');
    night(s);
    await settle();
    night(s);
    await settle();
    expect(r.sent.map((e) => e.segment)).toEqual([0, 1]);
    const [first, second] = r.sent;
    expect(first).toMatchObject({ v: 1, commit: 'abc1234', landId: 'greenford', seed: 11, difficulty: 'normal', dev: false, reloads: 0, nick: 'Алёша', device: { w: 800, h: 400, touch: false } });
    expect(first.battleId).toMatch(/^[0-9a-f]{32}$/);
    expect(first.clientId).toMatch(/^[0-9a-f]{32}$/);
    expect(second.battleId).toBe(first.battleId);
    expect(first.loadout.perks).toEqual(['loan']);
    expect(first.refused).toHaveLength(1);
    expect(first.refused[0].cmd).toEqual({ type: 'build', spotId: 'W1', variantId: 'wall' });
    expect(first.marks.map((m) => m.kind)).toEqual(['paused', 'resumed', 'nightStart', 'nightEnd']);
    expect(first.marks.slice(2)).toEqual([{ atMs: 700, kind: 'nightStart', day: 1 }, { atMs: 700, kind: 'nightEnd', day: 1 }]);
    expect(first.marks[1].atMs - first.marks[0].atMs).toBe(700);
    expect(second.marks).toEqual([{ atMs: 0, kind: 'nightStart', day: 2 }, { atMs: 0, kind: 'nightEnd', day: 2 }]);
    expect(second.nights).toEqual(s.state.nightScores);
    for (const e of r.sent) {
      const played = replay(CONTENT, unpackLog(e.log!));
      expect(played.state.nightScores).toEqual(e.nights);
    }
    expect(r.recorder.stored).toMatchObject({ battleId: first.battleId, segment: 2, reloads: 0 });
  });

  it('goes on after a load as a new stretch of the same battle, and closes with the end', async () => {
    const r = rig();
    const s = strong(3);
    r.recorder.begin(s, () => false, null);
    night(s);
    await settle();
    // The player leaves by day: what there is of the stretch goes, marked as not whole.
    s.dispatch({ type: 'build', spotId: 'W2', variantId: 'wall' });
    const kept = readStoredReplay(JSON.parse(JSON.stringify(r.recorder.stored)));
    r.recorder.left(false);
    await settle();
    expect(r.sent[1]).toMatchObject({ segment: 1, partial: true });
    expect(r.sent[1].marks.at(-1)!.kind).toBe('left');
    replay(CONTENT, unpackLog(r.sent[1].log!));
    expect(r.recorder.stored).toBeNull();

    const loaded = fromSave(JSON.parse(JSON.stringify(toSave(s.state, s.world))), CONTENT)!;
    const again = new BattleSession(CONTENT, 'greenford', 0, loaded);
    r.recorder.begin(again, () => false, kept);
    for (let i = 0; i < 12 && !again.over; i += 1) { night(again); await settle(); }
    expect(again.over).toBe(true);
    const last = r.sent.at(-1)!;
    expect(r.sent[2]).toMatchObject({ segment: 2, reloads: 1, battleId: r.sent[0].battleId });
    expect(r.sent[2].marks[0]).toEqual({ atMs: 0, kind: 'continued' });
    expect(last.end).toEqual({ result: again.state.phase, day: again.state.day, total: again.state.nightScores.reduce((a, b) => a + b, 0) });
    expect(last.nights).toEqual(again.state.nightScores);
    // A night the castle fell in is closed all the same; a stretch left by day has no night in it.
    if (again.state.phase === 'lost') expect(last.marks.filter((m) => m.kind === 'nightStart' || m.kind === 'nightEnd').map((m) => [m.kind, m.day])).toEqual([['nightStart', again.state.day], ['nightEnd', again.state.day]]);
    expect(r.sent[1].marks.some((m) => m.kind === 'nightStart' || m.kind === 'nightEnd')).toBe(false);
    for (const e of r.sent.slice(2)) replay(CONTENT, unpackLog(e.log!));
    // Nothing more after the end.
    const n = r.sent.length;
    r.recorder.left(false);
    r.recorder.pageHidden();
    await settle();
    expect(r.sent).toHaveLength(n);
    expect(r.notes).toHaveLength(0);
  });

  it('sends nothing when switched off, and a small note when the page goes away', async () => {
    let on = false;
    const r = rig([], () => on);
    const s = strong(3);
    r.recorder.begin(s, () => true, null);
    night(s);
    r.recorder.pageHidden();
    await settle();
    expect(r.sent).toHaveLength(0);
    expect(r.notes).toHaveLength(0);
    expect(r.outbox.waiting).toBe(0);
    on = true;
    r.recorder.pageHidden();
    expect(r.notes).toHaveLength(1);
    expect(r.notes[0]).toMatchObject({ log: null, partial: true, segment: 1, dev: true });
    expect(JSON.stringify(r.notes[0]).length).toBeLessThan(4000);
  });

  it('reads what is kept with a save, and nothing else', () => {
    expect(readStoredReplay({ battleId: 'ab'.repeat(16), segment: 2, reloads: 1, startedAt: 'x' })).toEqual({ battleId: 'ab'.repeat(16), segment: 2, reloads: 1, startedAt: 'x' });
    for (const bad of [null, 5, {}, { battleId: '../x', segment: 0, reloads: 0 }, { battleId: 'ab'.repeat(16), segment: -1, reloads: 0 }, { battleId: 'ab'.repeat(16), segment: 0 }]) {
      expect(readStoredReplay(bad)).toBeNull();
    }
    // The storage of the game keeps it with the battle, under the same version.
    const store = memory();
    const g = new GameStorage(store);
    const s = new BattleSession(CONTENT, 'greenford', 3);
    g.saveBattle(toSave(s.state, s.world), false, undefined, { battleId: 'ab'.repeat(16), segment: 4, reloads: 2, startedAt: 't' });
    const back = g.loadBattle(CONTENT);
    expect(back.kind === 'ok' && back.replay).toEqual({ battleId: 'ab'.repeat(16), segment: 4, reloads: 2, startedAt: 't' });
    g.saveBattle(toSave(s.state, s.world), false);
    const plain = g.loadBattle(CONTENT);
    expect(plain.kind === 'ok' && plain.replay).toBeNull();
  });
});

describe('the queue of records', () => {
  it('reads an answer as a fate', () => {
    expect([200, 204].map(fateOf)).toEqual(['ok', 'ok']);
    expect([400, 413, 415].map(fateOf)).toEqual(['drop', 'drop', 'drop']);
    expect([401, 403, 407, 404, 429, 500, 502, 503, 507].map(fateOf).every((f) => f === 'later')).toBe(true);
  });

  it('keeps what was not taken, waits, tries once by itself and then with the next record', async () => {
    const r = rig(['later', 'later', 'later']);
    r.outbox.add('{"n":1}');
    await settle();
    expect(r.outbox.waiting).toBe(1);
    expect(JSON.parse(r.store.cells.get(QUEUE_KEY)!).queue).toEqual(['{"n":1}']);
    expect(r.timers).toHaveLength(1);
    // Too soon: nothing is tried.
    r.outbox.add('{"n":2}');
    await settle();
    expect(r.outbox.waiting).toBe(2);
    r.pass(20_000);
    r.timers[0]();
    await settle();
    // The second failure sets no timer of its own.
    expect(r.timers).toHaveLength(1);
    r.pass(30_000);
    await r.outbox.flush();
    expect(r.outbox.waiting).toBe(2);
    r.pass(70_000);
    await r.outbox.flush();
    expect(r.outbox.waiting).toBe(2);
    r.pass(400_000);
    await r.outbox.flush();
    expect(r.outbox.waiting).toBe(0);
    expect(r.sent).toEqual([{ n: 1 }, { n: 2 }]);
  });

  it('drops what the receiver will never take, and goes on with the rest', async () => {
    const r = rig(['drop']);
    r.outbox.add('{"n":1}');
    r.outbox.add('{"n":2}');
    await settle();
    await r.outbox.flush();
    expect(r.outbox.waiting).toBe(0);
    expect(r.sent).toEqual([{ n: 2 }]);
  });

  it('lets the oldest go when there is too much, keeps its number between visits, and lives without a storage', async () => {
    const r = rig(['later']);
    const big = JSON.stringify({ x: 'y'.repeat(QUEUE_LIMIT * 0.6) });
    r.outbox.add(big);
    await settle();
    r.outbox.add(big);
    r.outbox.add('{"n":3}');
    expect(r.outbox.waiting).toBe(2);
    const id = r.outbox.clientId;
    expect(new ReplayOutbox(r.store, async () => 'later').clientId).toBe(id);

    const broken = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('full'); }, removeItem: () => {} };
    const sent: string[] = [];
    const lone = new ReplayOutbox(broken, async (b) => { sent.push(b); return 'ok'; });
    expect(lone.clientId).toMatch(/^[0-9a-f]{32}$/);
    lone.add('{"n":1}');
    await settle();
    expect(sent).toEqual(['{"n":1}']);
    const none = new ReplayOutbox(null, async () => { throw new Error('the network is gone'); });
    none.add('{"n":1}');
    none.note('{"n":2}');
    await settle();
    expect(none.waiting).toBe(1);
  });
});

describe('the marks of a night', () => {
  it('close a night the player left in the middle of, and write the pace between them', async () => {
    const r = rig();
    const s = strong(4);
    r.recorder.begin(s, () => false, null);
    s.dispatch({ type: 'startNight' });
    r.pass(300);
    r.recorder.mark('speed', 2);
    r.pass(500);
    r.recorder.mark('hidden');
    r.recorder.left(false);
    await settle();
    expect(r.sent[0].marks).toEqual([
      { atMs: 0, kind: 'nightStart', day: 1 }, { atMs: 300, kind: 'speed', value: 2 }, { atMs: 800, kind: 'hidden' },
      { atMs: 800, kind: 'left' }, { atMs: 800, kind: 'nightEnd', day: 1 },
    ]);
  });
});
