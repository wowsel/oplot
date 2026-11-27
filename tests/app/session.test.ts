import { describe, expect, it } from 'vitest';
import { BattleSession } from '../../src/app/session';
import { Store } from '../../src/app/store';
import { CONTENT } from '../../src/content';
import { KING_ID, replay, type GameEvent } from '../../src/sim';

const start = () => new BattleSession(CONTENT, 'greenford', 7);

/** Plays until the phase changes or the battle ends. */
function playOut(s: BattleSession, limit = 60_000): void {
  const phase = s.state.phase;
  const day = s.state.day;
  for (let i = 0; i < limit && !s.over && s.state.phase === phase && s.state.day === day; i += 1) s.tick();
}

describe('a battle session', () => {
  it('starts a battle on day 1 with the king on the field', () => {
    const s = start();
    expect(s.state.phase).toBe('day');
    expect(s.state.day).toBe(1);
    expect(s.state.gold).toBe(CONTENT.economy.startGold);
    expect(s.state.units.some((u) => u.id === KING_ID)).toBe(true);
    expect(s.over).toBe(false);
  });

  it('passes commands on, hands out what happened, and writes accepted commands down', () => {
    const s = start();
    const seen: GameEvent[] = [];
    s.onEvents((events) => seen.push(...events));
    expect(s.dispatch({ type: 'build', spotId: 'T1', variantId: 'arrowtower' })).toEqual({ ok: true });
    expect(seen).toEqual([{ type: 'built', spotId: 'T1' }]);
    expect(s.log.entries).toHaveLength(1);
    // The events are handed out once.
    expect(s.state.events).toEqual([]);
  });

  it('leaves a refused command out of the journal and tells no one', () => {
    const s = start();
    const seen: GameEvent[] = [];
    s.onEvents((events) => seen.push(...events));
    expect(s.dispatch({ type: 'build', spotId: 'T1', variantId: 'no-such' })).toEqual({ ok: false, reason: 'unknown-variant' });
    expect(s.dispatch({ type: 'ability' })).toEqual({ ok: false, reason: 'wrong-phase' });
    expect(seen).toEqual([]);
    expect(s.log.entries).toHaveLength(0);
  });

  it('stops telling a listener that has left', () => {
    const s = start();
    let calls = 0;
    const stop = s.onEvents(() => { calls += 1; });
    s.dispatch({ type: 'build', spotId: 'T1', variantId: 'arrowtower' });
    stop();
    s.dispatch({ type: 'build', spotId: 'T2', variantId: 'arrowtower' });
    expect(calls).toBe(1);
  });

  it('remembers where everyone stood before the step, by id', () => {
    const s = start();
    const king = s.state.units.find((u) => u.id === KING_ID)!;
    const from = { x: king.x, y: king.y };
    s.dispatch({ type: 'move', x: 1, y: 0 });
    s.tick();
    expect(s.prev.units.get(KING_ID)).toEqual(from);
    expect(king.x).toBeGreaterThan(from.x);
    const mid = { x: king.x, y: king.y };
    s.tick();
    expect(s.prev.units.get(KING_ID)).toEqual(mid);
  });

  it('forgets the old places when a night starts: enemies are numbered from 1 again', () => {
    const s = start();
    s.tick();
    expect(s.prev.units.size).toBeGreaterThan(0);
    s.dispatch({ type: 'startNight' });
    expect(s.prev.units.size).toBe(0);
    expect(s.prev.projectiles.size).toBe(0);
  });

  it('never keeps a place for someone who was not on the field before the step', () => {
    const s = start();
    s.dispatch({ type: 'startNight' });
    let newcomers = 0;
    let known = new Set(s.state.units.map((u) => u.id));
    for (let i = 0; i < 400 && s.state.phase === 'night'; i += 1) {
      s.tick();
      for (const u of s.state.units) {
        if (known.has(u.id)) continue;
        newcomers += 1;
        expect(s.prev.units.has(u.id)).toBe(false);
      }
      known = new Set(s.state.units.map((u) => u.id));
    }
    expect(newcomers).toBeGreaterThan(0);
  });

  it('asks for a save after what the player paid for and in the morning, always by day, never for a move', () => {
    const s = start();
    const moments: string[] = [];
    s.onSaveMoment = (session) => moments.push(`${session.state.phase} ${session.state.day}`);
    s.dispatch({ type: 'move', x: 1, y: 0 });
    s.tick();
    s.dispatch({ type: 'move', x: 0, y: 0 });
    expect(moments).toEqual([]);
    s.dispatch({ type: 'build', spotId: 'BI1', variantId: 'spearmen' });
    expect(moments).toEqual(['day 1']);
    s.dispatch({ type: 'squadHold', squads: ['BI1'], x: 5.5, y: 7.5 });
    expect(moments).toEqual(['day 1', 'day 1']);
    s.dispatch({ type: 'startNight' });
    // An order by night changes what a save would hold, but a night is not saved.
    s.dispatch({ type: 'squadHold', squads: ['BI1'], x: 4.5, y: 7.5 });
    expect(moments).toEqual(['day 1', 'day 1']);
    playOut(s);
    expect(s.state.phase).toBe('day');
    expect(moments).toEqual(['day 1', 'day 1', 'day 2']);
  });

  it('starts a new journal every morning and keeps the closed one, which plays back to the same morning', () => {
    const s = start();
    s.dispatch({ type: 'build', spotId: 'BI1', variantId: 'spearmen' });
    const first = s.log;
    s.dispatch({ type: 'startNight' });
    playOut(s);
    expect(s.state.day).toBe(2);
    expect(s.sealed).toBe(first);
    expect(s.log).not.toBe(first);
    expect(s.log.entries).toEqual([]);
    expect(first.outcome).toMatchObject({ day: 2, phase: 'day' });
    const again = replay(CONTENT, first);
    expect(again.state.gold).toBe(s.state.gold);
    expect(again.state.day).toBe(2);
  });

  it('plays a battle with nothing built to its end, tells of the end once, and stands still after it', () => {
    const s = start();
    let ends = 0;
    s.onEnd = () => { ends += 1; };
    const saved: string[] = [];
    s.onSaveMoment = (session) => saved.push(session.state.phase);
    for (let i = 0; i < 400_000 && !s.over; i += 1) {
      if (s.state.phase === 'day') s.dispatch({ type: 'startNight' });
      s.tick();
    }
    expect(s.over).toBe(true);
    expect(ends).toBe(1);
    expect(saved.every((p) => p === 'day')).toBe(true);
    const tick = s.state.tick;
    s.tick();
    expect(s.state.tick).toBe(tick);
    expect(ends).toBe(1);
  });
});

