import { useState } from 'preact/hooks';
import { BattleSet, RecordSet } from './BattleSet';
import { letGo } from './hooks';
import type { UiModel } from './model';
import { scoreBonusPct } from '../sim';
import { battleParts, nightLoss, timesOf } from './score';
import { UI } from './strings';
import { text } from './cards/parts';
import { gateFace } from './hud/gates';

/** The end of a battle: won or lost, the score night by night, the record, and the way to play again. */
/**
 * The hardest night in words. The night the castle was left weakest; a castle never hurt has no such
 * night (it used to be told as the first, «left with 100%»): then the night that cost the most points,
 * and with nothing lost at all, that the castle was never touched.
 */
export function hardestLine(hardest: { night: number; castleLeft: number }, losses: readonly number[]): string {
  if (Math.round(hardest.castleLeft * 100) < 100) return UI.hardestNight(hardest.night, Math.round(hardest.castleLeft * 100));
  let worst = -1;
  for (let i = 0; i < losses.length; i += 1) if (losses[i] > 0 && (worst < 0 || losses[i] > losses[worst])) worst = i;
  return worst < 0 ? UI.castleUntouched : UI.hardestByLoss(worst + 1, losses[worst]);
}

export function Result({ model }: { model: UiModel }) {
  const { state, record } = model;
  if (state.phase !== 'won' && state.phase !== 'lost') return null;
  const won = state.phase === 'won';
  const total = state.nightScores.reduce((a, b) => a + b, 0);
  // What each night's score was made of, where the night was seen to its end and the numbers agree.
  const parts = state.nightScores.map((s, i) => {
    const p = model.stats.nights?.[i];
    return p && p.score === s ? p : null;
  });
  const known = parts.every((p) => p !== null) && parts.length > 0;
  // The mutations multiply every night's score: the multiplier is the loadout's, told beside the parts.
  const pct = scoreBonusPct(model.world.content, state.loadout, state.landId);
  const sums = battleParts(parts.filter((p) => p !== null));
  const { nightScoreKingFall, nightScoreBuildingLost } = model.world.content.economy;
  const advice = model.lostAdvice ?? null;
  // A press on a night (the pointer over it, at a desk) says what its score was made of.
  const [asked, setAsked] = useState<number | null>(null);
  const whyOf = (i: number): string | null => {
    const p = parts[i];
    if (!p) return null;
    return [
      UI.nightN(i + 1), UI.heldLine(p.held),
      p.kingFalls > 0 ? UI.lostToFalls(p.kingFalls, p.fallPenalty) : '',
      p.buildingsLost > 0 ? UI.lostToBuildings(p.buildingsLost, p.buildingPenalty) : '',
      p.held === p.score ? UI.nothingLost : '',
    ].filter(Boolean).join(' · ');
  };
  const why = asked !== null ? whyOf(asked) : null;
  return (
    <div class="veil" data-testid="result" data-result={state.phase}>
      <section class={`panel result ${won ? 'is-won' : 'is-lost'}`}>
        <h1 class="ribbon">{won ? UI.won : UI.lost}</h1>
        <p class="result-note">{won ? UI.wonNote : UI.lostNote(state.day)}</p>
        <BattleSet model={model} />
        {advice && <p class="result-advice" data-testid="result-advice">{UI.lostAdvice(advice.gateId !== null ? gateFace(model.gates, advice.gateId).name.toLowerCase() : null, advice.first ? (advice.first.variantId !== null ? text(`variant.${advice.first.variantId}.name`) : text(`building.${advice.first.kind}`)).toLowerCase() : null)}</p>}
        {state.nightScores.length > 0 && (
          <>
            <h3>{UI.scoreByNight}</h3>
            <ol class="scores">
              {state.nightScores.map((s, i) => (
                <li key={i} class={`${parts[i] && nightLoss(parts[i]!) > 0 ? 'has-loss' : ''} ${asked === i ? 'is-asked' : ''}`} data-testid={`night-${i + 1}`}
                  title={whyOf(i) ?? undefined} onClick={() => setAsked(asked === i ? null : i)} onPointerEnter={(e) => { if (e.pointerType === 'mouse') setAsked(i); }}>
                  <span>{UI.nightN(i + 1)}</span>
                  {parts[i] && nightLoss(parts[i]!) > 0 && (
                    <small data-testid="night-loss">
                      <span class="loss-short">−{nightLoss(parts[i]!)}</span>
                      <span class="loss-long">{[
                        UI.heldLine(parts[i]!.held),
                        parts[i]!.kingFalls > 0 ? UI.lostToFalls(parts[i]!.kingFalls, parts[i]!.fallPenalty) : '',
                        parts[i]!.buildingsLost > 0 ? UI.lostToBuildings(parts[i]!.buildingsLost, parts[i]!.buildingPenalty) : '',
                        pct > 0 ? timesOf(pct) : '',
                      ].filter(Boolean).join(' · ')}</span>
                    </small>
                  )}
                  <b>{s}</b>
                </li>
              ))}
            </ol>
            {why && <p class="night-why" data-testid="night-why" role="status">{why}</p>}
          </>
        )}
        <h3>{UI.statsTitle}</h3>
        <dl class="stats" data-testid="stats">
          <div><dt>{UI.statSlain}</dt><dd data-testid="stat-slain">{model.stats.slain}</dd></div>
          <div><dt>{UI.statGold}</dt><dd>{model.stats.gold}</dd></div>
          <div><dt>{UI.statBuilt}</dt><dd>{model.stats.built}</dd></div>
          <div><dt>{UI.statUpgraded}</dt><dd>{model.stats.upgraded}</dd></div>
          <div><dt>{UI.statKingFalls}</dt><dd>{UI.times(model.stats.kingFalls)}</dd></div>
          {model.stats.hardest && (
            <div class="stats-wide"><dt>{UI.statHardest}</dt>
              <dd data-testid="stat-hardest">{hardestLine(model.stats.hardest, parts.map((p) => (p ? nightLoss(p) : 0)))}</dd></div>
          )}
        </dl>
        <p class="result-total">
          {UI.total}: <b data-testid="total-score">{total}</b>
          {record.isNew && <span class="result-new" data-testid="new-record">{UI.newRecord}</span>}
        </p>
        {known && (sums.penalties > 0 || pct > 0) && (
          <p class="result-parts" data-testid="total-parts">
            {sums.penalties > 0 ? UI.totalParts(sums.held, sums.penalties) : UI.totalHeld(sums.held)}
            {pct > 0 && <span data-testid="total-times">{UI.timesForMutations(timesOf(pct))}</span>}
          </p>
        )}
        <p class="result-rule" data-testid="score-rule">{model.world.land.march ? UI.scoreRuleMarch : UI.scoreRule(nightScoreKingFall, nightScoreBuildingLost)}</p>
        <p class="result-record" data-testid="result-record">
          {model.devBattle ? UI.devBattle : record.best !== null ? UI.record(record.best) : UI.noRecord}
          {/* A record just set was set with the perks named above: said once. */}
          {!model.devBattle && record.best !== null && !record.isNew && model.loadoutNamed && <RecordSet perks={record.perks} mutations={record.mutations} content={model.world.content} elsewhere />}
        </p>
        {record.landOpened && <p class="result-opened" data-testid="land-opened" data-land={record.landOpened}>{UI.landOpened(text(`land.${record.landOpened}`))}</p>}
        <div class="menu menu-row">
          <button type="button" class="btn btn-gold btn-big" tabIndex={-1} data-testid="again"
            onClick={(e) => { letGo(e); model.restart(); }}>
            {UI.again}
          </button>
          <button type="button" class="btn btn-wood" tabIndex={-1} data-testid="to-lands"
            onClick={(e) => { letGo(e); model.toLands(); }}>
            {UI.toLands}
          </button>
        </div>
      </section>
    </div>
  );
}
