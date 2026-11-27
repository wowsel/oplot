import { useEffect, useRef } from 'preact/hooks';
import type { UiModel } from '../model';

/** How far the knob travels from the middle of the joystick, in points. */
const TRAVEL = 44;

/**
 * The joystick under the finger. It appears where the finger came down; the picture is moved
 * directly, without redrawing the panels: a finger moves far more often than they change.
 */
export function Joystick({ model }: { model: UiModel }) {
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  useEffect(() => model.onStick((stick) => {
    const b = base.current;
    const k = knob.current;
    if (!b || !k) return;
    if (!stick) {
      b.style.display = 'none';
      return;
    }
    b.style.display = 'block';
    b.style.transform = `translate(${stick.ox}px, ${stick.oy}px)`;
    k.style.transform = `translate(${stick.x * TRAVEL}px, ${stick.y * TRAVEL}px)`;
  }), [model]);
  return (
    <div class="stick" ref={base} style={{ display: 'none' }} data-testid="stick">
      <div class="stick-knob" ref={knob} />
    </div>
  );
}
