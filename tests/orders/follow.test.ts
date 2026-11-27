import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import { KING_ID, createGame, createWorld, damageUnit, issue, replay, sealLog, startLog, step, type Command } from '../../src/sim';
import { WORLD, at, battle, build, emptyNight, foe, king, nightWith, order, post, put, refused, run, squad } from '../squads/helpers';

describe('an order to follow the king', () => {
  it('ties the squad\'s post to the king: it is 1.3 cells south of him, wherever he goes', () => {
    const s = battle();
    build(s, ['BI1:spearmen']);
    put(s, 9.5, 4.5);
    s.events = [];
    order(s, { type: 'squadFollow', squads: ['BI1'] });
    expect(s.squads.BI1).toEqual({ post: { x: 9.5, y: 5.8 }, mode: 'follow' });
    expect(s.events).toEqual([{ type: 'squadOrdered', spotId: 'BI1', mode: 'follow', x: 9.5, y: 5.8 }]);
    order(s, { type: 'move', x: 1, y: 0 });
    run(s, 1);
    order(s, { type: 'move', x: 0, y: 0 });
    expect(king(s).x).toBeCloseTo(9.5 + 3.4);
    expect(s.squads.BI1.post.x).toBeCloseTo(king(s).x);
    expect(s.squads.BI1.post.y).toBeCloseTo(5.8);
    run(s, 6);
    const centre = squad(s, 'BI1').reduce((sum, u) => ({ x: sum.x + u.x / 4, y: sum.y + u.y / 4 }), { x: 0, y: 0 });
    expect(centre.x).toBeCloseTo(king(s).x, 1);
    expect(centre.y).toBeCloseTo(5.8, 1);
  });

  it('gives each following squad a side of the king, in the order of their barracks on the land', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'BA2:bowmen', 'BI2:shieldbearers']);
    put(s, 9.5, 11.5);
    order(s, { type: 'squadFollow', squads: ['BI2', 'BI1', 'BA2'] });
    // The land lists BA2, then BI1, then BI2.
    expect([s.squads.BA2.post, s.squads.BI1.post, s.squads.BI2.post]).toEqual([{ x: 9.5, y: 12.8 }, { x: 9.5, y: 10.2 }, { x: 11.2, y: 11.5 }]);
  });

  it('takes another side of the king where its own is water, a rock, or across a hedge from him', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'BA2:bowmen', 'BI2:shieldbearers']);
    put(s, 9.5, 13.2);                                    // the water begins at y = 14
    order(s, { type: 'squadFollow', squads: ['BI1'] });
    expect(s.squads.BI1.post.x).toBe(9.5);
    expect(s.squads.BI1.post.y).toBeCloseTo(11.9);        // north of him instead of south
    put(s, 8.5, 2.8);                                     // in the north field; the hedge is the row y = 3
    run(s, 1 / 30);
    expect(s.squads.BI1.post.y).toBeCloseTo(1.5);         // not (8.5, 4.1), which is in the yard
    // With rocks and a barracks around him, every squad still finds a side it can walk to.
    put(s, 6.5, 10.5);
    order(s, { type: 'squadFollow', squads: ['BA2', 'BI2'] });
    for (const id of ['BA2', 'BI1', 'BI2']) expect(s.squads[id].post.x, id).toBeLessThan(7);
  });

  it('defends itself on the way: a soldier left far behind the king strikes the enemy right beside it', () => {
    const s = nightWith(['BI1:spearmen']);
    put(s, 4.5, 7.2);
    king(s).cooldown = 100000;
    order(s, { type: 'squadFollow', squads: ['BI1'] });
    put(s, 12.5, 11.5);                                   // the king is eight cells away at once
    const m = post(s, 'ram', 4.5, 9.9);                   // a cell from the squad, far from the king
    m.cooldown = 100000;
    run(s, 0.5);
    expect(squad(s, 'BI1').some((u) => u.soldier!.targetUnit === m.id)).toBe(true);
    const far = post(s, 'ram', 4.5, 5.0);                 // three cells from the squad: not its business
    far.cooldown = 100000;
    m.hp = 0;
    run(s, 0.5);
    expect(squad(s, 'BI1').every((u) => u.soldier!.targetUnit === null)).toBe(true);
  });

  it('measures the leash from the king: the squad goes for an enemy near him, far from its barracks', () => {
    const s = nightWith(['BI1:spearmen']);
    put(s, 9.5, 11.5);
    king(s).cooldown = 100000;
    order(s, { type: 'squadFollow', squads: ['BI1'] });
    run(s, 9);
    const m = post(s, 'ram', 9.5, 10.0);
    m.cooldown = 100000;
    run(s, 1);
    expect(squad(s, 'BI1').some((u) => u.soldier!.targetUnit === m.id)).toBe(true);
  });

  it('holds where it is while the king is down, and comes to him when he is back', () => {
    const s = nightWith(['BI1:spearmen']);
    put(s, 4.5, 11.5);
    order(s, { type: 'squadFollow', squads: ['BI1'] });
    run(s, 3);
    const held = { ...s.squads.BI1.post };
    damageUnit(s, WORLD, KING_ID, 1000, 'normal', { via: 'effect' });
    run(s, 5);
    expect(s.king.onField).toBe(false);
    expect(s.squads.BI1).toEqual({ post: held, mode: 'follow' });
    run(s, 6);                                            // he returns after ten seconds, at his starting point
    expect(s.king.onField).toBe(true);
    expect(s.squads.BI1.post).toEqual({ x: 13, y: 10.8 });
  });

  it('ends with an order to hold or to go home', () => {
    const s = battle();
    build(s, ['BI1:spearmen']);
    order(s, { type: 'squadFollow', squads: ['BI1'] });
    order(s, { type: 'squadHold', squads: ['BI1'], x: 9.5, y: 9.5 });
    put(s, 20.5, 9.5);
    run(s, 1);
    expect(s.squads.BI1).toEqual({ post: { x: 9.5, y: 9.5 }, mode: 'hold' });
    order(s, { type: 'squadFollow', squads: ['BI1'] });
    order(s, { type: 'squadHome', squads: ['BI1'] });
    run(s, 1);
    expect(s.squads.BI1).toEqual({ post: { x: 4.5, y: 8.5 }, mode: 'hold' });
  });

  it('lasts through the morning: the fallen come back beside the king', () => {
    const s = battle();
    build(s, ['BI1:spearmen']);
    order(s, { type: 'squadFollow', squads: ['BI1'] });
    emptyNight(s);
    put(s, 16.5, 9.5);
    run(s, 1 / 30);
    expect(s.squads.BI1.post).toEqual({ x: 16.5, y: 10.8 });
    // The king falls as well: the morning finds him at his starting point, and the squad with him.
    for (const u of squad(s, 'BI1')) u.hp = 0;
    damageUnit(s, WORLD, KING_ID, 1000, 'normal', { via: 'effect' });
    s.spawns = [];
    foe(s, 'marauder', 'east', 1).hp = 0;
    run(s, 1 / 30);
    expect(s).toMatchObject({ phase: 'day', day: 2 });
    expect(s.squads.BI1).toEqual({ post: { x: 13, y: 10.8 }, mode: 'follow' });
    expect(squad(s, 'BI1').map(at)[0]).toEqual([12.65, 10.45]);
  });

  it('is refused like the other orders: for squads that do not exist, and once the battle is over', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'T1:arrowtower']);
    const before = JSON.stringify(s);
    for (const squads of [['BI2'], ['T1'], [], ['BI1', 'BI1']]) refused(s, { type: 'squadFollow', squads }, 'unknown-squad');
    expect(JSON.stringify(s)).toBe(before);
    s.phase = 'won';
    refused(s, { type: 'squadFollow', squads: ['BI1'] }, 'wrong-phase');
  });

  it('is refused in a game without a king', () => {
    const world = createWorld({ ...CONTENT, king: null }, 'greenford');
    const s = createGame(world, { seed: 1 });
    s.gold = 999;
    build(s, ['BI1:spearmen'], 1, world);
    refused(s, { type: 'squadFollow', squads: ['BI1'] }, 'king-down', world);
    order(s, { type: 'squadHold', squads: ['BI1'], x: 9.5, y: 9.5 }, world);
  });
});

