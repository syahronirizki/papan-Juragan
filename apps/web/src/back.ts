// The back button, and the swipe from the edge of a phone. They are for the game first: only from the entrance do they leave the page.
import { effect, type ReadonlySignal } from '@preact/signals';

const INSIDE = 'inside';
const isInside = (): boolean => history.state === INSIDE;

/**
 * As long as `inside` is true there is one more step in the history. Going back is then a call of `back`, and right
 * after it the game steps forward again, so that this works any number of times.
 */
export function catchBack(inside: ReadonlySignal<boolean>, back: () => void): void {
  /** A step that the game takes and not the player: it arrives a moment later. */
  let stepping = false;
  /** What the address bar shows at the entrance after coming out of the game. */
  let address = '';
  const settle = (): void => {
    if (stepping || inside.value === isInside()) return;
    if (inside.value) {
      // Browsers pass over a step that was made before anybody touched the page. The first touch makes it then.
      if (navigator.userActivation?.hasBeenActive !== false) history.pushState(INSIDE, '');
      return;
    }
    stepping = true;
    address = location.href;
    history.back();
  };
  effect(settle);
  for (const event of ['pointerup', 'click'] as const) addEventListener(event, settle);
  addEventListener('popstate', () => {
    if (stepping) {
      stepping = false;
      if (!isInside() && address) history.replaceState(null, '', address);
      address = '';
      return settle();
    }
    // Forward again from the entrance, where nothing is left to go to.
    const lost = isInside() && !inside.value;
    if (!isInside()) back();
    if (lost || inside.value !== isInside()) {
      stepping = true;
      history.go(lost ? -1 : 1);
    }
  });
}
