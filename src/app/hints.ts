/**
 * What a player is told once: a new kind of enemy, the scouts' list, the first sight of the perks.
 * Remembered in the settings, as one line of names. A page that gives no hints says of every hint
 * that it has been seen; a page that must not write (the developer's) remembers for the visit only.
 */
export const HINTS_SETTING = 'hintsSeen';

export interface HintsStore {
  setting(key: string): boolean | number | string | undefined;
  setSetting(key: string, value: boolean | number | string): unknown;
}

export class Hints {
  private readonly here = new Set<string>();

  constructor(private readonly store: HintsStore, private readonly opts: { enabled: boolean; write: boolean }) {}

  private stored(): string[] {
    const said = this.store.setting(HINTS_SETTING);
    return typeof said === 'string' && said !== '' ? said.split(',') : [];
  }

  /** Whether the hint is still to be given. */
  fresh(id: string): boolean {
    return this.opts.enabled && !this.here.has(id) && !this.stored().includes(id);
  }

  /** The hint has been given: it is not given again. */
  seen(...ids: string[]): void {
    const news = ids.filter((id) => this.fresh(id));
    if (news.length === 0) return;
    for (const id of news) this.here.add(id);
    if (this.opts.write) this.store.setSetting(HINTS_SETTING, [...new Set([...this.stored(), ...news])].join(','));
  }
}
