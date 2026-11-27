import type { UiModel } from '../model';
import { UI } from '../strings';
import { Offer, PaybackNote, spotName, text } from './parts';
import { payback } from './payback';
import { buildOffer, landFacts, variantWords } from './info';
import { openerOf } from '../loadout/groups';
import { placeRole } from './place';
import { holdingNote, roleWords } from '../roles';

/** An empty spot: the variants of its building, each with a price. Confirming builds at once. */
export function BuildCard({ model, spotId }: { model: UiModel; spotId: string }) {
  const offer = buildOffer(model.state, model.world, spotId);
  if (!offer) return null;
  // A variant a perk opens elsewhere may be opened by the land itself: the tag says which it is here.
  // On a land of the march a tower spot says what its place is good for.
  const role = placeRole(model.world, spotId);
  const byLand = (id: string, locked?: boolean): boolean => locked === true && model.world.land.opens?.includes(id) === true;
  return (
    <>
      <header class="card-head">
        <div class={`card-title ${offer.variants.length > 2 ? 'is-many' : ''}`}>
          <h2>{offer.takes.length > 1 ? (offer.takes.every((k) => k === 'infantry' || k === 'archers') ? UI.barracksSpot : offer.takes.map((k) => text(`building.${k}`)).join(' / ')) : spotName(offer.kind, offer.variants.map((v) => v.id))}</h2>
          <p>{UI.chooseVariant}</p>
          {role && <p class="place-role" data-testid="place-role" data-role={role}>{UI.placeRole[role]}</p>}
        </div>
      </header>
      <div class={`offers ${offer.variants.length > 2 ? 'is-many' : ''} ${offer.takes.length > 1 ? 'is-both' : ''}`}>
        {offer.variants.map((v, i) => {
          // Where the offers of another kind begin, on a spot that takes two.
          const turn = i > 0 && offer.kinds[v.id] !== offer.kinds[offer.variants[i - 1].id];
          const opener = v.locked ? openerOf(model.world.content, model.state.loadout.perks, v.id) : null;
          return (
          <Offer key={v.id} perk={opener ? { name: text(`perk.${opener}.name`), icon: model.art.icon?.(`perk.${opener}`) ?? null } : byLand(v.id, v.locked) ? { name: '', icon: null, label: UI.openedByLand } : null} title={text(`variant.${v.id}.name`)} note={[holdingNote(model.world.content, model.world.land, v.squad?.unit, variantWords(model.world, v.id)), landFacts(model.world, offer.kinds[v.id] ?? offer.kind, v.id)].filter(Boolean).join(' ')}
            tags={v.squad ? roleWords(model.world.content, model.world.land, v.squad.unit) : undefined}
            action={UI.build} cost={offer.costs[v.id]} blocked={offer.blockedBy[v.id]} testId={`build-${v.id}`} kindTurn={turn} second={offer.takes.length > 1 && offer.kinds[v.id] !== offer.takes[0]}
            pic={model.art.building(offer.kinds[v.id] ?? offer.kind, v.id, 1)}
            onTake={() => { if (model.act({ type: 'build', spotId, variantId: v.id })) model.closeCard(); }}>
            {(offer.kinds[v.id] === 'mill' || offer.kinds[v.id] === 'mine') && <PaybackNote p={payback(model.state, model.world, spotId, 1, v.id)} />}
          </Offer>
          );
        })}
      </div>
    </>
  );
}
