import { STR } from '../strings';
import { TICKS_PER_SECOND, kingOf, squadReport } from '../../sim';
import { gateFace } from './gates';
import { roleWords } from '../roles';
import { letGo } from '../hooks';
import type { UiModel, UiTutor } from '../model';
import { Picture } from '../cards/parts';
import { abilityName } from '../cards/info';
import { scoreBonusPct } from '../../sim';
import { timesOf } from '../score';
import { UI } from '../strings';

/** The words of a lesson of the first battle. */
function lessonText(t: UiTutor, touch: boolean): string {
  switch (t.step) {
    case 'build': return UI.tutorBuild(t.gate);
    case 'king': return touch ? UI.tutorKingTouch : UI.tutorKing;
    case 'night': return touch ? UI.tutorNightTouch : UI.tutorNight;
    case 'ability': return touch ? UI.tutorAbilityTouch : UI.tutorAbility;
    case 'morning': return UI.tutorMorning;
    case 'scouts': return UI.tutorScouts;
    case 'barracks': return UI.tutorBarracks;
    case 'order': return touch ? UI.tutorOrderTouch : UI.tutorOrder;
    case 'losses': return UI.tutorLosses;
    case 'upgrade': return t.pays ? UI.tutorUpgradePays : UI.tutorUpgrade;
    case 'end': return UI.tutorEnd;
  }
}

/** The lessons told inside the morning's plaque. */
const inMorning = (t: UiTutor): boolean => t.step === 'morning' || t.step === 'losses';

/** Upper middle: what the player should know right now. Lower left: which keys do what. */
export function Notices({ model }: { model: UiModel }) {
  const { state, view } = model;
  const playing = state.phase === 'day' || state.phase === 'night';
  if (!playing) return null;
  const tutor = model.tutorial;
  // A lesson that stands by itself: while it is told, no advice is shown beside it.
  const lesson = tutor && !inMorning(tutor) ? tutor : null;
  const one = view.selection.length === 1 ? squadReport(state, model.world, view.selection[0]) : null;
  const chosenSquad = one ? { name: Object.hasOwn(STR, `unit.${one.unit}`) ? STR[`unit.${one.unit}`] : one.unit, roles: roleWords(model.world.content, model.world.land, one.unit) } : null;
  // Under mutations the score of the night is already multiplied: the multiplier is told beside it.
  const pct = scoreBonusPct(model.world.content, model.state.loadout, model.state.landId);
  return (
    <>
      {view.banner && (
        <div class={`night-banner ${view.banner.warn ? 'has-warn' : ''}`} data-testid="night-banner" key={view.banner.night} aria-live="polite">
          <b data-testid="night-banner-title">{view.banner.title}</b>
          <p data-testid="night-banner-line">{view.banner.line}</p>
          {(view.banner.warn ?? []).map((w) => <p class="night-banner-warn" data-testid="night-banner-warn" key={w}>{w}</p>)}
        </div>
      )}
      {/* What has just happened: a line under the top of the screen, clear of the fight. */}
      {view.news && !view.banner && (
        <div class="news" key={view.news.id} data-testid="news" role="status">{view.news.text}</div>
      )}
      <div class="notices">
        {view.morning && (
          <button type="button" class="plaque plaque-morning" tabIndex={-1} data-testid="morning"
            onClick={() => model.dismissMorning()}>
            <b>{UI.morning(view.morning.night)}</b>
            <span>{UI.morningScore(view.morning.score)}{pct > 0 && <b class="morning-times" data-testid="morning-times"> · {timesOf(pct)}</b>}</span>
            {(view.morning.kingFalls > 0 || view.morning.buildingsLost > 0) && (
              <small class="morning-loss" data-testid="morning-loss">
                <span class="long">{[
                  view.morning.kingFalls > 0 ? UI.lostToFalls(view.morning.kingFalls, view.morning.fallPenalty) : '',
                  view.morning.buildingsLost > 0 ? UI.lostToBuildings(view.morning.buildingsLost, view.morning.buildingPenalty) : '',
                ].filter(Boolean).join(' · ')}</span>
                <span class="short">{[
                  view.morning.kingFalls > 0 ? UI.lostToFallsShort(view.morning.fallPenalty) : '',
                  view.morning.buildingsLost > 0 ? UI.lostToBuildingsShort(view.morning.buildingPenalty) : '',
                ].filter(Boolean).join(' · ')}</span>
              </small>
            )}
            {(view.morning.roads ?? []).map((r) => (
              <small key={r.gateId} class="morning-road" data-testid="morning-road" data-road={r.gateId} data-reached={String(r.reached)}>
                {UI.roadOpens(gateFace(model.gates, r.gateId).name)}{r.reached ? '' : ` ${UI.roadUnreached}`}
              </small>
            ))}
            {view.morning.flights === true && <small class="morning-road" data-testid="morning-flight">{UI.flightMorning}</small>}
            <span>{UI.morningIncome(view.morning.income)}{(view.morning.byPerk ?? []).map((p) => (
              <span key={p.modId} class="morning-perk" data-testid="morning-perk" data-perk={p.modId}>
                {' · '}{Object.hasOwn(STR, `perk.${p.modId}.name`) ? STR[`perk.${p.modId}.name`] : p.modId} {p.amount < 0 ? `−${-p.amount}` : `+${p.amount}`}{p.note ? ` (${p.note})` : ''}
              </span>
            ))}</span>
            {tutor && inMorning(tutor) && (
              <span class="morning-lesson" data-testid="tutorial" data-step={tutor.step}>{lessonText(tutor, model.touch)}</span>
            )}
          </button>
        )}
        {view.selection.length > 0 && (
          <div class="plaque plaque-order" data-testid="order-hint">
            {/* One squad chosen: who they are and what they are for, before what a press will do. */}
            {chosenSquad && <b class="order-who" data-testid="order-who">{chosenSquad.name}<span class="role-tags">{chosenSquad.roles.map((w) => <i key={w}>{w}</i>)}</span></b>}
            <span>{model.touch ? UI.squadHintTouch : UI.squadHint}</span>
          </div>
        )}
        {lesson && !view.card && !view.banner && view.selection.length === 0 && (
          <div class="plaque plaque-lesson" data-testid="tutorial" data-step={lesson.step} key={lesson.step}>
            <span>{lessonText(lesson, model.touch)}</span>
            <button type="button" class="lesson-skip" tabIndex={-1} data-testid="tutorial-skip"
              onClick={(e) => { letGo(e); model.skipTutorial(); }}>
              {UI.skip}
            </button>
          </div>
        )}
        {view.advice && !lesson && state.phase === 'day' && !view.card && <div class="plaque plaque-advice" key={view.advice.id} data-testid="advice" role="status">{view.advice.text}</div>}
        {view.toast && <div class="toast" key={view.toast.id} data-testid="toast">{view.toast.text}</div>}
      </div>
      {!model.touch && <div class="keys">{state.phase === 'night' ? UI.hintNight(abilityName(model.world, state)) : UI.hintDayKeys}</div>}
      {model.devBattle && <div class="dev-mark" data-testid="dev-mark">dev</div>}
    </>
  );
}
