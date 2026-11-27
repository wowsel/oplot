import { useEffect, useRef, useState } from 'preact/hooks';
import { TICKS_PER_SECOND, kingAbility, kingOf } from '../../sim';
import { STR } from '../strings';
import { letGo } from '../hooks';
import { abilityName } from '../cards/info';
import type { UiModel } from '../model';
import { UI } from '../strings';

/** Lower right: by day the button that starts the night, by night the king's ability. */
export function Actions({ model }: { model: UiModel }) {
  const { state, world, view } = model;
  // A short press on «Начать ночь» starts nothing: the word «удерживайте» then flashes, so that it is seen why.
  const downAt = useRef(0);
  const [nudged, setNudged] = useState(0);
  useEffect(() => {
    if (nudged === 0) return undefined;
    const timer = setTimeout(() => setNudged(0), 1400);
    return () => clearTimeout(timer);
  }, [nudged]);
  const letNightGo = (): void => {
    if (downAt.current > 0 && performance.now() - downAt.current < model.holdMs && model.state.phase === 'day') setNudged(nudged + 1);
    downAt.current = 0;
    model.holdNight(false);
  };
  if (state.phase === 'day') {
    return (
      <div class="actions">
        {/* A phone has no key to hold: the notes over the buildings are switched on and off. */}
        {model.touch && (
          <button type="button" class={`btn btn-wood btn-info ${view.info ? 'is-on' : ''}`} tabIndex={-1} data-testid="info-toggle" aria-pressed={view.info === true}
            onClick={(e) => { letGo(e); model.toggleInfo(); }}>
            {UI.pills.button}
          </button>
        )}
        {view.cameraFree ? (
          <button type="button" class="btn btn-wood btn-round" tabIndex={-1} data-testid="to-king" aria-label={UI.toKing}
            onClick={(e) => { letGo(e); model.toKing(); }}>
            <i class="look-icon is-king" /><span class="look-text">{UI.toKing}</span>
          </button>
        ) : (
          <button type="button" class="btn btn-wood btn-round" tabIndex={-1} data-testid="whole-map" title={model.touch ? undefined : UI.wholeMapKey} aria-label={UI.wholeMap}
            onClick={(e) => { letGo(e); model.overview(); }}>
            <i class="look-icon is-map" /><span class="look-text">{UI.wholeMap}</span>
          </button>
        )}
        <button type="button" tabIndex={-1} data-testid="start-night"
          class={`btn btn-night ${view.nightHold ? 'is-held' : ''} ${nudged > 0 ? 'is-nudged' : ''}`} data-nudged={nudged > 0 ? 'true' : undefined} key="night"
          style={{ '--hold-ms': `${model.holdMs}ms` }}
          onPointerDown={(e) => { if (e.button === 0) { downAt.current = performance.now(); model.holdNight(true); } }}
          onPointerUp={(e) => { letGo(e); letNightGo(); }}
          onPointerLeave={() => { downAt.current = 0; model.holdNight(false); }}
          onPointerCancel={() => { downAt.current = 0; model.holdNight(false); }}
          onContextMenu={(e) => e.preventDefault()}>
          <span class="btn-night-fill" />
          <span class="btn-night-text">
            <b>{UI.startNight}</b>
            <small>{model.touch ? UI.startNightHintTouch : UI.startNightHint}</small>
          </span>
        </button>
      </div>
    );
  }
  if (state.phase !== 'night') return null;

  const king = world.content.king;
  const onField = kingOf(state) !== undefined;
  const ability = king ? kingAbility(state, world, king) : null;
  const total = ability ? Math.max(1, ability.cooldownSec * TICKS_PER_SECOND) : 1;
  // The ability is named by its kind: a perk may put another in place of the rush.
  const name = abilityName(world, state);
  const left = state.king.abilityCooldown;
  const ready = onField && left <= 0 && !state.king.dash && !state.king.volley;
  const share = Math.max(0, Math.min(1, left / total));
  return (
    <div class="actions">
      {/* By night too the whole land can be looked at: how the flanks are doing, without leaving the line. */}
      <button type="button" class="btn btn-wood btn-look btn-round" tabIndex={-1} data-testid={view.cameraFree ? 'to-king' : 'whole-map'}
        title={model.touch ? undefined : UI.wholeMapKey} aria-label={view.cameraFree ? UI.toKing : UI.wholeMap}
        onPointerDown={(e) => { e.preventDefault(); if (view.cameraFree) model.toKing(); else model.overview(); }}
        onPointerUp={letGo}>
        <i class={`look-icon ${view.cameraFree ? 'is-king' : 'is-map'}`} /><span class="look-text">{view.cameraFree ? UI.toKing : UI.wholeMap}</span>
      </button>
      <button type="button" tabIndex={-1} data-testid="ability" data-ability={ability?.kind ?? 'dash'}
        class={`btn-ability ${ready ? 'is-ready' : ''}`} disabled={!onField}
        style={{ '--cooldown': `${share * 360}deg` }}
        // On a touch screen a second finger gives no click while the first holds the joystick: the press itself counts.
        onPointerDown={(e) => { e.preventDefault(); model.ability(); }}
        onPointerUp={letGo}>
        <span class="btn-ability-face">
          <b>{name}</b>
          <small>{left > 0 && onField ? UI.secShort(Math.ceil(left / TICKS_PER_SECOND)) : model.touch ? '' : UI.abilityKey}</small>
        </span>
      </button>
    </div>
  );
}
