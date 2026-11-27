/**
 * Which music plays, decided every frame from where the game is: the screen of lands, the day, the
 * night, the end of a battle. Not from events: a battle played on unseen, or loaded from a save,
 * sends none, and the music must still be right.
 */

export interface MusicMoment {
  screen: 'lands' | 'battle';
  phase: 'day' | 'night' | 'won' | 'lost';
  day: number;
  /** The land of the battle: where the sounds have a theme of the land's own (`day.<land>`), it is the one played. */
  landId?: string;
}

export interface MusicChoice {
  /** The theme, or null for none: the sounds of the place go on alone. */
  theme: string | null;
  /** The sounds of the place under the music: wind and birds by day, crickets and fire by night. */
  ambience: string | null;
}

/** From this night on the nights have their own, harder theme. */
export const LATE_NIGHT = 6;
/** The day theme is played this many times through on one day; then the day is left to its own sounds. */
export const DAY_PLAYS = 2;

export class MusicDirector {
  private lastPhase: MusicMoment['phase'] | null = null;
  private dawnDue = false;
  private dayPlays = 0;

  update(m: MusicMoment): MusicChoice {
    if (m.screen === 'lands') {
      this.lastPhase = null;
      this.dawnDue = false;
      return { theme: 'title', ambience: null };
    }
    if (m.phase === 'day' && this.lastPhase !== 'day') {
      // A new day: after a night it opens with the dawn.
      this.dawnDue = this.lastPhase === 'night';
      this.dayPlays = 0;
    }
    if (m.phase !== 'day') this.dawnDue = false;
    this.lastPhase = m.phase;
    switch (m.phase) {
      case 'won':
        return { theme: 'victory', ambience: null };
      case 'lost':
        return { theme: 'defeat', ambience: null };
      case 'night':
        return { theme: m.day >= LATE_NIGHT ? 'night.late' : 'night', ambience: 'ambience.night' };
      case 'day':
        return {
          theme: this.dawnDue ? 'dawn' : this.dayPlays >= DAY_PLAYS ? null : 'day',
          ambience: 'ambience.day',
        };
    }
  }

  /** A theme has played through: a theme that does not loop has ended, a loop has gone round once. */
  ended(theme: string): void {
    if (theme === 'dawn') this.dawnDue = false;
    if (theme === 'day') this.dayPlays += 1;
  }
}
