import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { STR } from '../strings';
import { Picture } from '../cards/parts';
import { letGo } from '../hooks';
import type { UiModel } from '../model';
import { UI } from '../strings';
import { scoutByGate } from './squads';
import { gateFace } from './gates';
import { flightsTonight, newRoads } from './roads';
import { HudPerks } from './Perks';
import { boundPacks, nightSummary } from './surges';

/** Upper right: the scouts' report on the coming night, and the pause. */
export function Corner({ model }: { model: UiModel }) {
  const { state, world, view } = model;
  const day = state.phase === 'day';
  // The row beside it — the numbers, the squads — keeps clear of these buttons, however many icons they
  // hold: their real width is told to the row, which leaves that much room and goes on to a second line.
  const buttons = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = buttons.current;
    const row = el?.closest('.top') as HTMLElement | null;
    if (!el || !row) return undefined;
    const tell = (): void => row.style.setProperty('--corner-w', `${Math.ceil(el.getBoundingClientRect().width)}px`);
    tell();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(tell);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  // The whole night in a few rows: each gate once, each kind of enemy counted over all the waves.
  // A night whose waves cannot be read falls back to the plain count.
  const summed = day ? nightSummary(model.surges, world.land.gates.map((g) => g.id)) : [];
  const gates = summed.length > 0 ? summed : day ? scoutByGate(state, world) : [];
  // A road that opens tonight: until the list has been looked at on this day, its button carries a mark —
  // on a phone the list is folded, and the morning's plaque that says the same goes by itself.
  const roads = day ? newRoads(state, world) : [];
  // Those that fly tonight by a way of their own, straight to the castle: said under the list, drawn on the land as a dashed line.
  const flights = day ? flightsTonight(state, world).flights : [];
  const [roadSeen, setRoadSeen] = useState(0);
  useEffect(() => { if (view.scoutOpen && roads.length > 0 && roadSeen !== state.day) setRoadSeen(state.day); }, [view.scoutOpen, roads.length, state.day, roadSeen]);
  const roadMark = roads.length > 0 && !view.scoutOpen && roadSeen !== state.day;
  /** One gate's row: the badge of its side in its colour, its name, and who comes through it, with pictures. */
  const row = (gateId: string, enemies: readonly { enemy: string; count: number }[]) => {
    const face = gateFace(model.gates, gateId);
    return (
      <div class="scout-gate" key={gateId} data-gate={gateId} onPointerEnter={() => model.pulseGate(gateId)} onPointerDown={() => model.pulseGate(gateId)}>
        <b class="gate-badge" style={{ '--gate': face.color }} data-testid="gate-badge" data-side={face.side}>
          <i>{face.arrow}</i>{face.name}
        </b>
        <span class="scout-foes">
          {enemies.map((e) => (
            <span class="scout-foe" key={e.enemy} title={(Object.hasOwn(STR, `unit.${e.enemy}`) ? STR[`unit.${e.enemy}`] : e.enemy)}>
              <Picture pic={model.art.unit(e.enemy)} cls="scout-pic" />
              {e.count}&nbsp;× {(Object.hasOwn(STR, `unit.${e.enemy}`) ? STR[`unit.${e.enemy}`] : e.enemy).toLowerCase()}
            </span>
          ))}
        </span>
      </div>
    );
  };
  return (
    <div class="corner">
      <div class="corner-buttons" ref={buttons}>
        <HudPerks model={model} />
        {day && (
          <button type="button" tabIndex={-1} class={`btn btn-wood btn-square btn-scout ${view.scoutOpen ? 'is-on' : ''}`} data-testid="scout-toggle"
            aria-label={UI.scout} title={UI.scout} onClick={(e) => { letGo(e); model.toggleScout(); }}>
            <span class="icon-eye" />
            {roadMark && <i class="scout-mark" data-testid="scout-mark" />}
            {/* Named while there is room for the name: always at a desk, on a phone until the squads fill the row. */}
            {(!model.touch || Object.keys(state.squads).length <= 1) && <span class="scout-label" data-testid="scout-label">{UI.scout}</span>}
          </button>
        )}
        {state.phase === 'night' && (
          <button type="button" tabIndex={-1} class={`btn btn-wood btn-square btn-fast ${model.fast ? 'is-on' : ''}`} data-testid="fast"
            data-on={String(model.fast)} aria-pressed={model.fast} aria-label={UI.fast} title={model.fast ? UI.fastOn : UI.fast}
            onClick={(e) => { letGo(e); model.toggleFast(); }}>
            <b>×2</b>
          </button>
        )}
        <button type="button" tabIndex={-1} class="btn btn-wood btn-square" data-testid="pause-button"
          aria-label={UI.pause} title={UI.pause} onClick={(e) => { letGo(e); model.setPaused(true); }}>
          <span class="icon-pause" />
        </button>
      </div>
      {day && view.scoutOpen && (
        <div class={`scout ${model.tutorial?.step === 'scouts' ? 'is-taught' : ''}`} data-testid="scout">
          <h4>{gates.length > 0 ? UI.scoutTonight : UI.scoutNone}</h4>
          {gates.map((g) => row(g.gateId, g.enemies))}
          {/* An enemy met for the first time: what it does and what stops it, said once. */}
          {(model.fresh ?? []).map((kind) => (
            <p class="scout-new" key={kind} data-testid="scout-new" data-enemy={kind}>
              <Picture pic={model.art.unit(kind)} cls="scout-pic" />
              <span><b>{UI.newEnemy(Object.hasOwn(STR, `unit.${kind}`) ? STR[`unit.${kind}`] : kind)}</b> {Object.hasOwn(STR, `unit.${kind}.desc`) ? STR[`unit.${kind}.desc`] : UI.helpEnemy[kind] ?? ''}</span>
            </p>
          ))}
          {/* A road that opens tonight, and whether anything built shoots as far as it: read anew as the player builds. */}
          {roads.map((r) => (
            <p class="scout-bound scout-road" key={r.gateId} data-testid="scout-road" data-road={r.gateId} data-reached={String(r.reached)}>
              {UI.roadOpens(gateFace(model.gates, r.gateId).name)}{r.reached ? '' : ` ${UI.roadUnreached}`}
            </p>
          ))}
          {flights.length > 0 && (
            <p class="scout-bound scout-flight" data-testid="scout-flight" data-gates={flights.map((f) => f.gateId).join(' ')}>
              {UI.flightLine(flights.map((f) => gateFace(model.gates, f.gateId).name))}
            </p>
          )}
          {boundPacks(state, world).map((p) => (
            <p class="scout-bound" key={`${p.gateId}.${p.enemy}`} data-testid="scout-bound" data-gate={p.gateId}>
              {UI.scoutBound(gateFace(model.gates, p.gateId).name, p.count, (Object.hasOwn(STR, `unit.${p.enemy}`) ? STR[`unit.${p.enemy}`] : p.enemy).toLowerCase())}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
