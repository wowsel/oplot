import { useEffect, useState } from 'preact/hooks';

/** Redraws the component whenever the model says something it shows has changed. */
export function useModel(model: { subscribe(fn: () => void): () => void }): void {
  const [, setTick] = useState(0);
  useEffect(() => model.subscribe(() => setTick((n) => (n + 1) % 1_000_000)), [model]);
}

/** A button that has been pressed must not keep the keyboard: Space and Enter belong to the game. */
export const letGo = (e: { currentTarget: EventTarget | null }): void => {
  (e.currentTarget as HTMLElement | null)?.blur();
};
