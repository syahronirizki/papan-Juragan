// What happened, in words: one sentence for an event. Shown beside the board, and read aloud by a screen reader.
import { CARDS, TILES, type GameEvent, type Seat } from '@juragan/engine';
import { language, money, t, type TextKey } from './i18n';

export interface Reader {
  /** The player at this screen, or -1. */
  me: Seat;
  name(seat: Seat): string;
}

const PAID: Record<Extract<GameEvent, { type: 'paid' }>['reason'], TextKey> = { rent: 'paidRent', tax: 'paidTax', card: 'paidCard', jam: 'paidJam', flight: 'paidFlight' };

/** Null for an event that says nothing the one beside it does not say already. */
export function sentence(event: GameEvent, { me, name }: Reader): string | null {
  /** At the beginning of a sentence, and further on. */
  const who = (seat: Seat) => (seat === me ? t('You') : name(seat));
  const whom = (seat: Seat) => (seat === me ? t('you') : name(seat));
  const at = (tile: number) => TILES[tile]!.name;
  const known: Record<string, string> = {};
  if ('seat' in event && event.seat !== null) known.who = who(event.seat);
  if ('amount' in event) known.cost = money(event.amount);
  if ('tile' in event) known.tile = at(event.tile);
  const say = (key: TextKey, more: Record<string, string | number> = {}) => t(key, { ...known, ...more });

  switch (event.type) {
    case 'turnStarted':
      return event.seat === me ? `${t('yourTurn')}.` : `${t('turn', { name: name(event.seat) })}.`;
    case 'diceRolled': {
      const [a, b] = event.dice;
      return say(a === b ? 'rolledDoubles' : 'rolled', { a, b });
    }
    case 'tokenMoved':
      return say('stopped', { tile: at(event.to) });
    case 'paid':
      return event.to === null ? say(PAID[event.reason]) : say(event.reason === 'rent' ? 'paidRent' : 'paidPlayer', { whom: whom(event.to) });
    case 'auctionEnded':
      return say(event.seat === null ? 'unsold' : 'won');
    case 'cardDrawn':
      return say('drew', { text: CARDS[event.card]!.text[language.value] });
    case 'jamLeft':
      return say(event.how === 'pass' ? 'jamPass' : event.how === 'doubles' ? 'jamDoubles' : 'jamFree');
    case 'built':
      return say('built', { level: t(`level${event.level}` as TextKey) });
    case 'tradeOffered':
    case 'tradeAccepted':
    case 'tradeRejected':
    case 'tradeCancelled':
      return t(event.type, { who: who(event.trade.from), Whom: who(event.trade.to), whom: whom(event.trade.to), from: whom(event.trade.from) });
    case 'bankrupt':
      return say('wentBankrupt');
    case 'matchEnded':
      return t('ended', { who: who(event.ranking[0]!.seat) });
    case 'flightBooked':
      return null; // just paid for
    default:
      return say(event.type);
  }
}
