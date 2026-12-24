// Keeps the screen on. A phone that locks while the others play loses the connection, and a minute later its seat to a bot.
import { effect, type ReadonlySignal } from '@preact/signals';
import { hidden } from './speaker';

/** For as long as `wanted` is true and the page can be seen. */
export function keepScreenOn(wanted: ReadonlySignal<boolean>): void {
  let lock: WakeLockSentinel | null = null;
  let asking = false;
  const letGo = (): void => {
    void lock?.release();
    lock = null; // it may take a moment to tell that it is released
  };
  const hold = async (): Promise<void> => {
    if (!wanted.value || hidden.value) return letGo();
    if (asking || lock?.released === false) return;
    asking = true;
    try {
      lock = (await navigator.wakeLock?.request('screen')) ?? null; // not every browser has it
    } catch {
      lock = null; // the battery is low, or nobody has touched the page yet
    }
    asking = false;
    if (!wanted.peek() || hidden.peek()) letGo(); // too late
  };
  effect(() => void hold());
  // Refused, or taken away to save power? The next tap asks again. That also helps where a browser wants a tap first.
  addEventListener('click', () => void hold());
}
