import { buildingAt } from '../../sim';
import { letGo } from '../hooks';
import type { UiModel } from '../model';
import { UI } from '../strings';
import { BuildCard } from './BuildCard';
import { BuildingCard } from './BuildingCard';

/** The card of the spot the player tapped: what to build on an empty one, what to do with a building. */
export function Card({ model }: { model: UiModel }) {
  const { state, view } = model;
  const spotId = view.card;
  if (spotId === null || state.phase !== 'day') return null;
  const b = buildingAt(state, spotId);
  return (
    <aside class={`card card-${view.cardSide}`} data-testid="card" data-spot={spotId}>
      <button type="button" class="card-close" tabIndex={-1} aria-label={UI.close} data-testid="card-close"
        onClick={(e) => { letGo(e); model.closeCard(); }}>×</button>
      {b ? <BuildingCard model={model} b={b} /> : <BuildCard model={model} spotId={spotId} />}
    </aside>
  );
}
