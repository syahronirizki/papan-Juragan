// The one place that listens to keyboard, mouse and touch, and turns them into what the player means.
import { settings, type Action, type Keys, type Settings } from './settings';

// ---------------------------------------------------------------- Keyboard

type Press = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'metaKey'>;

/** These work besides the keys that were chosen, so that nobody can lock themselves out. */
const ALWAYS: Record<string, Action> = { Enter: 'main', Escape: 'menu', ArrowUp: 'next', ArrowDown: 'previous' };

export function actionFor({ key, ctrlKey, altKey, metaKey }: Press, keys: Keys): Action | null {
  if (ctrlKey || altKey || metaKey) return null; // a shortcut of the browser
  const name = key.length === 1 ? key.toLowerCase() : key;
  return (Object.keys(keys) as Action[]).find((action) => keys[action] === name) ?? ALWAYS[name] ?? null;
}

/** Where the walking keys go: to the right, and ahead. By their place on the keyboard, whatever is printed on them. */
const STEPS: Record<string, readonly [side: number, ahead: number]> = {
  KeyW: [0, 1],
  ArrowUp: [0, 1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyS: [0, -1],
  ArrowDown: [0, -1],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
};

/** All keys that are held together. No faster than one of them, and none when they cancel each other out. */
export function stepsOf(held: Iterable<string>): [side: number, ahead: number] {
  let [side, ahead] = [0, 0];
  for (const key of held) {
    side += STEPS[key]![0];
    ahead += STEPS[key]![1];
  }
  const long = Math.max(Math.hypot(side, ahead), 1);
  return [side / long, ahead / long];
}

const TYPING = 'input, select, textarea, [contenteditable]';
const PRESSED = new Set([' ', 'Enter']);

/**
 * Tells `perform` about every key that means something, and `walk` which way to go for as long as `walks` says that
 * there is something to walk on. Only the walking keys are remembered while they are down.
 */
export function listenKeys(perform: (action: Action) => void, walks: () => boolean, walk: (side: number, ahead: number) => void): void {
  const held = new Set<string>();
  const step = () => walk(...stepsOf(held));
  addEventListener('keyup', ({ code }) => held.delete(code) && step());
  // Whatever was held is let go where we cannot see it.
  const forget = () => {
    if (held.size === 0) return;
    held.clear();
    step();
  };
  addEventListener('blur', forget);
  document.addEventListener('visibilitychange', forget);

  addEventListener('keydown', (event) => {
    const target = event.target instanceof Element ? event.target : document.body;
    // The main key jumps, whichever it is. There is a second key for every direction.
    const isJump = actionFor(event, settings.value.keys) === 'main';
    if (STEPS[event.code] && walks() && !isJump && !event.ctrlKey && !event.altKey && !event.metaKey && !document.querySelector('dialog:modal')) {
      event.preventDefault();
      held.add(event.code);
      return step();
    }
    const onButton = PRESSED.has(event.key) && target.closest('button, a, summary') !== null;
    // Whoever still holds the key down has not decided anything about the next button.
    if (event.repeat && onButton) return event.preventDefault();
    if (onButton || target.closest(TYPING) || document.querySelector('dialog:modal')) return;
    const action = actionFor(event, settings.value.keys);
    if (!action || (event.repeat && action !== 'next' && action !== 'previous')) return;
    event.preventDefault();
    perform(action);
  });
  // After a click with the mouse the next Space is for the main button again, not for the one that was clicked.
  addEventListener('click', ({ detail, target }) => {
    if (detail > 0 && target instanceof Element && !target.closest('dialog')) target.closest('button')?.blur();
  });
}

// ---------------------------------------------------------------- Mouse and touch on the board

export interface Hands {
  orbit(sideways: number, upwards: number): void;
  /** Above 1 is farther away. */
  zoom(factor: number): void;
  /** A click or tap that was not a drag. From -1 to 1, as three's Raycaster wants it. */
  tap(x: number, y: number): void;
  /** The mouse is over this, with no button down. Null when it is gone. A finger never points. */
  point(at: { x: number; y: number } | null): void;
}

/** How far the camera turns for a drag of this many pixels. */
export function dragged(dx: number, dy: number, { sensitivity, invert }: Pick<Settings, 'sensitivity' | 'invert'>): [number, number] {
  const speed = invert ? -sensitivity : sensitivity;
  return [-dx * 0.006 * speed, -dy * 0.005 * speed];
}

const between = (value: number, low: number, high: number): number => Math.min(Math.max(value, low), high);

/** Drag to look around, wheel or pinch to come closer. */
export function listenPointers(canvas: HTMLCanvasElement, hands: Hands, signal: AbortSignal): void {
  const pointers = new Map<number, { x: number; y: number }>();
  let tap: { x: number; y: number } | null = null;
  const spread = (): number => {
    if (pointers.size !== 2) return 0;
    const [a, b] = pointers.values();
    return Math.hypot(a!.x - b!.x, a!.y - b!.y);
  };
  const forget = () => {
    pointers.clear();
    tap = null;
  };
  const inScene = ({ x, y }: { x: number; y: number }) => {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    return { x: ((x - left) / width) * 2 - 1, y: 1 - ((y - top) / height) * 2 };
  };

  canvas.addEventListener('pointerdown', ({ button, pointerId, clientX: x, clientY: y }) => {
    if (button !== 0) return;
    pointers.set(pointerId, { x, y });
    tap = pointers.size === 1 ? { x, y } : null;
    canvas.setPointerCapture(pointerId);
  }, { signal });
  canvas.addEventListener('pointermove', ({ pointerId, pointerType, buttons, clientX: x, clientY: y }) => {
    const pointer = pointers.get(pointerId);
    if (!pointer) return pointerType === 'mouse' && buttons === 0 ? hands.point(inScene({ x, y })) : undefined;
    if (buttons === 0) return void pointers.delete(pointerId); // let go somewhere we could not see
    // A finger is never quite still, so a few pixels are not a drag yet.
    if (tap && Math.hypot(x - tap.x, y - tap.y) < 6) return;
    tap = null;
    const before = spread();
    const [dx, dy] = [x - pointer.x, y - pointer.y];
    pointer.x = x;
    pointer.y = y;
    if (pointers.size === 1) hands.orbit(...dragged(dx, dy, settings.value));
    else if (before > 0) hands.zoom(between(before / spread(), 0.5, 2));
  }, { signal });
  canvas.addEventListener('pointerup', () => {
    if (tap) {
      const { x, y } = inScene(tap);
      hands.tap(x, y);
    }
    tap = null;
  }, { signal });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) canvas.addEventListener(type, ({ pointerId }) => pointers.delete(pointerId), { signal });
  canvas.addEventListener('pointercancel', () => (tap = null), { signal });
  canvas.addEventListener('pointerleave', () => hands.point(null), { signal });
  canvas.addEventListener('wheel', (event) => {
    if (event.ctrlKey || event.metaKey) return; // the browser's own zoom
    event.preventDefault();
    hands.zoom(Math.exp(between(event.deltaY, -200, 200) * 0.0012 * settings.value.sensitivity));
  }, { signal, passive: false });
  // Whatever was held is let go where we cannot see it.
  addEventListener('blur', forget, { signal });
  document.addEventListener('visibilitychange', forget, { signal });
}
