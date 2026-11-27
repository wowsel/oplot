import { incomeOf, maxHp, repairCost, shotOf, squadReport, type BuildingState, type Level, buildingAura } from '../../sim';
import type { UiModel } from '../model';
import { UI } from '../strings';
import { Offer, PaybackNote, Picture, blockedText, buildingName, gainsText, text } from './parts';
import { payback, type Payback } from './payback';
import { abilityOf, dashDamage, upgradeGains, upgradeOffer, variantWords } from './info';
import { holdLeash, holdLimits, roleWords } from '../roles';

/** The castle is raised for more than income: what part of its price the income gives back is said, and no more. */
const castleNote = (p: Payback | null) => (p && p.added > 0
  ? <p class="offer-pays" data-testid="payback-castle">{UI.castlePays(p.added, p.net + p.price, p.price)}</p>
  : null);

/**
 * A ruin: the building fell and stays fallen until it is raised for gold. It gives nothing meanwhile and
 * cannot be made better; the one thing its card offers is to raise it.
 */
function RuinCard({ model, b }: { model: UiModel; b: BuildingState }) {
  const { state, world } = model;
  const cost = repairCost(state, world, b);
  const name = b.variantId !== null ? text(`variant.${b.variantId}.name`) : text(`building.${b.kind}`);
  return (
    <>
      <header class="card-head">
        <Picture pic={model.art.building(b.kind, b.variantId, b.level)} cls="card-pic is-ruin" />
        <div class="card-title">
          <h2>{name}</h2>
          <p data-testid="ruin-line">{UI.ruinLine(buildingName(b.kind, b.variantId), b.level)}</p>
        </div>
      </header>
      <ul class="facts">
        <li class="facts-note" data-testid="ruin-note">{UI.ruinNote}</li>
      </ul>
      <div class="offers">
        <Offer title={UI.ruinRaise} note={UI.ruinRaiseNote} action={UI.raise} cost={cost} blocked={state.gold < cost ? { why: 'gold', missing: cost - state.gold } : null}
          testId="repair" pic={model.art.building(b.kind, b.variantId, b.level)}
          onTake={() => { if (model.act({ type: 'repair', spotId: b.spotId })) model.closeCard(); }} />
      </div>
    </>
  );
}

/** A building: its level and what it gives, the upgrade with its price or the reason there is none. */
export function BuildingCard({ model, b }: { model: UiModel; b: BuildingState }) {
  if (b.ruined) return <RuinCard model={model} b={b} />;
  const { state, world } = model;
  const name = b.variantId !== null ? text(`variant.${b.variantId}.name`) : text(`building.${b.kind}`);
  const face = model.art.building(b.kind, b.variantId, b.level);

  const full = maxHp(state, world, b);
  const income = incomeOf(state, world, b);
  const earns = b.kind === 'castle' || b.kind === 'mill' || b.kind === 'mine';
  const squad = squadReport(state, world, b.spotId);
  const up = upgradeOffer(state, world, b);
  const aura = buildingAura(state, world, b);
  const fire = shotOf(world, b)?.ignite ?? null;
  return (
    <>
      <header class="card-head">
        <Picture pic={face} cls="card-pic" />
        <div class="card-title">
          <h2>{name}</h2>
          <p>{buildingName(b.kind, b.variantId)} · {UI.level(b.level)}</p>
        </div>
      </header>
      <ul class="facts">
        <li>{UI.health}: {Math.ceil(b.hp)} / {full}</li>
        {earns && <li>{income > 0 ? UI.income(income) : UI.incomeNone}</li>}
        {b.kind === 'castle' && dashDamage(world, b.level, state) !== null && <li data-testid="dash-damage">{text(`ability.${abilityOf(world, state)?.kind ?? 'dash'}.damage`)}: {dashDamage(world, b.level, state)}</li>}
        {aura && <li data-testid="aura">{UI.aura(aura.radius, Math.round((1 - aura.slowMul) * 100), aura.dps)}</li>}
        {fire && <li data-testid="fire">{fire.dps[b.level - 1] > 0 ? UI.fireNow(fire.dps[b.level - 1], fire.sec) : UI.fireLater(fire.dps.findIndex((d) => d > 0) + 1)}</li>}
        {squad && <li>{text(`unit.${squad.unit}`)}. {UI.squad(squad.alive, squad.size)}{' '}
          <span class="role-tags" data-testid="role-tags">{roleWords(world.content, world.land, squad.unit).map((w) => <i key={w}>{w}</i>)}</span></li>}
        {squad && world.land.pinning === true && (world.content.units[squad.unit]?.pins ?? 0) > 0 && (
          <li data-testid="holding-rule">{state.squads[b.spotId]?.mode === 'follow' ? UI.holdingFollows : UI.holdingRule(world.content.units[squad.unit].pins!, holdLeash(world.content, world.land),
            holdLimits(world.content, squad.unit).only.map((id) => text(`unit.${id}`)), holdLimits(world.content, squad.unit).never.map((id) => text(`unit.${id}`)))}</li>
        )}
        {b.variantId !== null && <li class="facts-note">{squad && world.land.pinning === true && (world.content.units[squad.unit]?.pins ?? 0) > 0 ? text(`variant.${b.variantId}.desc`).split(/(?<=\.)\s/)[0] : variantWords(world, b.variantId)}</li>}
        {(b.kind === 'mill' || b.kind === 'mine') && <li class="facts-note" data-testid="farm-rule">{UI.farmRule}</li>}
      </ul>
      <div class="offers">
        {'target' in up ? (
          up.variants ? (
            <>
              <p class="offers-lead">{UI.chooseCastle}</p>
              {up.variants.map((v) => (
                <Offer key={v.id} title={text(`variant.${v.id}.name`)}
                  note={`${variantWords(world, v.id)} ${gainsText(upgradeGains(state, world, b, up.target, v.id))}.`}
                  action={UI.upgrade} cost={up.per![v.id].cost} blocked={up.per![v.id].blocked} testId={`upgrade-${v.id}`}
                  pic={model.art.building(b.kind, v.id, up.target)}
                  onTake={() => { model.act({ type: 'upgrade', spotId: b.spotId, variantId: v.id }); }}>
                  {castleNote(payback(state, world, b.spotId, up.target, v.id))}
                </Offer>
              ))}
            </>
          ) : (
            <Offer title={`${UI.upgrade} ${UI.toLevel(up.target)}`} note={gainsText(upgradeGains(state, world, b, up.target))}
              action={UI.upgrade} cost={up.cost} blocked={up.blocked}
              pic={model.art.building(b.kind, b.variantId, up.target as Level)}
              testId="upgrade" onTake={() => { model.act({ type: 'upgrade', spotId: b.spotId }); }}>
              {(b.kind === 'mill' || b.kind === 'mine') && <PaybackNote p={payback(state, world, b.spotId, up.target)} />}
              {b.kind === 'castle' && castleNote(payback(state, world, b.spotId, up.target))}
            </Offer>
          )
        ) : (
          <p class="offers-lead">{blockedText(up.blocked)}</p>
        )}
      </div>
    </>
  );
}
