import { TICKS_PER_SECOND, kingOf } from '../../sim';
import { Picture } from '../cards/parts';
import type { UiModel } from '../model';
import { UI } from '../strings';

/**
 * The king is down: a small plate under the battle's numbers, on a line of its own — his picture, a
 * word and the seconds till he is back. The field stays clear and takes every press: squads are still led.
 */
export function KingDown({ model }: { model: UiModel }) {
  const { state } = model;
  if (state.phase !== 'night' || kingOf(state) !== undefined) return null;
  const wait = state.king.respawnTicks;
  const falls = state.king.fallsTonight ?? 0;
  return (
    <div class="king-row">
      <div class="king-fallen" data-testid="king-down" role="status">
        <Picture pic={model.art.unit('king')} cls="king-fallen-pic" />
        <span class="king-fallen-text">
          <b>{UI.kingFallen}{falls > 1 && <i data-testid="king-fall-n"> ×{falls}</i>}</b>
          {wait === null ? <span>{UI.kingDownTillMorning}</span> : (
            <span>
              {UI.kingBackIn}{' '}
              <strong data-testid="king-countdown" key={Math.ceil(wait / TICKS_PER_SECOND)}>
                {Math.ceil(wait / TICKS_PER_SECOND)} {UI.kingBackSec}
              </strong>
            </span>
          )}
        </span>
      </div>
    </div>
  );
}
