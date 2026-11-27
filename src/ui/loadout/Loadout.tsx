import { useEffect, useState } from 'preact/hooks';
import { STR } from '../strings';
import { letGo } from '../hooks';
import type { LoadoutModel, UiArt, UiPicture } from '../model';
import { UI } from '../strings';
import { whatFor } from './groups';
import type { BuildingKind } from '../../sim';
import { iconOf } from './icons';
import { MUTATIONS_TAB, bonusPct, isInitial, pickedCount, timesText } from './pick';

const text = (key: string, fallback: string): string => (Object.hasOwn(STR, key) ? STR[key] : fallback);

/**
 * Where the pointer was last seen on the page. The screen opens under a pointer that still lies where
 * «Играть» was pressed, and a browser tells the tile that appears under it that the pointer has
 * come in: that is no pointing. A tile is pointed at only by a pointer that has moved since the screen opened.
 */
let lastPointer: { x: number; y: number } | null = null;
if (typeof window !== 'undefined') {
  const see = (e: PointerEvent): void => { lastPointer = { x: e.clientX, y: e.clientY }; };
  window.addEventListener('pointerdown', see, { capture: true, passive: true });
  window.addEventListener('pointermove', see, { capture: true, passive: true });
}
const nameOf = (id: string): string => text(`perk.${id}.name`, id);

/** The sign of a perk on its round plate: its own drawing, or the first letter of its name. */
export function PerkIcon({ id, art, kind = 'perk' }: { id: string; art?: UiArt; kind?: 'perk' | 'mutation' }) {
  // The painted icon when the art has one; else the sign drawn here; else the first letter of the name.
  const painted = art?.icon?.(`${kind}.${id}`) ?? null;
  const [broken, setBroken] = useState(false);
  if (painted && !broken) {
    return (
      <span class="lo-icon is-painted" aria-hidden="true" data-testid="painted-icon">
        <img src={painted.url} alt="" draggable={false} onError={() => setBroken(true)} />
      </span>
    );
  }
  const d = kind === 'perk' ? iconOf(id) : null;
  return (
    <span class="lo-icon" aria-hidden="true">
      {d
        ? <svg viewBox="0 0 40 40"><path d={d} /></svg>
        : <b>{text(`${kind}.${id}.name`, id).charAt(0).toUpperCase()}</b>}
    </span>
  );
}

/**
 * The perks of the battle to come: four groups, one perk of each at most. On a desk the groups
 * stand side by side; on a phone one group is shown at a time, and the row of tabs above says what
 * is taken in each. A press on a perk takes it; a press on the one taken lets it go.
 */
/**
 * What a perk forbids, in words: a kind of building it leaves nothing of is named as a kind («башни»),
 * anything else by the names of the variants.
 */
function lockedWords(locked: readonly { kind: BuildingKind; variantId: string; whole: boolean }[]): string {
  const words: string[] = [];
  for (const o of locked) {
    const word = o.whole ? UI.loadout.locksKind[o.kind] : undefined;
    const said = word ?? text(`variant.${o.variantId}.name`, o.variantId).toLowerCase();
    if (!words.includes(said)) words.push(said);
  }
  return words.join(', ');
}

