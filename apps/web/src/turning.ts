// Keeps the page at its normal size and in its place. While a phone turns, its browser may enlarge the page, show it
// smaller or push it aside, and an app on the home screen of an iPhone then stays that way.
import { effect, type ReadonlySignal } from '@preact/signals';

/** So long after a turn the browser may still change its mind, in milliseconds. */
const TURNING = 2000;

const meta = document.querySelector<HTMLMetaElement>('meta[name=viewport]')!;
const usual = meta.content;
let writes = 0;
let held = false;
function upTo(scale: number): void {
  held = scale < 2;
  meta.content = `${usual}, maximum-scale=${scale}`;
  document.body.style.minHeight = `${1 + (writes++ % 2)}px`; // Chrome looks at a new limit only when something moves. The page is taller than that anyway
}

let until = 0;
let next: ReturnType<typeof setTimeout> | undefined;

function look(): void {
  // To whoever is writing, the browser itself shows the field above the keyboard.
  if ((scrollX || scrollY) && !document.activeElement?.matches('input:not([type=radio], [type=checkbox], [type=range])')) scrollTo(0, 0);
  // A little different every time, because a browser that has read a limit before does nothing about it.
  if (Math.abs(visualViewport!.scale - 1) > 0.01) upTo(1 + (writes % 2) / 1000);
  if (performance.now() < until) next = setTimeout(look, 100);
  else leave();
}

function leave(): void {
  clearTimeout(next);
  if (held) upTo(5); // as far as browsers go by themselves: from now on two fingers can enlarge the page again
}

function settle(): void {
  until = performance.now() + TURNING;
  clearTimeout(next);
  look();
}

/** After every turn, and when `wanted` becomes true: where two fingers belong to the board, nobody could undo it themselves. */
export function keepSize(wanted: ReadonlySignal<boolean>): void {
  matchMedia('(orientation: portrait)').addEventListener('change', settle);
  addEventListener('orientationchange', settle); // some phones give only one of the two signals, or this one later
  effect(() => void (wanted.value && settle()));
  // Whoever puts two fingers on the lobby or a dialog wants it larger, also right after a turn.
  addEventListener('touchstart', ({ touches }) => void (touches.length > 1 && !wanted.value && leave()), { passive: true });
}
