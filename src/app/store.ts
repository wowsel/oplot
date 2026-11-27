/**
 * What the interface shows besides the battle itself: the open card, the chosen squads, the pause,
 * a passing message. Read by the input, the panels and the scene alike. Its version number is what
 * the panels redraw by: it grows when something they show has changed, not on every step.
 */

export interface Toast {
  id: number;
  text: string;
}

/** What the morning brought, shown for a moment at dawn. */
export interface MorningNote {
  /** The night that has just been survived. */
  night: number;
  score: number;
  income: number;
  /** What the king's falls and the buildings lost took off the night's score. */
  kingFalls: number;
  fallPenalty: number;
  buildingsLost: number;
  buildingPenalty: number;
  /** What the perks gave or took this morning, each by its id. */
  byPerk?: { modId: string; amount: number }[];
}

export interface UiState {
  /** Spot id of the open card. */
  card: string | null;
  /** The side of the screen the card is on: the one away from its spot. */
  cardSide: 'left' | 'right';
  /** Spot ids of the chosen squads' barracks. */
  selection: readonly string[];
  paused: boolean;
  toast: Toast | null;
  /** The key or the button that starts the night is being held. */
  nightHold: boolean;
  morning: MorningNote | null;
  /** The player has moved the camera away from the king. */
  cameraFree: boolean;
  /** Whether the list of tonight's enemies is unfolded. */
  scoutOpen: boolean;
  /** The video card has lost the picture and it is being made again. */
  restoring: boolean;
  /** A battle is shown before its pictures have come: how much of what it needs is here, in hundredths. Null when nothing is waited for. */
  loading: number | null;
  /** The banner a night opens with, while it is shown. */
  banner: NightBanner | null;
  /** «Как играть» is open, over the lands or over the pause. */
  help: boolean;
  /** What has just happened, said in a line: one at a time. */
  news: Toast | null;
  /** A word of advice by day, said once and left up for a while. */
  advice: Toast | null;
  /** The notes over every building are shown: the key is held, or the button of a phone is on. */
  info: boolean;
}

export interface NightBanner {
  night: number;
  title: string;
  line: string;
  /** A word on a boss met for the first time. */
  warn?: readonly string[];
}

export const initialUi = (scoutOpen = false): UiState => ({
  card: null, cardSide: 'right', selection: [], paused: false, toast: null, nightHold: false, morning: null, cameraFree: false,
  scoutOpen, restoring: false, loading: null, banner: null, help: false, news: null, advice: null, info: false,
});

export class Store {
  state: UiState = initialUi();
  version = 0;
  private readonly subs = new Set<() => void>();

  subscribe(fn: () => void): () => void {
    this.subs.add(fn);
    return () => {
      this.subs.delete(fn);
    };
  }

  /** Changes what is shown and tells the panels. A patch that changes nothing tells no one. */
  set(patch: Partial<UiState>): void {
    let changed = false;
    for (const key of Object.keys(patch) as (keyof UiState)[]) {
      if (this.state[key] !== patch[key]) changed = true;
    }
    if (!changed) return;
    this.state = { ...this.state, ...patch };
    this.bump();
  }

  /** The battle itself changed in a way the panels show. */
  bump(): void {
    this.version += 1;
    for (const fn of [...this.subs]) fn();
  }

  /** Back to the beginning, for a new battle. Whether the scouts' list is unfolded is the player's habit and stays. */
  reset(): void {
    this.state = { ...initialUi(this.state.scoutOpen), restoring: this.state.restoring };
    this.bump();
  }
}