export function Loadout({ model, touch, art }: { model: LoadoutModel; touch: boolean; art?: UiArt }) {
  const emblem = (group: string): UiPicture | null => art?.icon?.(`group.${group}`) ?? null;
  const { rules, pick } = model;
  const count = pickedCount(pick);
  // The refusal is said for a moment.
  const [refused, setRefused] = useState(0);
  useEffect(() => {
    if (pick.refusals === 0) return undefined;
    setRefused(pick.refusals);
    const timer = setTimeout(() => setRefused(0), 2400);
    return () => clearTimeout(timer);
  }, [pick.refusals]);
  const [offRefused, setOffRefused] = useState(0);
  useEffect(() => {
    if (!pick.offRefusals) return undefined;
    setOffRefused(pick.offRefusals);
    const timer = setTimeout(() => setOffRefused(0), 3200);
    return () => clearTimeout(timer);
  }, [pick.offRefusals]);
  const muts = rules.mutations;
  const [mutRefused, setMutRefused] = useState(0);
  useEffect(() => {
    if (!pick.mutationRefusals) return undefined;
    setMutRefused(pick.mutationRefusals);
    const timer = setTimeout(() => setMutRefused(0), 2400);
    return () => clearTimeout(timer);
  }, [pick.mutationRefusals]);
  // The mutation told of in words: the one under the pointer, else under the cursor of the keys, else the one pressed last.
  // What the land took out of the kept loadout is said first: for a few seconds no mutation under a pointer that merely lies there may cover it.
  const [droppedFresh, setDroppedFresh] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setDroppedFresh(false), 6000);
    return () => clearTimeout(t);
  }, []);
  const [over, setOver] = useState<string | null>(null);
  // Where the pointer lay as the screen opened: until it leaves that very point, it points at nothing.
  const [rest] = useState(() => (lastPointer ? { ...lastPointer } : null));
  const pointed = (e: PointerEvent): boolean => e.pointerType === 'mouse' && !(rest !== null && e.clientX === rest.x && e.clientY === rest.y);
  const [pressed, setPressed] = useState<string | null>(null);
  const onStrip = muts?.open && pick.cursor !== null && muts.ids.includes(pick.cursor) ? pick.cursor : null;
  const saysDropped = droppedFresh && !!pick.dropped && pick.dropped.length > 0;
  const tells = !!muts && muts.open && !!(over ?? onStrip) && refused === 0 && mutRefused === 0 && offRefused === 0 && !saysDropped;
  const told = over ?? onStrip ?? pressed;
  const pct = bonusPct(pick, rules);
  return (
    <div class="veil veil-loadout" data-testid="loadout">
      <section class={`panel loadout ${rules.mutations ? 'has-muts' : ''}`} role="dialog" aria-label={UI.loadout.title}>
        <header class="lo-head">
          <h1 class="ribbon">{UI.loadout.title}</h1>
          <p class="lo-lead">{UI.loadout.lead}{(model.idle?.length ?? 0) > 0 && <span class="lo-land" data-testid="loadout-land"> {UI.loadout.landLine(text(`land.${model.landId}`, model.landId), (model.idle ?? []).filter((id) => !rules.off?.includes(id)).map((id) => nameOf(id)), (model.idle ?? []).filter((id) => rules.off?.includes(id)).map((id) => nameOf(id)))}</span>}</p>
        </header>
        {/* A phone: the four groups as tabs, each saying what is taken in it. */}
        <div class="lo-tabs" role="tablist">
          {rules.groups.map((row) => {
            const taken = pick.chosen[row.group] ?? null;
            return (
              <button type="button" key={row.group} role="tab" aria-selected={pick.tab === row.group} tabIndex={-1}
                class={`lo-tab g-${row.group} ${pick.tab === row.group ? 'is-on' : ''} ${taken ? 'has-pick' : ''}`} data-testid={`tab-${row.group}`}
                onClick={(e) => { letGo(e); model.act({ kind: 'tab', group: row.group }); }}>
                <b>{emblem(row.group) && <img class="lo-emblem" src={emblem(row.group)!.url} alt="" draggable={false} />}{UI.loadout.groups[row.group]}</b>
                <small>{taken && <span class="lo-tab-icon" data-testid="tab-icon"><PerkIcon id={taken} art={art} /></span>}{taken ? nameOf(taken) : UI.loadout.none}</small>
              </button>
            );
          })}
          {muts && (
            <button type="button" role="tab" aria-selected={pick.tab === MUTATIONS_TAB} tabIndex={-1}
              class={`lo-tab g-mutations ${pick.tab === MUTATIONS_TAB ? 'is-on' : ''} ${pick.mutations.length > 0 ? 'has-pick' : ''}`} data-testid="tab-mutations"
              onClick={(e) => { letGo(e); model.act({ kind: 'tab', group: MUTATIONS_TAB }); }}>
              <b>{UI.loadout.mutations}</b>
              <small>{!muts.open ? UI.loadout.mutationsTabClosed : pick.mutations.length > 0 ? UI.loadout.mutationsTab(pick.mutations.length, timesText(pct)) : UI.loadout.mutationsNone}</small>
            </button>
          )}
        </div>
        <div class={`lo-groups ${pick.tab === MUTATIONS_TAB ? 'is-away' : ''}`}>
          {rules.groups.map((row) => (
            <section key={row.group} class={`lo-group g-${row.group} ${pick.tab === row.group ? 'is-tab' : ''}`}
              role="radiogroup" aria-label={UI.loadout.groups[row.group]} data-testid={`group-${row.group}`}>
              <h2 class="lo-tag">{emblem(row.group) && <img class="lo-emblem" src={emblem(row.group)!.url} alt="" draggable={false} data-testid="emblem" />}{UI.loadout.groups[row.group]}</h2>
              <p class="lo-note">{UI.loadout.groupNotes[row.group]}</p>
              <div class="lo-cards">
                {row.perks.map((id) => {
                  const on = pick.chosen[row.group] === id;
                  // Switched off by the land: not to be taken there. Idle: it changes nothing there, and may be taken all the same.
                  const off = rules.off?.includes(id) === true;
                  const idle = !off && model.idle?.includes(id) === true;
                  return (
                    <button type="button" key={id} role="radio" aria-checked={on} tabIndex={-1}
                      class={`lo-card ${on ? 'is-on' : ''} ${idle ? 'is-idle' : ''} ${off ? 'is-off' : ''} ${pick.cursor === id ? 'is-cursor' : ''}`} data-off={off ? 'true' : undefined} data-testid={`perk-${id}`} data-cursor={pick.cursor === id ? 'true' : undefined}
                      onClick={(e) => { letGo(e); model.act({ kind: 'toggle', id }); }}>
                      <span class="lo-card-head">
                        <PerkIcon id={id} art={art} />
                        <b class="lo-name">{nameOf(id)}</b>
                        {on && <span class="lo-mark" data-testid="perk-on">✓<span class="lo-mark-word"> {UI.loadout.chosen}</span></span>}
                      </span>
                      {/* A perk that changes nothing on the land of this battle says so; it may be taken all the same. */}
                      {idle && <span class="lo-idle" data-testid="idle-here"><span class="lo-idle-long">{UI.loadout.idleHere}</span><span class="lo-idle-short">{UI.loadout.idleHereShort}</span></span>}
                      {off && <span class="lo-idle lo-off" data-testid="off-here"><span class="lo-idle-long">{UI.loadout.offHere}</span><span class="lo-idle-short">{UI.loadout.offHereShort}</span></span>}
                      {/* A perk the land switches off neither forbids nor opens anything here: its card does not say that it does. */}
                      {off ? null : rules.locks?.[id] ? (
                        // A perk that takes buildings away and gives others: what goes, in a line, then what comes, by name and picture.
                        // What each of them does is told on the card of the spot and in «Как играть»: here the trade itself is to be read at a glance.
                        <span class="lo-desc lo-opens lo-trade" data-testid="opened-list">
                          <span class="lo-locks" data-testid="locked-list" data-locked={rules.locks[id].map((o) => o.variantId).join(' ')}>{UI.loadout.locksLead} {lockedWords(rules.locks[id])}.</span>
                          <span class="lo-gives">
                            <span class="lo-opens-lead">{UI.loadout.givesLead}</span>
                            {/* What stands where the forbidden stood comes first: «вместо них» is said of it; what the perk opens besides follows. */}
                            {[...(rules.opens[id] ?? [])].sort((p, q) => Number(rules.locks![id].some((l) => l.kind === q.kind)) - Number(rules.locks![id].some((l) => l.kind === p.kind))).map((o) => {
                              const pic = art?.building?.(o.kind, o.variantId, 1) ?? null;
                              return (
                                <span class="lo-open" key={o.variantId} data-variant={o.variantId}>
                                  {pic && <img class="lo-open-pic" src={pic.url} alt="" draggable={false} />}
                                  {/* By the name of the squad: short enough for three to stand in the card's width. */}
                                  <b>{text(`variant.${o.variantId}.name`, o.variantId)}</b>
                                </span>
                              );
                            })}
                          </span>
                        </span>
                      ) : rules.opens[id] && !model.marchForms?.includes(id) ? (
                        // A perk that opens buildings: each is named, with what it is for in its own words.
                        <span class="lo-desc lo-opens" data-testid="opened-list">
                          <span class="lo-opens-lead">{UI.loadout.opensLead}</span>
                          {rules.opens[id].map((o) => {
                            const pic = art?.building?.(o.kind, o.variantId, 1) ?? null;
                            return (
                              <span class="lo-open" key={o.variantId} data-variant={o.variantId}>
                                {pic && <img class="lo-open-pic" src={pic.url} alt="" draggable={false} />}
                                <span><b>{text(`variant.${o.variantId}.name`, o.variantId)}</b> — {whatFor(text(`variant.${o.variantId}.desc`, ''))}</span>
                              </span>
                            );
                          })}
                        </span>
                      ) : (
                        <span class="lo-desc" data-march={model.marchForms?.includes(id) ? 'true' : undefined}>
                          {/* On a land where the perk takes another form, the words of that form. */}
                          {(model.marchForms?.includes(id) && Object.hasOwn(STR, `perk.${id}.march`) ? STR[`perk.${id}.march`] : text(`perk.${id}.desc`, '')).split('\n').map((line, i) => <span key={i} class={i > 0 ? 'lo-price' : 'lo-gain'}>{line}</span>)}
                        </span>
                      )}
                    </button>
                  );
                })}
                {row.perks.length === 0 && <p class="lo-empty" data-testid="group-empty">{UI.loadout.empty}</p>}
              </div>
            </section>
          ))}
        </div>
        {/* The mutations: a narrow strip under the groups on a desk, a tab of its own on a phone. */}
        {muts && (
          <section class={`lo-muts g-mutations ${pick.tab === MUTATIONS_TAB ? 'is-tab' : ''} ${muts.open ? '' : 'is-closed'}`} data-testid="mutations" aria-label={UI.loadout.mutations}>
            <h2 class="lo-tag lo-muts-tag">{UI.loadout.mutations}</h2>
            {muts.open ? (
              <>
                <div class="lo-muts-row" onPointerLeave={() => setOver(null)}>
                  {muts.ids.map((id) => {
                    const on = pick.mutations.includes(id);
                    return (
                      <button type="button" key={id} role="checkbox" aria-checked={on} tabIndex={-1}
                        class={`lo-mut ${on ? 'is-on' : ''} ${pick.cursor === id ? 'is-cursor' : ''}`} data-testid={`mutation-${id}`} data-cursor={pick.cursor === id ? 'true' : undefined}
                        onPointerEnter={(e) => { if (pointed(e)) setOver(id); }}
                        onPointerMove={(e) => { if (over !== id && pointed(e)) setOver(id); }}
                        onClick={(e) => { letGo(e); setPressed(id); model.act({ kind: 'toggle', id }); }}>
                        <PerkIcon id={id} art={art} kind="mutation" />
                        <span class="lo-mut-text">
                          <b class="lo-mut-name">{text(`mutation.${id}.name`, id)}</b>
                          <small class="lo-mut-pct" data-testid="mutation-pct">{UI.loadout.mutationPct(muts.pct[id] ?? 0)}</small>
                        </span>
                        {on && <span class="lo-mut-mark" data-testid="mutation-on">✓</span>}
                      </button>
                    );
                  })}
                </div>
                <p class={`lo-mut-desc ${told ? 'is-told' : ''}`} data-testid="mutation-desc" role="status">
                  {told
                    ? <><b>{text(`mutation.${told}.name`, told)}.</b> {text(`mutation.${told}.desc`, '')} <span class="lo-mut-desc-pct">{UI.loadout.mutationPct(muts.pct[told] ?? 0)}.</span></>
                    : UI.loadout.mutationsLead(muts.max)}
                </p>
              </>
            ) : <p class="lo-muts-closed" data-testid="mutations-closed">{UI.loadout.mutationsClosed}</p>}
          </section>
        )}
        <footer class="lo-foot">
          <button type="button" class="btn btn-wood" tabIndex={-1} data-testid="loadout-back"
            onClick={(e) => { letGo(e); model.back(); }}>
            {UI.loadout.back}{!touch && <small class="lo-key">Esc</small>}
          </button>
          {!isInitial(pick, rules) && rules.defaults.length > 0 && (
            <button type="button" class="btn btn-wood" tabIndex={-1} data-testid="loadout-initial"
              onClick={(e) => { letGo(e); model.act({ kind: 'initial' }); }}>
              {UI.loadout.initial}
            </button>
          )}
          {/* At a desk the mutation under the pointer (or the cursor of the keys) is told of here, in the room of the foot: no line of its own to push the cards, none over them. */}
          {tells
            ? <p class="lo-count lo-told" data-testid="mutation-told" role="status"><b>{text(`mutation.${(over ?? onStrip)!}.name`, (over ?? onStrip)!)}.</b> {text(`mutation.${(over ?? onStrip)!}.desc`, '')} <span class="lo-mut-desc-pct">{UI.loadout.mutationPct(muts.pct[(over ?? onStrip)!] ?? 0)}.</span></p>
            : null}
          <span class={`lo-foot-words ${tells ? 'is-away' : ''}`}>
          {!touch && <p class="lo-keys" data-testid="loadout-keys">{pick.cursor === null || pick.cursor === 'start' ? UI.loadout.keys : UI.loadout.keysOnPerk}</p>}
          <p class="lo-count" data-testid="perk-count" aria-live="polite">
            {offRefused > 0 && pick.offLast
              ? <span class="lo-refused" role="status" data-testid="off-refused">{UI.loadout.offRefused(nameOf(pick.offLast))}</span>
              : pick.dropped && pick.dropped.length > 0
                ? <span class="lo-refused" role="status" data-testid="off-dropped">{UI.loadout.offDropped(pick.dropped.map((id) => `«${nameOf(id)}»`).join(', '))}</span>
              : refused > 0
              ? <span class="lo-refused" role="status" data-testid="loadout-refused">{UI.loadout.refused(rules.max)}</span>
              : mutRefused > 0 && muts
                ? <span class="lo-refused" role="status" data-testid="mutations-refused">{UI.loadout.mutationsRefused(muts.max)}</span>
              : model.intro && isInitial(pick, rules)
                ? <span class="lo-intro" data-testid="loadout-intro">{UI.loadout.intro}</span>
                : UI.loadout.picked(count, Math.min(rules.max, rules.groups.length))}
          </p>
          </span>
          <button type="button" class={`btn btn-gold btn-big ${pick.cursor === 'start' ? 'is-cursor' : ''}`} tabIndex={-1} data-testid="loadout-start" data-cursor={pick.cursor === 'start' ? 'true' : undefined}
            onClick={(e) => { letGo(e); model.start(); }}>
            <span class="lo-start-words">{UI.inBattle}{pct > 0 && <small class="lo-times" data-testid="loadout-times">{UI.loadout.scoreTimes(timesText(pct))}</small>}</span>
            {!touch && (pick.cursor === null || pick.cursor === 'start') && <small class="lo-key">Enter</small>}
          </button>
        </footer>
      </section>
    </div>
  );
}
