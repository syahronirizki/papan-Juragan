// What this player chose. Kept in this browser, and applied the moment it changes.
import { computed, effect, signal } from '@preact/signals';
import { z } from '@juragan/protocol';
import { recall, remember } from './storage';

/** By action, as KeyboardEvent.key names them; letters in lower case. */
export const DEFAULT_KEYS = {
  main: ' ',
  decline: 'l',
  build: 'b',
  trade: 't',
  map: 'm',
  full: 'f',
  emote: 'e',
  mute: 'u',
  history: 'r',
  player: 'p',
  menu: 'Escape',
  next: 'ArrowLeft',
  previous: 'ArrowRight',
};
export type Action = keyof typeof DEFAULT_KEYS;
export type Keys = Record<Action, string>;
export const ACTIONS = Object.keys(DEFAULT_KEYS) as Action[];

const share = (usual: number) => z.number().min(0).max(1).catch(usual);
const key = (usual: string) => z.string().min(1).max(20).catch(usual);
/** An action that is new since the player chose keys may find its own one taken. Then it gets one that nobody uses. */
function untangle(keys: Keys): Keys {
  for (const action of ACTIONS)
    if (keys[action] === DEFAULT_KEYS[action] && ACTIONS.some((other) => other !== action && keys[other] === keys[action])) {
      const taken = Object.values(keys);
      keys = { ...keys, [action]: Object.values(DEFAULT_KEYS).find((key) => !taken.includes(key))! };
    }
  return keys;
}
const keys = z.object(Object.fromEntries(ACTIONS.map((action) => [action, key(DEFAULT_KEYS[action])])) as Record<Action, ReturnType<typeof key>>).transform(untangle);

const schema = z.object({
  language: z.enum(['id', 'en']).catch('id'),
  quality: z.enum(['auto', 'tinggi', 'sedang', 'rendah']).catch('auto'),
  mute: z.boolean().catch(false),
  master: share(0.8),
  music: share(0.6),
  effects: share(0.8),
  sensitivity: z.number().min(0.25).max(3).catch(1),
  invert: z.boolean().catch(false),
  /** The camera goes to everybody whose turn it is, not only to the player at this screen. */
  follow: z.boolean().catch(true),
  /** What others write themselves is shown. */
  chat: z.boolean().catch(true),
  /** `auto` follows the device. */
  motion: z.enum(['auto', 'less', 'full']).catch('auto'),
  /** How fast the board plays what happened. */
  pace: z.enum(['normal', 'fast']).catch('normal'),
  keys: keys.catch(DEFAULT_KEYS),
  /** Hints that were shown and understood. */
  seen: z.array(z.string()).catch([]),
});
export type Settings = z.infer<typeof schema>;

/** Whatever is stored, the result is complete: each part that is not usable gets its default. */
export function parseSettings(text: string | null): Settings {
  let stored: unknown;
  try {
    stored = JSON.parse(text ?? '');
  } catch {
    // nothing stored, or not by us
  }
  return schema.catch(() => schema.parse({})).parse(stored);
}

/** Gives an action a key. Whoever had that key gets the old one in exchange, so that no action is left without. */
export function bind(keys: Keys, action: Action, key: string): Keys {
  const other = ACTIONS.find((one) => keys[one] === key);
  return { ...keys, ...(other && { [other]: keys[action] }), [action]: key };
}

export const settings = signal(parseSettings(recall('settings')));
export const change = (part: Partial<Settings>): void => void (settings.value = { ...settings.value, ...part });
effect(() => remember('settings', JSON.stringify(settings.value)));

const device = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
const deviceCalm = signal(device?.matches ?? false);
device?.addEventListener('change', () => (deviceCalm.value = device.matches));

/** The player wants less motion. */
export const calm = computed(() => (settings.value.motion === 'auto' ? deviceCalm.value : settings.value.motion === 'less'));
