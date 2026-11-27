/** The pieces every card is put together from. */
import type { ComponentChildren } from 'preact';
import { STR } from '../strings';
import { letGo } from '../hooks';
import type { UiPicture } from '../model';
import { UI } from '../strings';
import type { Blocked, Gain } from './info';
import type { Payback } from './payback';

/** A text of the game by its key; the key itself when there is none, so that a gap is seen at once. */
export const text = (key: string): string => (Object.hasOwn(STR, key) ? STR[key] : key);

/**
 * What a building is called by its kind — and by its variant where the variant has a name of that
 * sort of its own: a house of an order stands on a tower's spot and is no tower.
 */
export const buildingName = (kind: string, variantId: string | null): string => (
  variantId !== null && Object.hasOwn(STR, `building.${variantId}`) ? STR[`building.${variantId}`] : text(`building.${kind}`)
);

/** What an empty spot is called by what may be built on it: by its kind, unless all that is offered are houses of an order. */
export const spotName = (kind: string, offered: readonly string[]): string => (
  offered.length > 0 && offered.every((id) => Object.hasOwn(STR, `building.${id}`)) ? UI.houseSpot : text(`building.${kind}`)
);

/** A price with a coin. */
export function Price({ amount }: { amount: number }) {
  return <span class="price"><span class="coin coin-small" />{amount}</span>;
}

const num = (n: number): string => UI.decimal(String(Math.round(n * 10) / 10));

/** What a level gives, as one short line: the three most telling numbers. */
export function gainsText(gains: readonly Gain[]): string {
  const text = gains.slice(0, 3).map((g) => UI.gain[g.what](num(g.from), num(g.to))).join(' · ');
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}

/** Under an offer for income: in how many nights it pays back, or that it no longer does. */
export function PaybackNote({ p }: { p: Payback | null }) {
  if (!p) return null;
  return p.pays
    ? <p class="offer-pays" data-testid="payback" data-pays="true">{UI.paysBack(p.nights!)}</p>
    : <p class="offer-pays is-late" data-testid="payback" data-pays="false">{UI.paysNot(p.payoutsLeft, -p.net)}</p>;
}

/** Why an offer cannot be taken, in words. */
export function blockedText(blocked: Blocked): string {
  switch (blocked.why) {
    case 'gold': return UI.noGold(blocked.missing);
    case 'castle': return UI.needCastle(blocked.needs);
    case 'max': return UI.maxLevel;
  }
}

/** A picture of the art in a box of the panel's making; nothing when the art has none, or when it does not load. */
export function Picture({ pic, cls }: { pic: UiPicture | null; cls: string }) {
  if (!pic) return null;
  return (
    <span class={`pic ${cls}`} aria-hidden="true">
      <img src={pic.url} alt="" draggable={false} onError={(e) => { (e.currentTarget.parentElement as HTMLElement).style.display = 'none'; }} />
      {pic.badge && <b class="pic-badge" style={{ background: pic.badge.color }} data-testid="pic-badge">{pic.badge.letter}</b>}
    </span>
  );
}

/** One thing the card offers: a name, a few words, and the button that pays for it. */
export function Offer(props: {
  title: string; note?: string; action: string; cost: number; blocked: Blocked | null; testId: string; onTake: () => void;
  pic?: UiPicture | null;
  /** The perk that opened this offer: named in a small tag beside the title, with its icon. */
  perk?: { name: string; icon: UiPicture | null; /** Said in place of «перк …»: the offer was opened by something else. */ label?: string } | null;
  /** What the thing is for, in a word or two each: small tags under the title. */
  tags?: readonly string[];
  /** The first offer of another kind of building on a spot that takes two: a line parts it from those before. */
  kindTurn?: boolean;
  /** An offer of the second kind on such a spot: at a desk the two kinds stand side by side. */
  second?: boolean;
  children?: ComponentChildren;
}) {
  const { blocked } = props;
  return (
    <div class={`offer ${blocked ? 'is-blocked' : ''} ${props.kindTurn ? 'is-turn' : ''} ${props.second ? 'is-second' : ''}`}>
      <Picture pic={props.pic ?? null} cls="offer-pic" />
      <div class="offer-text">
        <b>{props.title}{props.perk && (
          <span class="offer-perk" data-testid="offer-perk">
            {props.perk.icon && <img src={props.perk.icon.url} alt="" draggable={false} />}{props.perk.label ?? UI.openedBy(props.perk.name)}
          </span>
        )}</b>
        {props.tags && props.tags.length > 0 && <span class="role-tags" data-testid="role-tags">{props.tags.map((t) => <i key={t}>{t}</i>)}</span>}
        {props.note && <p>{props.note}</p>}
        {props.children}
        {blocked && <p class="offer-why">{blockedText(blocked)}</p>}
      </div>
      <button type="button" class="btn btn-gold" tabIndex={-1} disabled={blocked !== null} data-testid={props.testId}
        onClick={(e) => { letGo(e); props.onTake(); }}>
        <span>{props.action}</span>
        <Price amount={props.cost} />
      </button>
    </div>
  );
}
