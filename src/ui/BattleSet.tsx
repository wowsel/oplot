import { STR } from './strings';
import { inGroupOrder } from './loadout/groups';
import { scoreBonusPct, type Content } from '../sim';
import { timesOf } from './score';
import type { UiModel } from './model';
import { UI } from './strings';

const nameOf = (kind: 'perk' | 'mutation', id: string): string => {
  const key = `${kind}.${id}.name`;
  return Object.hasOwn(STR, key) ? STR[key] : id;
};

/** With what a record was set, small beside the record; nothing when that is not known. */
export function RecordSet({ perks, mutations, content, elsewhere }: { perks: readonly string[] | null | undefined; mutations?: readonly string[] | null; content: Content; /** On a result: the record was set in another battle than the one shown. */ elsewhere?: boolean }) {
  const muts = (mutations ?? []).filter((id) => Object.hasOwn(content.mods, id) && Object.hasOwn(STR, `mutation.${id}.name`));
  const withMuts = muts.length > 0 ? UI.recordWithMutations(muts.map((id) => nameOf('mutation', id)).join(', ')) : '';
  if (!perks) return withMuts ? <small class="record-set" data-testid="record-set"> · {withMuts}</small> : null;
  // A perk this game no longer knows is not named; the rest in the order of their groups, as everywhere.
  const known = inGroupOrder(content, perks.filter((id) => Object.hasOwn(content.mods, id) && Object.hasOwn(STR, `perk.${id}.name`)));
  const names = known.map((id) => nameOf('perk', id)).join(', ');
  return <small class={`record-set ${elsewhere ? 'is-elsewhere' : ''}`} data-testid="record-set">{elsewhere ? ` — ${UI.recordElsewhere(names)}` : ` · ${UI.recordWith(names)}`}{withMuts && `; ${withMuts}`}</small>;
}

/**
 * The loadout of the battle, in words, in the pause and on the result: the perks in the order of
 * their groups, as on the screen of the loadout. A battle without perks says so only where the
 * loadouts are open; elsewhere there is no line at all.
 */
export function BattleSet({ model }: { model: UiModel }) {
  const { perks, mutations } = model.state.loadout;
  if (perks.length === 0 && mutations.length === 0 && !model.loadoutNamed) return null;
  const content = model.world.content;
  return (
    <p class={`battle-set ${mutations.length > 0 ? 'has-mutations' : ''}`} data-testid="battle-set">
      {perks.length > 0 ? (
        <span>
          {UI.setPerks('')}
          {/* On a phone a battle with mutations has no room for every name: the perks and the mutations are counted there. */}
          <span class="set-short">{perks.length}</span>
          {inGroupOrder(content, perks).map((id, i) => {
            // The painted icon of the perk beside its name, where the art has one.
            const icon = model.art?.icon?.(`perk.${id}`) ?? null;
            return (
              <span key={id} class="set-perk set-long" data-perk={id}>
                {i > 0 && ' · '}
                {icon && <img class="set-icon" src={icon.url} alt="" draggable={false} data-testid="set-icon" />}
                {nameOf('perk', id)}
              </span>
            );
          })}
        </span>
      ) : <span>{UI.setNone}</span>}
      {mutations.length > 0 && (
        <span data-testid="set-mutations">
          {UI.setMutations('')}
          <span class="set-short">{mutations.length}</span>
          {mutations.map((id, i) => {
            const icon = model.art?.icon?.(`mutation.${id}`) ?? null;
            return (
              <span key={id} class="set-perk set-long" data-mutation={id}>
                {i > 0 && ' · '}
                {icon && <img class="set-icon" src={icon.url} alt="" draggable={false} />}
                {nameOf('mutation', id)}
              </span>
            );
          })}
          <b class="set-times" data-testid="set-times"> · {UI.loadout.scoreTimes(timesOf(scoreBonusPct(content, model.state.loadout, model.state.landId))).toLowerCase()}</b>
        </span>
      )}
    </p>
  );
}
