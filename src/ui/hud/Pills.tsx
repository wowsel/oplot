import { useEffect, useRef, useState } from 'preact/hooks';
import { STR } from '../strings';
import type { UiModel } from '../model';
import { UI } from '../strings';
import { pillsOf, spread, type Pill } from './pills';

const text = (key: string): string => (Object.hasOwn(STR, key) ? STR[key] : key);

/** The line of facts under the name, as the note shows it; used for its width too. */
function facts(p: Pill): string[] {
  if (p.ruined) return [UI.pills.ruined];
  const out = [UI.pills.level(p.level, p.maxLevel)];
  if (p.squad) out.push(UI.pills.squad(p.squad.alive, p.squad.size));
  if (p.holds !== null) out.push(UI.pills.holds(p.holds));
  if (p.income !== null) out.push(UI.pills.income(p.income));
  return out;
}

const PAD = 14;
const H = 38;
/** The width of a note from what it says: the letters of the interface are about this wide. */
const widthOf = (name: string, line: string): number => Math.ceil(Math.max(name.length * 7.4, line.length * 6.6) + PAD);

/**
 * The notes over every building at once: while Alt is held, or the button of a phone is on. They
 * follow the camera, so the places are read again on every frame while they are shown.
 */
export function Pills({ model }: { model: UiModel }) {
  const on = model.view.info === true;
  const root = useRef<HTMLDivElement>(null);
  const [, redraw] = useState(0);
  useEffect(() => {
    if (!on) return undefined;
    let frame = requestAnimationFrame(function next() {
      redraw((n) => n + 1);
      frame = requestAnimationFrame(next);
    });
    return () => cancelAnimationFrame(frame);
  }, [on]);
  if (!on) return null;
  const { state, world } = model;
  const box = root.current?.getBoundingClientRect() ?? null;
  const pills = pillsOf(state, world);
  const shown = pills.map((p) => {
    const name = text(p.nameKey);
    const list = facts(p);
    const price = p.next === 'max' ? UI.pills.max : p.next ? String(p.next.cost) : '';
    const at = model.placeOf(p.spotId);
    return { p, name, list, price, at, w: widthOf(name, [...list, price].filter(Boolean).join(' · ') + (p.next && p.next !== 'max' ? '   ' : '')) };
  }).filter((x) => x.at !== null);
  const bounds = box ? { w: box.width, h: box.height } : { w: 0, h: 0 };
  const placed = box ? spread(shown.map((x) => ({ id: x.p.spotId, x: x.at!.x - box.left, y: x.at!.y - box.top, w: x.w, h: H })), bounds) : [];
  return (
    <div class="pills" ref={root} data-testid="pills" aria-hidden="true">
      {box && shown.map((x, i) => (
        <div class={`pill ${x.p.ruined ? 'is-ruined' : ''}`} key={x.p.spotId} data-testid="pill" data-spot={x.p.spotId}
          style={{ left: `${placed[i].left}px`, top: `${placed[i].top}px`, width: `${x.w}px` }}>
          <b>{x.name}</b>
          <span>
            {x.list.join(' · ')}
            {x.p.next === 'max' && <i class="pill-max" data-testid="pill-max"> · {UI.pills.max}</i>}
            {x.p.next && x.p.next !== 'max' && <i class={`pill-price ${x.p.next.short ? 'is-short' : ''}`} data-testid="pill-price" data-short={String(x.p.next.short)}> · <em class="coin" />{x.p.next.cost}</i>}
          </span>
        </div>
      ))}
    </div>
  );
}
