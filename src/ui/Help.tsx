import { GROUP_ORDER, opens } from './loadout/groups';
import { STR } from './strings';
import { mutationScorePct, type BuildingKind, type Content } from '../sim';
import { Picture } from './cards/parts';
import { letGo } from './hooks';
import type { UiArt } from './model';
import { UI } from './strings';
import { allRoles, holdLeash } from './roles';

const lower = (t: string): string => t.charAt(0).toLowerCase() + t.slice(1);
const text = (key: string): string => (Object.hasOwn(STR, key) ? STR[key] : key);

/** The buildings, in the order the player meets them; the castle and the wall are told apart. */
const BUILDINGS: readonly BuildingKind[] = ['tower', 'archers', 'infantry', 'mill', 'mine', 'wall', 'castle'];
/** The buildings that keep a squad. */
const SQUAD_KINDS: readonly BuildingKind[] = ['archers', 'infantry'];
const ENEMIES = ['marauder', 'hound', 'armored', 'ram', 'bat', 'brute', 'chief'] as const;

/** «Как играть»: the idea, the controls, the buildings and the enemies, the levels. One panel that scrolls. */
export function Help(props: { content: Content; art: UiArt; touch: boolean; perks?: boolean; /** The land of the battle the screen was opened over, if any. */ landId?: string | null; onClose: () => void }) {
  const { content, art } = props;
  const lands = Object.values(content.lands);
  // Opened over a battle on a land of the march, the screen says first that the rules there are other.
  const here = props.landId ? content.lands[props.landId] : undefined;
  // The rules of a land of the march; where infantry holds enemies on the road (the land's own switch), with the holding in the game's numbers.
  const houseOf = (unitId: string): string => {
    for (const kind of SQUAD_KINDS) for (const v of content.buildings[kind].variants) if (v.squad?.unit === unitId) return text(`variant.${v.id}.name`);
    return text(`unit.${unitId}`);
  };
  const marchLines = (land: Content['lands'][string]): readonly string[] => {
    if (land.pinning !== true) return UI.helpMarch(text(`land.${land.id}`));
    const units = Object.entries(content.units);
    // Where tar only covers and a catapult's stones light the covered, the land's towers are told as the chain they are.
    const towers = content.buildings.tower.variants;
    const tars = towers.some((v) => v.aura?.march?.tarSec !== undefined);
    const fireFrom = (towers.find((v) => v.attack?.march?.ignite)?.attack?.march?.ignite?.dps.findIndex((d) => d > 0) ?? -1) + 1;
    const chain = tars && fireFrom > 0 ? [UI.helpChain(fireFrom)] : [];
    return [...UI.helpMarchHolding(
      text(`land.${land.id}`),
      units.filter(([, u]) => (u.pins ?? 0) > 0).map(([id, u]) => ({ name: text(`unit.${id}`), hands: u.pins! })),
      units.filter(([, u]) => (u.pinCost ?? 1) > 1).map(([id, u]) => ({ name: text(`unit.${id}`), hands: u.pinCost! })),
      // Those only some soldiers hold: the soldiers by the name of their house, where they have one.
      units.filter(([, u]) => u.pinOnlyBy !== undefined).map(([id, u]) => ({ enemy: text(`unit.${id}`), by: u.pinOnlyBy!.map(houseOf) })),
      holdLeash(content, land),
    ), ...chain];
  };
  // The perk that puts houses of an order where towers stood, if the game has one: its men are told of with the perks.
  const order = Object.keys(content.mods).find((id) => (content.mods[id].flags ?? []).includes('unlock.mages'));
  const mutations = Object.values(content.mods).filter((m) => m.kind === 'mutation' && Object.hasOwn(STR, `mutation.${m.id}.name`));
  // The variants a perk opens are told of by the perk, not here.
  const variants = (kind: BuildingKind): string => content.buildings[kind].variants.filter((v) => !v.locked)
    .map((v) => `${text(`variant.${v.id}.name`)} — ${lower(text(`variant.${v.id}.desc`).replace(/\.$/, ''))}`).join('; ');
  const keys = (rows: [string, string][]) => (
    <dl class="help-keys">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
  );
  return (
    <div class="veil veil-help" data-testid="help">
      <section class="panel help" role="dialog" aria-label={UI.help}>
        <button type="button" class="card-close" tabIndex={-1} aria-label={UI.close} data-testid="help-close"
          onClick={(e) => { letGo(e); props.onClose(); }}>×</button>
        <h1 class="ribbon">{UI.help}</h1>
        <div class="help-body" data-testid="help-body">
          {here?.march && (
            <div class="help-march" data-testid="help-march-here">
              {marchLines(here).map((line) => <p key={line}>{line}</p>)}
            </div>
          )}
          {UI.helpIdea.map((line) => <p class="help-idea" key={line}>{line}</p>)}

          <h3>{UI.helpRulesTitle}</h3>
          <ul class="help-rules" data-testid="help-rules">
            {UI.helpRules({
              fall: content.economy.nightScoreKingFall, building: content.economy.nightScoreBuildingLost,
              respawn: content.king?.respawnSec ?? 0, grow: content.king?.respawnGrowSec ?? 0, max: content.king?.respawnMaxSec ?? 0,
              targets: content.units[content.king?.unit ?? 'king']?.attack?.maxTargets ?? 3,
            }).map((line) => <li key={line}>{line}</li>)}
          </ul>

          <h3>{UI.helpControls}</h3>
          <div class="help-two">
            <div class={props.touch ? 'is-other' : ''}><h4>{UI.helpDesk}</h4>{keys(UI.helpKeys)}</div>
            <div class={props.touch ? '' : 'is-other'}><h4>{UI.helpTouch}</h4>{keys(UI.helpTouchKeys)}</div>
          </div>

          <h3>{UI.helpBuildings}</h3>
          <ul class="help-list" data-testid="help-buildings">
            {BUILDINGS.map((kind) => (
              <li key={kind}>
                <Picture pic={art.building(kind, kind === 'castle' ? null : content.buildings[kind].variants[0]?.id ?? null, 1)} cls="help-pic" />
                <p><b>{text(`building.${kind}`)}.</b>{' '}
                  {kind === 'castle' ? `${UI.helpCastle} ${variants(kind)}.`
                    : kind === 'wall' ? `${text('variant.wall.desc')}`
                      : `${variants(kind)}.`}</p>
              </li>
            ))}
          </ul>

          <h3>{UI.helpSquads}</h3>
          <p class="help-idea">{UI.helpSquadsLead}</p>
          <ul class="help-list" data-testid="help-squads">
            {SQUAD_KINDS.flatMap((kind) => content.buildings[kind].variants.filter((v) => v.squad && (!v.locked || props.perks)).map((v) => (
              <li key={v.id}>
                <Picture pic={art.unit(v.squad!.unit)} cls="help-pic" />
                <p><b>{text(`variant.${v.id}.name`)}.</b>{' '}
                  {allRoles(content, v.squad!.unit).map((r) => `${UI.roles[r].charAt(0).toUpperCase()}${UI.roles[r].slice(1)}: ${UI.roleLines[r]}`).join('. ')}.</p>
              </li>
            )))}
          </ul>

          <h3>{UI.helpEnemies}</h3>
          <ul class="help-list" data-testid="help-enemies">
            {ENEMIES.filter((e) => Object.hasOwn(content.units, e)).map((e) => (
              <li key={e}>
                <Picture pic={art.unit(e)} cls="help-pic" />
                <p><b>{text(`unit.${e}`)}.</b> {UI.helpEnemy[e]}</p>
              </li>
            ))}
          </ul>

          {props.perks && <>
            <h3>{UI.loadout.helpTitle}</h3>
            <ul class="help-rules" data-testid="help-loadout">{UI.loadout.helpLines(
              GROUP_ORDER.map((g) => UI.loadout.groups[g].toLowerCase()).join(', '),
              Object.keys(props.content.mods).filter((id) => opens(props.content, id).length > 0)
                .map((id) => `${UI.quoted(text(`perk.${id}.name`))} — ${opens(props.content, id).map((o) => text(`variant.${o.variantId}.name`)).join(` ${UI.and} `)}`).join('; '),
            ).map((line) => <li key={line}>{line}</li>)}</ul>
            {order && <>
              <h4 class="help-sub">{UI.loadout.helpOrderTitle(text(`perk.${order}.name`))}</h4>
              <ul class="help-list" data-testid="help-order">
                {(['mage', 'cleric', 'berserker', 'sheep'] as const).filter((unit) => unit !== 'berserker' || Object.hasOwn(content.units, unit)).map((unit) => (
                  <li key={unit}>
                    <Picture pic={art.unit(unit)} cls="help-pic" />
                    <p>{UI.loadout.helpOrder[unit]}</p>
                  </li>
                ))}
              </ul>
            </>}
            {mutations.length > 0 && <>
              <h3>{UI.loadout.helpMutationsTitle}</h3>
              <ul class="help-rules" data-testid="help-mutations">{UI.loadout.helpMutations(
                content.economy.loadoutLimits?.mutations ?? mutations.length,
                mutations.map((m) => `${UI.quoted(text(`mutation.${m.id}.name`))} +${mutationScorePct(content, m.id, props.landId ?? undefined)}% — ${lower(text(`mutation.${m.id}.desc`).split('. ')[0].replace(/\.$/, ''))}`).join('; '),
              ).map((line) => <li key={line}>{line}</li>)}</ul>
            </>}
          </>}

          {lands.length > 1 && <>
            <h3>{UI.helpLands}</h3>
            <ul class="help-rules" data-testid="help-lands">
              <li>{UI.helpLandsLine(text(`land.${lands[0].id}`))}</li>
              {lands.map((land) => <li key={land.id} data-land={land.id}><b>{text(`land.${land.id}`)}.</b> {text(`land.${land.id}.desc`)}</li>)}
              {lands.filter((land) => land.march && land !== here).map((land) => (
                <li key={`${land.id}-march`} data-testid="help-march">{marchLines(land).join(' ')}</li>
              ))}
            </ul>
          </>}

          <h3>{UI.helpLevels}</h3>
          <p>{UI.helpLevelsLine}</p>
        </div>
        <div class="menu menu-row">
          <button type="button" class="btn btn-gold" tabIndex={-1} data-testid="help-done"
            onClick={(e) => { letGo(e); props.onClose(); }}>{UI.close}</button>
        </div>
      </section>
    </div>
  );
}
