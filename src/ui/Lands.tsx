import { useState } from 'preact/hooks';
import { STR } from './strings';
import { Picture } from './cards/parts';
import { letGo } from './hooks';
import { RecordSet } from './BattleSet';
import type { MenuModel } from './model';
import { LANG, otherLang, switchLang } from './lang';
import { UI } from './strings';

const text = (key: string, fallback: string): string => (Object.hasOwn(STR, key) ? STR[key] : fallback);

/**
 * The picture of a land on its card: a small picture of its own, made from the land's painted
 * ground with the castle on it (tools/cards). It does not wait for the art of the battle. Only when
 * the file is not there is the land drawn in a few strokes instead.
 */
function LandPicture({ landId }: { landId: string }) {
  const [missing, setMissing] = useState(false);
  return (
    <div class={`land-picture ${missing ? '' : 'is-painted'}`} aria-hidden="true" data-testid="land-picture">
      {missing
        ? <><span class="land-road" /><span class="land-river" /><span class="land-castle" /></>
        : <img class="land-card-pic" src={`./cards/${landId}.webp`} alt="" width="360" height="240" draggable={false}
            data-testid="land-card-pic" onError={() => setMissing(true)} />}
    </div>
  );
}

/** The first screen: the lands in the order of their ladder, each with its record and the way into battle — or what opens it. */
export function Lands({ model }: { model: MenuModel }) {
  const { saved } = model;
  const [settings, setSettings] = useState(false);
  const ground = model.art.ground;
  const hero = ground ? model.art.building('castle', null, 3) ?? model.art.building('castle', null, 1) : null;
  const savedName = saved ? text(`land.${saved.landId}`, saved.landId) : '';
  return (
    <div class={`lands ${model.lands.length > 2 ? 'has-many' : ''}`} data-testid="lands" style={ground ? { '--ground': `url("${ground}")` } : undefined}>
      <div class="lands-dusk" aria-hidden="true" />
      <header class="lands-head">
        <h1>{UI.title}</h1>
        <p><span>{UI.tagline}</span></p>
      </header>
      {/* The castle at dusk, its windows lit: what the nights are fought for. */}
      {hero && <div class="lands-hero" aria-hidden="true"><Picture pic={hero} cls="lands-hero-pic" /></div>}
      {model.notices.map((n) => <p class="lands-notice" key={n} data-testid="notice">{n}</p>)}
      <div class={`lands-list ${model.lands.length > 2 ? 'is-many' : ''}`} data-testid="lands-list">
        {model.lands.map((land) => {
          const waiting = saved !== null && saved.landId === land.id;
          return (
            <section class={`panel land ${land.soon ? 'is-soon' : ''}`} key={land.id} data-testid={`land-${land.id}`}>
              <LandPicture landId={land.id} />
              <div class="land-text">
                <h2>{text(`land.${land.id}`, land.id)}</h2>
                {/* Its place in the ladder of lands: each next one is harder. */}
                {land.step !== undefined && (land.steps ?? 0) > 1 && <p class="land-step" data-testid="land-step" data-step={land.step}>{UI.landStep(land.step, land.steps!)}</p>}
                <p class="land-desc">{text(`land.${land.id}.desc`, UI.landNote)}</p>
                {/* Where the description has no room (a phone), a land of the march still says what it is. */}
                {land.march && <p class="land-march" data-testid="land-march">{land.holding ? UI.landMarchHolding : UI.landMarch}</p>}
                {!land.soon && <p class="land-record" data-testid="record">{land.record !== null ? UI.record(land.record) : UI.noRecord}{land.record !== null && model.loadoutsOpen && <RecordSet perks={land.recordPerks} content={model.battle.world.content} />}
                  {/* The mutations the record was set with: their icons beside it. */}
                  {land.record !== null && (land.recordMutations?.length ?? 0) > 0 && (
                    <span class="record-muts" data-testid="record-mutations" title={land.recordMutations!.map((id) => STR[`mutation.${id}.name`] ?? id).join(', ')}>
                      {land.recordMutations!.map((id) => {
                        const icon = model.art.icon?.(`mutation.${id}`) ?? null;
                        return icon
                          ? <img key={id} class="record-mut" src={icon.url} alt={STR[`mutation.${id}.name`] ?? id} draggable={false} data-mutation={id} />
                          : <b key={id} class="record-mut is-letter" data-mutation={id}>{(STR[`mutation.${id}.name`] ?? id).charAt(0)}</b>;
                      })}
                    </span>
                  )}</p>}
              </div>
              <div class="land-actions">
                {land.soon ? (
                  // A land a victory opens says which victory; one that simply is not open yet, that it is to come.
                  land.lockedBy
                    ? <p class="land-soon land-locked" data-testid="soon" data-locked-by={land.lockedBy}>{UI.landLocked(text(`land.${land.lockedBy}`, land.lockedBy))}</p>
                    : <p class="land-soon" data-testid="soon">{UI.soon}</p>
                ) : waiting ? (
                  <>
                    <button type="button" class="btn btn-gold btn-big" tabIndex={-1} data-testid="continue"
                      onClick={(e) => { letGo(e); model.play(land.id, 'continue'); }}>
                      {UI.continueDay(saved.day)}
                    </button>
                    <button type="button" class="btn btn-wood" tabIndex={-1} data-testid="new-battle"
                      onClick={(e) => { letGo(e); model.choose(land.id); }}>
                      {UI.newBattle}
                    </button>
                  </>
                ) : (
                  <button type="button" class="btn btn-gold btn-big" tabIndex={-1} data-testid="play"
                    onClick={(e) => { letGo(e); model.choose(land.id); }}>
                    {UI.inBattle}
                  </button>
                )}
                {saved !== null && !waiting && !land.soon && <p class="land-replaces" data-testid="replaces"><span class="replaces-long">{UI.replacesSaved(savedName)}</span><span class="replaces-short">{UI.replacesShort}</span></p>}
              </div>
            </section>
          );
        })}
      </div>
      {model.replays && (
        <button type="button" class="lands-help lands-settings" tabIndex={-1} data-testid="settings-open"
          onClick={(e) => { letGo(e); setSettings(true); }}>
          {UI.settings}
        </button>
      )}
      {model.replays && settings && (
        <div class="veil veil-settings" data-testid="settings">
          <section class="panel settings">
            <h1 class="ribbon">{UI.settings}</h1>
            <button type="button" class={`btn btn-wood ${model.replays.on ? 'is-on' : ''}`} tabIndex={-1} data-testid="replays-switch" data-on={String(model.replays.on)}
              onClick={(e) => { letGo(e); model.replays!.setOn(!model.replays!.on); }}>
              {UI.replaysSwitch(model.replays.on)}
            </button>
            <p class="settings-note" data-testid="replays-note">{UI.replaysNote}</p>
            <label class="settings-nick">
              <span>{UI.nickLabel}</span>
              {/* The keys typed here are the name's, not the game's. */}
              <input type="text" maxLength={24} value={model.replays.nick} data-testid="nick" autocomplete="off" spellcheck={false}
                onInput={(e) => model.replays!.setNick((e.currentTarget as HTMLInputElement).value)}
                onKeyDown={(e) => e.stopPropagation()} onKeyUp={(e) => e.stopPropagation()} />
            </label>
            <div class="menu menu-row">
              <button type="button" class="btn btn-gold" tabIndex={-1} data-testid="settings-close"
                onClick={(e) => { letGo(e); setSettings(false); }}>
                {UI.close}
              </button>
            </div>
          </section>
        </div>
      )}
      {/* The other language, by its own name: one press, and the page comes anew in it. */}
      <button type="button" class="lands-help lands-lang" tabIndex={-1} data-testid="lang" lang={otherLang(LANG)}
        onClick={(e) => { letGo(e); switchLang(otherLang(LANG)); }}>
        {UI.langSwitch}
      </button>
      <button type="button" class="lands-help" tabIndex={-1} data-testid="help-open"
        onClick={(e) => { letGo(e); model.battle.openHelp(); }}>
        {UI.help}
      </button>
      {!model.battle.touch && (
        <button type="button" class="btn btn-wood lands-full" tabIndex={-1} data-testid="fullscreen"
          onClick={(e) => { letGo(e); model.toggleFullscreen(); }}>
          {UI.fullscreen}
        </button>
      )}
    </div>
  );
}
