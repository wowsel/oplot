import { useEffect, useState } from 'preact/hooks';
import { BattleSet } from './BattleSet';
import { letGo } from './hooks';
import type { UiModel } from './model';
import { LANG, otherLang, switchLang } from './lang';
import { UI } from './strings';

/** The pause: go on, the full screen, or give the battle up. Giving up asks twice. */
export function Pause({ model }: { model: UiModel }) {
  const { state, view, sound } = model;
  const [sure, setSure] = useState(false);
  const shown = view.paused && (state.phase === 'day' || state.phase === 'night');
  useEffect(() => {
    if (!shown) setSure(false);
  }, [shown]);
  if (!shown) return null;
  return (
    <div class="veil" data-testid="pause">
      <section class="panel pause">
        <h1 class="ribbon">{UI.paused}</h1>
        <div class="pause-body">
        <div class="menu">
          <button type="button" class="btn btn-gold btn-big" tabIndex={-1} data-testid="resume"
            onClick={(e) => { letGo(e); model.setPaused(false); }}>
            {UI.resume}
          </button>
          <div class="menu-pair">
            <button type="button" class="btn btn-wood" tabIndex={-1} data-testid="pause-help"
              onClick={(e) => { letGo(e); model.openHelp(); }}>
              {UI.help}
            </button>
            <button type="button" class="btn btn-wood" tabIndex={-1} data-testid="pause-fullscreen"
              onClick={(e) => { letGo(e); model.toggleFullscreen(); }}>
              {UI.fullscreen}
            </button>
          </div>
          <div class="menu-pair menu-pair-lang">
            <button type="button" class="btn btn-wood" tabIndex={-1} data-testid="quality" data-quality={model.quality}
              onClick={(e) => { letGo(e); model.toggleQuality(); }}>
              {UI.quality(model.quality === 'full')}
            </button>
            {/* The battle is saved by day; a language changed by night starts the night anew — as any reload does. */}
            <button type="button" class="btn btn-wood" tabIndex={-1} data-testid="pause-lang" lang={otherLang(LANG)}
              onClick={(e) => { letGo(e); switchLang(otherLang(LANG)); }}>
              {UI.langSwitch}
            </button>
          </div>
          <div class="menu-pair">
            <button type="button" class="btn btn-wood" tabIndex={-1} data-testid="pause-to-lands"
              onClick={(e) => { letGo(e); model.toLands(); }}>
              {UI.toLands}
            </button>
            <button type="button" class={`btn ${sure ? 'btn-red' : 'btn-wood'}`} tabIndex={-1} data-testid="surrender"
              onClick={(e) => { letGo(e); if (sure) model.surrender(); else setSure(true); }}>
              {sure ? UI.surrenderSure : UI.surrender}
            </button>
          </div>
        </div>
          {sound && (
          <div class="sound" data-testid="sound">
            <Slider label={UI.music} value={sound.music} testId="music-volume" off={sound.muted}
              onChange={(v) => model.setVolume('music', v)} />
            <Slider label={UI.sounds} value={sound.sfx} testId="sfx-volume" off={sound.muted}
              onChange={(v) => model.setVolume('sfx', v)} />
            <div class="menu-pair">
              <button type="button" class={`btn btn-wood ${sound.muted ? 'is-on' : ''}`} tabIndex={-1} data-testid="mute" data-muted={String(sound.muted)}
                onClick={(e) => { letGo(e); model.toggleMute(); }}>
                {UI.mute(sound.muted)}
              </button>
              {sound.vibration !== null && (
                <button type="button" class="btn btn-wood" tabIndex={-1} data-testid="vibration" data-on={String(sound.vibration)}
                  onClick={(e) => { letGo(e); model.toggleVibration(); }}>
                  {UI.vibration(sound.vibration)}
                </button>
              )}
            </div>
          </div>
        )}
        </div>
        <BattleSet model={model} />
        <p class="pause-note" data-testid="pause-note">{model.canResume ? UI.leaveKeeps(state.day) : UI.leaveLoses}</p>
      </section>
    </div>
  );
}

/** A volume, 0…100 in steps of ten: heard as it is moved. */
function Slider(props: { label: string; value: number; testId: string; off: boolean; onChange: (v: number) => void }) {
  const percent = Math.round(props.value * 100);
  return (
    <label class={`slider ${props.off ? 'is-off' : ''}`}>
      <span>{props.label}</span>
      <input type="range" min={0} max={100} step={10} value={percent} tabIndex={-1} data-testid={props.testId}
        onInput={(e) => props.onChange(Number((e.currentTarget as HTMLInputElement).value) / 100)} />
      <b>{percent}%</b>
    </label>
  );
}
