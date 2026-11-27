import { useEffect, useRef, useState } from 'preact/hooks';
import { STR } from '../strings';
import { letGo } from '../hooks';
import { inGroupOrder } from '../loadout/groups';
import { PerkIcon } from '../loadout/Loadout';
import type { UiModel } from '../model';
import { scoreBonusPct } from '../../sim';
import { timesOf } from '../score';
import { UI } from '../strings';

const text = (key: string, fallback: string): string => (Object.hasOwn(STR, key) ? STR[key] : fallback);

/**
 * The perks of this battle, small in the corner: their icons on one button. A press on it (a pointer
 * over it, on a desk) opens the list with each perk's name and words; a press anywhere else closes it.
 * A battle without perks has no such button.
 */
export function HudPerks({ model }: { model: UiModel }) {
  const perks = inGroupOrder(model.world.content, model.state.loadout.perks);
  // The mutations of the battle stand beside the perks, ringed in red: what makes this battle harder, and its score larger.
  const mutations = model.state.loadout.mutations;
  const times = timesOf(scoreBonusPct(model.world.content, model.state.loadout, model.state.landId));
  const [pinned, setPinned] = useState(false);
  const [over, setOver] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!pinned) return undefined;
    const away = (e: Event): void => { if (box.current && !box.current.contains(e.target as Node)) setPinned(false); };
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [pinned]);
  if (perks.length === 0 && mutations.length === 0) return null;
  // On a phone the button keeps its square: with perks on it the mutations are a red mark at its corner; alone, they are its icons.
  const shown = perks.length > 0 ? perks.length : mutations.length;
  const open = pinned || over;
  return (
    <div class="hud-perks" ref={box}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') setOver(true); }}
      onPointerLeave={() => setOver(false)}>
      <button type="button" tabIndex={-1} class={`btn btn-wood hud-perks-button n-${Math.min(shown, 4)} ${mutations.length > 0 ? 'has-mutations' : ''} ${perks.length === 0 ? 'only-mutations' : ''} ${pinned ? 'is-on' : ''}`} data-testid="hud-perks"
        aria-label={UI.hudPerks} aria-expanded={open}
        onClick={(e) => { letGo(e); setPinned(!pinned); }}>
        {perks.map((id) => <span key={id} class="hud-perk" data-perk={id}><PerkIcon id={id} art={model.art} /></span>)}
        {mutations.map((id) => <span key={id} class="hud-perk is-mutation" data-mutation={id} data-testid="hud-mutation"><PerkIcon id={id} art={model.art} kind="mutation" /></span>)}
        {mutations.length > 0 && perks.length > 0 && <span class="hud-muts-badge" data-testid="hud-mutations-badge">{times}</span>}
      </button>
      {open && (
        <div class="hud-perks-list" data-testid="hud-perks-list" role="dialog" aria-label={UI.hudPerks}>
          <h4>{UI.hudPerks}</h4>
          {perks.map((id) => (
            <div class="hud-perk-row" key={id} data-perk={id}>
              <PerkIcon id={id} art={model.art} />
              <p><b>{text(`perk.${id}.name`, id)}</b>{(model.world.land.march === true && model.world.content.mods[id]?.march !== undefined ? text(`perk.${id}.march`, text(`perk.${id}.desc`, '')) : text(`perk.${id}.desc`, '')).split('\n').map((line, i) => <span key={i} class={i > 0 ? 'is-price' : ''}>{line}</span>)}</p>
            </div>
          ))}
          {mutations.length > 0 && <h4 class="hud-muts-head" data-testid="hud-mutations-head">{UI.setMutations('')}{UI.loadout.scoreTimes(times).toLowerCase()}</h4>}
          {mutations.map((id) => (
            <div class="hud-perk-row is-mutation" key={id} data-mutation={id}>
              <PerkIcon id={id} art={model.art} kind="mutation" />
              <p><b>{text(`mutation.${id}.name`, id)}</b><span>{text(`mutation.${id}.desc`, '')}</span></p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