describe('the store of the interface', () => {
  it('tells its listeners when something changes, and only then', () => {
    const store = new Store();
    let calls = 0;
    const stop = store.subscribe(() => { calls += 1; });
    store.set({ card: 'T1' });
    expect(calls).toBe(1);
    expect(store.state.card).toBe('T1');
    store.set({ card: 'T1' });
    expect(calls).toBe(1);
    store.set({ card: null, paused: true });
    expect(calls).toBe(2);
    store.bump();
    expect(calls).toBe(3);
    expect(store.version).toBe(3);
    stop();
    store.bump();
    expect(calls).toBe(3);
  });

  it('goes back to the beginning for a new battle', () => {
    const store = new Store();
    store.set({ card: 'T1', paused: true, selection: ['BI1'] });
    store.reset();
    expect(store.state).toMatchObject({ card: null, paused: false, selection: [], toast: null, morning: null });
  });
});

describe('the loadout of a session', () => {
  const perk = Object.keys(CONTENT.mods)[0];
  it('is empty when none is given, as before there were loadouts', () => {
    expect(start().state.loadout).toEqual({ perks: [], mutations: [] });
  });
  it('is the one given to a new battle', () => {
    expect(new BattleSession(CONTENT, 'greenford', 7, undefined, { perks: [perk], mutations: [] }).state.loadout).toEqual({ perks: [perk], mutations: [] });
  });
  it('is the loaded state\'s own when a state is loaded', () => {
    const loaded = new BattleSession(CONTENT, 'greenford', 7, undefined, { perks: [perk], mutations: [] }).state;
    expect(new BattleSession(CONTENT, 'greenford', 7, loaded, { perks: [], mutations: [] }).state.loadout).toEqual({ perks: [perk], mutations: [] });
  });
  it('a loadout the game refuses is not swallowed', () => {
    expect(() => new BattleSession(CONTENT, 'greenford', 7, undefined, { perks: ['nope'], mutations: [] })).toThrow();
  });
});
