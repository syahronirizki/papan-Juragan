// What belongs to what: which sound an event has, which music a moment, and how many sounds may play at once.
import type { GameEvent, Seat } from '@juragan/engine';
import type { Screen } from './screen';
import type list from './sounds/sounds.json';

type Named<End extends string, File = keyof typeof list> = File extends `${infer Name}${End}` ? Name : never;
export type Effect = Named<'.wav'>;
export type Piece = Named<'.webm'>;

/** Every event has one sound at most. `null` is silent on purpose: the interface says it, or another sound follows. */
export const SOUND_OF: Record<GameEvent['type'], Effect | null> = {
  turnStarted: 'turn',
  diceRolled: 'die',
  tokenMoved: 'hop',
  salaryPaid: 'coin',
  received: 'coin',
  paid: 'coin',
  potCollected: 'coin',
  bought: 'stamp',
  auctionStarted: null,
  bidPlaced: 'bid',
  bidPassed: null,
  auctionEnded: 'gavel',
  cardDrawn: 'card',
  jammed: 'horn',
  jamRollFailed: null,
  jamLeft: 'bell',
  flightBooked: 'airport',
  flightCancelled: 'airport',
  built: 'build',
  sold: 'coin',
  mortgaged: 'plate',
  redeemed: 'plate',
  tradeOffered: 'offer',
  tradeAccepted: 'deal',
  tradeRejected: null,
  tradeCancelled: null,
  debtStarted: 'worry',
  bankrupt: 'bankrupt',
  matchEnded: 'victory',
};
/** The last seconds on the clock, and nightfall. */
export const NOT_FROM_EVENTS: readonly Effect[] = ['tick', 'lamps'];

/** What the player in seat `me` hears of this event. */
export function soundOf(event: GameEvent, me: Seat): Effect | null {
  switch (event.type) {
    case 'turnStarted':
      return event.seat === me ? SOUND_OF.turnStarted : null;
    case 'tradeOffered':
      return event.trade.to === me ? SOUND_OF.tradeOffered : null;
    case 'tokenMoved':
      if (event.by === 'flight') return 'plane';
      return event.by === 'jam' || event.seat !== me ? null : SOUND_OF.tokenMoved;
    case 'auctionEnded':
      return event.seat === null ? null : SOUND_OF.auctionEnded;
    default:
      return SOUND_OF[event.type];
  }
}

export const pieceFor = (screen: Screen, night: boolean): Piece => (screen === 'results' ? 'hasil' : screen !== 'match' ? 'menu' : night ? 'malam' : 'siang');

/** All sounds together. */
export const VOICES = 16;
interface Rule {
  /** How often it may play at the same time. */
  most: number;
  /** Seconds between two of them. */
  gap: number;
}
const USUAL: Rule = { most: 2, gap: 0.09 };
const RULES: Partial<Record<Effect, Rule>> = {
  die: { most: 4, gap: 0.035 },
  hop: { most: 3, gap: 0.07 },
  coin: { most: 5, gap: 0.045 },
};

/** Decides whether there is room for one more. */
export class Voices {
  #playing: { name: Effect; end: number }[] = [];
  readonly #last = new Map<Effect, number>();

  /** Takes a voice for as long as the sound lasts, or says no. */
  take(name: Effect, now: number, seconds: number): boolean {
    const { most, gap } = RULES[name] ?? USUAL;
    this.#playing = this.#playing.filter(({ end }) => end > now);
    if (this.#playing.length >= VOICES || this.#playing.filter((one) => one.name === name).length >= most) return false;
    if (now - (this.#last.get(name) ?? -Infinity) < gap) return false;
    this.#playing.push({ name, end: now + seconds });
    this.#last.set(name, now);
    return true;
  }
}

/**
 * Makes a piece of music go round without a click, in place. The file starts a little before the first mark, so the last
 * 10 milliseconds before the second mark can turn into the 10 milliseconds before the first.
 */
export function closeLoop(channels: Float32Array[], rate: number, loop: readonly [from: number, to: number]): void {
  const [from, to] = [Math.round(loop[0] * rate), Math.round(loop[1] * rate)];
  const length = Math.round(rate / 100);
  for (const wave of channels)
    for (let i = 1; i <= length; i++) {
      const old = (i - 1) / length;
      wave[to - i] = wave[to - i]! * old + wave[from - i]! * (1 - old);
    }
}
