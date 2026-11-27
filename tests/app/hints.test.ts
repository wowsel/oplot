import { describe, expect, it } from 'vitest';
import { HINTS_SETTING, Hints } from '../../src/app/hints';

const store = () => {
  const kept: Record<string, boolean | number | string> = {};
  let writes = 0;
  return {
    kept,
    get writes() { return writes; },
    setting: (key: string) => kept[key],
    setSetting: (key: string, value: boolean | number | string) => { kept[key] = value; writes += 1; return true; },
  };
};

describe('what a player is told once', () => {
  it('is fresh until seen, and is remembered in the settings for the next visit', () => {
    const s = store();
    const first = new Hints(s, { enabled: true, write: true });
    expect(first.fresh('enemy.hound')).toBe(true);
    first.seen('enemy.hound', 'scout');
    expect(first.fresh('enemy.hound')).toBe(false);
    expect(first.fresh('enemy.ram')).toBe(true);
    expect(s.kept[HINTS_SETTING]).toBe('enemy.hound,scout');
    // Another visit: the same storage, a new object.
    const next = new Hints(s, { enabled: true, write: true });
    expect(next.fresh('scout')).toBe(false);
    expect(next.fresh('enemy.ram')).toBe(true);
    next.seen('enemy.ram');
    expect(s.kept[HINTS_SETTING]).toBe('enemy.hound,scout,enemy.ram');
  });

  it('writes nothing when there is nothing new to write', () => {
    const s = store();
    const h = new Hints(s, { enabled: true, write: true });
    h.seen('scout');
    h.seen('scout');
    expect(s.writes).toBe(1);
  });

  it('on a page that must not write remembers for the visit only', () => {
    const s = store();
    const h = new Hints(s, { enabled: true, write: false });
    h.seen('scout');
    expect(h.fresh('scout')).toBe(false);
    expect(s.writes).toBe(0);
    expect(new Hints(s, { enabled: true, write: false }).fresh('scout')).toBe(true);
  });

  it('on a page that gives no hints nothing is fresh, and nothing is spent', () => {
    const s = store();
    const h = new Hints(s, { enabled: false, write: true });
    expect(h.fresh('scout')).toBe(false);
    h.seen('scout');
    expect(s.writes).toBe(0);
  });

  it('reads a setting of another shape as nothing seen', () => {
    const s = store();
    s.kept[HINTS_SETTING] = true;
    expect(new Hints(s, { enabled: true, write: true }).fresh('scout')).toBe(true);
  });
});
