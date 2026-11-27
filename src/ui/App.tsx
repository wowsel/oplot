import { render } from 'preact';
import { Card } from './cards/Card';
import { Dev } from './Dev';
import { Actions } from './hud/Actions';
import { Corner } from './hud/Corner';
import { KingDown } from './hud/KingDown';
import { Joystick } from './hud/Joystick';
import { Notices } from './hud/Notices';
import { Pills } from './hud/Pills';
import { Squads } from './hud/Squads';
import { TopBar } from './hud/TopBar';
import { useModel } from './hooks';
import { Lands } from './Lands';
import { Loadout } from './loadout/Loadout';
import type { MenuModel } from './model';
import { Help } from './Help';
import { Pause } from './Pause';
import { Result } from './Result';
import { UI } from './strings';
import './styles.css';

/** Everything drawn over the field: the lands, the panels of a battle, the pause, the result. */
export function App({ model }: { model: MenuModel }) {
  useModel(model);
  const battle = model.battle;
  const inBattle = model.screen === 'battle';
  const playing = inBattle && (battle.state.phase === 'day' || battle.state.phase === 'night');
  return (
    <div class={`hud phase-${battle.state.phase} ${battle.touch ? 'is-touch' : ''}`}>
      {!inBattle && <Lands model={model} />}
      {model.screen === 'loadout' && model.choosing && <Loadout model={model.choosing} touch={battle.touch} art={model.art} />}
      {/* Under every panel: a note never covers a button. */}
      {playing && <Pills model={battle} />}
      {playing && (
        <div class="top">
          <TopBar model={battle} />
          <Squads model={battle} />
          <Corner model={battle} />
          <KingDown model={battle} />
        </div>
      )}
      {playing && <Notices model={battle} />}
      {playing && <Actions model={battle} />}
      {playing && battle.touch && <Joystick model={battle} />}
      {inBattle && <Card model={battle} />}
      {inBattle && <Pause model={battle} />}
      {inBattle && <Result model={battle} />}
      {inBattle && model.dev && <Dev dev={model.dev} nights={battle.world.content.economy.nights} />}
      {battle.view.help && <Help content={battle.world.content} art={model.art} touch={battle.touch} perks={model.loadoutsOpen} landId={inBattle ? battle.world.land.id : null} onClose={() => battle.closeHelp()} />}
      {model.battle.view.restoring && <div class="restoring" data-testid="restoring"><p>{UI.restoring}</p></div>}
      {/* A battle opened before its pictures have come: it waits for them, and says how far they are. */}
      {inBattle && model.battle.view.loading !== null && <div class="restoring" data-testid="loading-land" role="status"><p>{UI.loadingLand(model.battle.view.loading)}</p></div>}
      <div class="rotate"><span class="rotate-phone" /><p>{UI.rotate}</p></div>
    </div>
  );
}

/** Draws the interface into its layer. */
export function mountUi(layer: HTMLElement, model: MenuModel): void {
  render(<App model={model} />, layer);
}
