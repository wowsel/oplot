import { useEffect, useState } from 'preact/hooks';
import { letGo } from './hooks';
import type { DevModel } from './model';
import { UI } from './strings';

/** The developer's panel: folded into a small button until asked for. */
export function Dev({ dev, nights }: { dev: DevModel; nights: number }) {
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState(5);
  const [readout, setReadout] = useState({ fps: 0, stepMs: 0 });
  useEffect(() => {
    if (!open) return undefined;
    const timer = setInterval(() => setReadout(dev.readout()), 500);
    return () => clearInterval(timer);
  }, [open, dev]);
  return (
    <div class={`dev ${open ? 'is-open' : ''}`} data-testid="dev">
      <button type="button" class="dev-toggle" tabIndex={-1} data-testid="dev-toggle"
        onClick={(e) => { letGo(e); setOpen(!open); }}>dev</button>
      {open && (
        <div class="dev-panel" data-testid="dev-panel">
          <b>{UI.devTitle}</b>
          <span class="dev-readout" data-testid="dev-readout">{UI.devReadout(readout.fps, readout.stepMs)}</span>
          <div class="dev-row">
            <button type="button" tabIndex={-1} data-testid="dev-day" onClick={(e) => { letGo(e); dev.jumpToDay(day); }}>{UI.devDay}</button>
            <select value={day} onChange={(e) => { setDay(Number((e.currentTarget as HTMLSelectElement).value)); letGo(e); }} data-testid="dev-day-select">
              {Array.from({ length: nights }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            </select>
          </div>
          <button type="button" tabIndex={-1} data-testid="dev-gold" onClick={(e) => { letGo(e); dev.giveGold(50); }}>{UI.devGold}</button>
          <button type="button" tabIndex={-1} data-testid="dev-speed" class={dev.speed > 1 ? 'is-on' : ''}
            onClick={(e) => { letGo(e); dev.setSpeed(dev.speed > 1 ? 1 : 4); }}>{UI.devSpeed}</button>
          <button type="button" tabIndex={-1} data-testid="dev-invulnerable" class={dev.invulnerable ? 'is-on' : ''}
            onClick={(e) => { letGo(e); dev.setInvulnerable(!dev.invulnerable); }}>{UI.devInvulnerable}</button>
          <button type="button" tabIndex={-1} data-testid="dev-log" onClick={(e) => { letGo(e); dev.exportLog(); }}>{UI.devLog}</button>
        </div>
      )}
    </div>
  );
}
