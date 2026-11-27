import { CASTLE_SPOT, TICKS_PER_SECOND, maxHp } from '../../sim';
import { enemiesLeft } from '../cards/info';
import type { UiModel } from '../model';
import { UI } from '../strings';
import { gateFace } from './gates';
import { surgeStatus } from './surges';

/** Upper left: gold, the day, the castle's health; by night, how many enemies are left. */
export function TopBar({ model }: { model: UiModel }) {
  const { state, world } = model;
  const castle = state.buildings[CASTLE_SPOT];
  const full = maxHp(state, world, castle);
  const share = Math.max(0, Math.min(1, castle.hp / full));
  const nights = world.content.economy.nights;
  const night = state.phase === 'night';
  const surge = night ? surgeStatus(model.surges, state.tick) : null;
  const sec = surge && surge.inTicks !== null ? Math.ceil(surge.inTicks / TICKS_PER_SECOND) : null;
  return (
    <div class="topbar" data-testid="topbar">
      <div class="chip chip-gold" title={UI.gold}>
        <span class="coin" />
        <b data-testid="gold">{state.gold}</b>
      </div>
      <div class={`chip chip-day ${night ? 'is-night' : ''}`} data-testid="day">
        <span class={night ? 'moon' : 'sun'} />
        <span class="long">{night ? UI.night(state.day, nights) : UI.day(state.day, nights)}</span>
        <span class="short">{night ? UI.nightShort(state.day, nights) : UI.dayShort(state.day, nights)}</span>
      </div>
      <div class="chip chip-castle">
        <span class="chip-label">{UI.castle}</span>
        <span class="meter"><span class={`meter-fill ${share < 0.35 ? 'is-low' : ''}`} style={{ width: `${share * 100}%` }} /></span>
        <span class="chip-num" data-testid="castle-hp">{Math.max(0, Math.ceil(castle.hp))}</span>
      </div>
      {surge && (
        <div class={`chip chip-surge ${sec !== null && sec <= 5 ? 'is-near' : ''}`} data-testid="surge" data-n={surge.n} data-of={surge.of}>
          <span class="long">{UI.surge(surge.n, surge.of)} · <b data-testid="surge-in">{sec === null ? UI.surgeLast : UI.surgeIn(sec)}</b></span>
          <span class="short">{UI.surgeShort(surge.n, surge.of)} · <b>{sec === null ? UI.surgeLast : UI.surgeInShort(sec)}</b></span>
          {/* The gates the next surge comes through, each in its colour, with the arrow of its side. */}
          {surge.next && (
            <span class="surge-gates" data-testid="surge-gates">
              {surge.next.gates.map((g) => {
                const face = gateFace(model.gates, g.gateId);
                return <i key={g.gateId} style={{ '--gate': face.color }} title={face.name}>{face.arrow}</i>;
              })}
            </span>
          )}
          {/* On a phone the enemies left are told here, not on a plate of their own. */}
          <span class="surge-foes" data-testid="surge-foes">{UI.enemiesShort(enemiesLeft(state))}</span>
          <span class="surge-bar"><span style={{ width: `${Math.round(surge.progress * 100)}%` }} /></span>
        </div>
      )}
      {night && (
        <div class="chip chip-enemies" data-testid="enemies-left">
          <span class="long">{UI.enemiesLeft(enemiesLeft(state))}</span>
          <span class="short">{UI.enemiesShort(enemiesLeft(state))}</span>
        </div>
      )}
    </div>
  );
}