describe('orders in the journal', () => {
  it('are written down and play back to the same battle', () => {
    const s = battle();
    const log = startLog(s);
    const give = (cmd: Command) => expect(issue(s, WORLD, log, cmd)).toEqual({ ok: true });
    give({ type: 'build', spotId: 'BI1', variantId: 'spearmen' });
    give({ type: 'build', spotId: 'BA2', variantId: 'bowmen' });
    // The journal keeps its own copy: the list the order was given with may change afterwards.
    const chosen = ['BI1', 'BA2'];
    give({ type: 'squadHold', squads: chosen, x: 5.5, y: 7.5 });
    chosen.length = 0;
    for (let i = 0; i < 60; i += 1) step(s, WORLD);
    give({ type: 'squadFollow', squads: ['BA2'] });
    give({ type: 'startNight' });
    for (let i = 0; i < 200; i += 1) step(s, WORLD);
    give({ type: 'squadHome', squads: ['BI1'] });
    give({ type: 'move', x: -1, y: 0 });
    for (let i = 0; i < 200; i += 1) step(s, WORLD);
    sealLog(s, log);
    expect(log.entries.map((e) => e.cmd.type)).toEqual(['build', 'build', 'squadHold', 'squadFollow', 'startNight', 'squadHome', 'move']);
    expect(replay(CONTENT, JSON.parse(JSON.stringify(log))).state).toEqual(s);
  });
});
