import { useState } from 'preact/hooks';
import { STR } from '../strings';
import { Picture } from '../cards/parts';
import type { UiModel } from '../model';
import { UI } from '../strings';
import { squadBadges } from './squads';
import { roleWords, rolesOf } from '../roles';

/** The colour of a squad's badge, by the kind of its soldiers. */
const TINT: Record<string, string> = {
  bowman: '#3d9a5c', crossbowman: '#2f8f86', spearman: '#3f79c4', shieldbearer: '#4a5fb5',
  mage: '#7a4fb8', cleric: '#b8902f',
};

/** Whether the row of badges is folded into one button on a phone: kept by the page for the next time. */
const FOLD_KEY = 'oplot.squads';
function foldKept(): boolean {
  try { return window.localStorage.getItem(FOLD_KEY) === 'folded'; } catch { return false; }
}
function keepFold(folded: boolean): void {
  try { window.localStorage.setItem(FOLD_KEY, folded ? 'folded' : 'open'); } catch { /* a page with no storage folds for now only */ }
}

/** Upper middle: a badge for every squad. A tap chooses the squad; the next tap on the field is its order. */
export function Squads({ model }: { model: UiModel }) {
  const { state, world, view } = model;
  const [folded, setFolded] = useState(foldKept);
  const badges = squadBadges(state, world);
  if (badges.length === 0) return null;
  const chosen = new Set(view.selection);
  const allChosen = badges.every((b) => chosen.has(b.spotId));
  return (
    <div class={`squads ${folded ? 'is-folded' : ''}`} data-testid="squads" data-folded={String(folded)}>
      {badges.map((b, i) => {
        const name = Object.hasOwn(STR, `unit.${b.report.unit}`) ? STR[`unit.${b.report.unit}`] : b.report.unit;
        const doing = b.report.alive === 0 ? UI.squadDown
          : b.report.fighting ? UI.squadFight : b.report.mode === 'follow' ? UI.squadFollow : UI.squadHold;
        return (
          <button type="button" key={b.spotId} tabIndex={-1} title={`${name}: ${roleWords(world.content, world.land, b.report.unit).join(', ')}`} data-roles={rolesOf(world.content, b.report.unit).join(' ')}
            class={`squad ${chosen.has(b.spotId) ? 'is-chosen' : ''} ${b.report.alive === 0 ? 'is-down' : ''} ${b.report.fighting ? 'is-fighting' : ''} ${b.report.mode === 'follow' ? 'is-following' : ''}`}
            data-testid={`squad-${b.spotId}`} data-mode={b.report.mode}
            style={{ '--tint': TINT[b.report.unit] ?? '#3f79c4' }}
            // The press itself counts: a second finger gives no click while the first holds the joystick.
            onPointerDown={(e) => { e.preventDefault(); model.pickSquad(b.spotId); }}>
            <span class="squad-disc">
              {name.slice(0, 1)}
              <Picture pic={model.art.unit(b.report.unit)} cls="squad-pic" />
            </span>
            <span class="squad-text">
              <b>{b.report.alive}/{b.report.size}</b>
              <small>{doing}</small>
            </span>
            {!model.touch && i < 9 && <span class="squad-key">{i + 1}</span>}
          </button>
        );
      })}
      {badges.length > 1 && (
        <button type="button" tabIndex={-1} class={`squad squad-all ${allChosen ? 'is-chosen' : ''}`} data-testid="squad-all"
          onPointerDown={(e) => { e.preventDefault(); model.pickSquad('all'); }}>
          <b>{UI.all}</b>
        </button>
      )}
      {/* A phone only (the styles show it there): the row folds into this one button, and back. A chosen squad keeps its badge. */}
      <button type="button" tabIndex={-1} class="squad squads-fold" data-testid="squads-fold" aria-expanded={!folded}
        aria-label={folded ? UI.squadsUnfold : UI.squadsFold} title={folded ? UI.squadsUnfold : UI.squadsFold}
        onPointerDown={(e) => { e.preventDefault(); keepFold(!folded); setFolded(!folded); }}>
        <i class="fold-arrow" />
        <b>{badges.length}</b>
      </button>
    </div>
  );
}
