// What happened, in words: one sentence for an event. Shown beside the board, and read aloud by a screen reader.
import { CARDS, rentFor, routeOf, rulesOf, TILES, type GameEvent, type ModeId, type Opening, type PublicState, type Seat, type TaxTile } from '@juragan/engine';
import { inMode, language, levelName, money, t, type TextKey } from './i18n';

/** What a player said, among the events. */
export interface Said {
  type: 'said';
  seat: Seat;
  text: string;
}

export interface Reader {
  /** The player at this screen, or -1. */
  me: Seat;
  mode: ModeId;
  name(seat: Seat): string;
}

const PAID: Record<Extract<GameEvent, { type: 'paid' }>['reason'], TextKey> = { rent: 'paidRent', tax: 'paidTax', card: 'paidCard', jam: 'paidJam', flight: 'paidFlight', interest: 'paidInterest' };

/** Null for an event that says nothing the one beside it does not say already. */
export function sentence(event: GameEvent | Said, { me, mode, name }: Reader): string | null {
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
    case 'received':
      return event.loan ? say('borrowed', { total: money(event.loan) }) : say('received');
    case 'paid':
      if (event.loan !== undefined) return say(event.loan > 0 ? 'paidLoan' : 'paidLoanOff', { left: money(event.loan) });
      if (event.dice) return say('paidRentDice', { whom: whom(event.to!), times: event.amount / event.dice, dice: event.dice });
      return event.to === null ? say(PAID[event.reason]) : say(event.reason === 'rent' ? 'paidRent' : 'paidPlayer', { whom: whom(event.to) });
    case 'auctionEnded':
      return say(event.seat === null ? 'unsold' : 'won');
    case 'cardDrawn':
      return say('drew', { text: CARDS[event.card]!.text[language.value] });
    case 'jamLeft':
      return say(event.how === 'pass' ? 'jamPass' : event.how === 'doubles' ? 'jamDoubles' : 'jamFree');
    case 'built':
      return say(inMode(mode, 'built'), { level: mode === 'klasik' ? levelName(mode, event.level).toLowerCase() : levelName(mode, event.level) });
    case 'tradeOffered':
    case 'tradeAccepted':
    case 'tradeRejected':
    case 'tradeCancelled':
      return t(event.type, { who: who(event.trade.from), Whom: who(event.trade.to), whom: whom(event.trade.to), from: whom(event.trade.from) });
    case 'bankrupt':
      return say(event.gaveUp ? 'surrendered' : 'wentBankrupt');
    case 'matchEnded':
      return t('ended', { who: who(event.ranking[0]!.seat) });
    case 'said':
      return t('said', { name: who(event.seat), text: event.text });
    case 'flightBooked':
      return null; // just paid for
    default:
      return say(event.type);
  }
}

/** The same for the list of payments, where some events have more to say than beside the board. */
export function payment(event: GameEvent | Said, reader: Reader): string | null {
  const who = (seat: Seat) => (seat === reader.me ? t('You') : reader.name(seat));
  const whom = (seat: Seat | null) => (seat === null ? t('bank') : seat === reader.me ? t('you') : reader.name(seat));
  if (event.type === 'bankrupt') return t(event.gaveUp ? 'paidLastGaveUp' : 'paidLast', { who: who(event.seat), whom: whom(event.to), cost: money(event.cash) });
  if (event.type === 'built') return t('paidBuilding', { who: who(event.seat), tile: TILES[event.tile]!.name, cost: money(event.amount) });
  if (event.type !== 'tradeAccepted') return sentence(event, reader);
  const { from, to, give, get } = event.trade;
  const [payer, payee] = give.cash > 0 ? [from, to] : [to, from];
  return t('paidTrade', { who: who(payer), whom: whom(payee), cost: money(give.cash + get.cash) });
}

/** For the sentences about the choice at the income tax. */
export const taxNumbers = ({ amount, share = 0 }: TaxTile) => ({ cost: money(amount), share: Math.round(share * 100) });

const PLACES: Record<string, TextKey> = { payday: 'salaryTile', jam: 'jamTile', market: 'pot', airport: 'airportTile' };

/** What happens on a tile that nobody can own. */
export function placeText(state: PublicState, tile: number): string | null {
  const info = TILES[tile]!;
  if (info.type === 'tax') return t(info.share ? 'taxChoice' : 'tax', taxNumbers(info));
  if (info.type === 'card') return t('cardTile');
  if (info.type === 'corner') return t(inMode(state.mode, PLACES[info.kind]!), { cost: money(info.kind === 'market' ? state.pot : rulesOf(state.mode).salary) });
  return null;
}

/**
 * For the sign above a token that has stopped: the tile, what that means, and whether its player may build everywhere
 * from now on. `state` is from before the move, and `dice` what was thrown for it, if anything.
 */
export function landing({ seat, from, to, steps }: Extract<GameEvent, { type: 'tokenMoved' }>, state: PublicState, dice: number | undefined, { me, name }: Reader): string[] {
  const info = TILES[to]!;
  const { owner, mortgaged } = state.tiles[to]!;
  const meaning = () => {
    if (!('price' in info)) return placeText(state, to)!;
    if (owner === null) return t('signFree', { cost: money(info.price) });
    const whose = owner === me ? t('landMine') : t('landOf', { name: name(owner) });
    return t(mortgaged ? 'signMortgaged' : owner === seat ? 'signOwn' : 'signRent', { whose: whose[0]!.toUpperCase() + whose.slice(1), cost: money(rentFor(state, to, dice)) });
  };
  const route = routeOf(state);
  const lap = rulesOf(state.mode).buildAfterLap && !state.players[seat]!.lapped && route.indexOf(from) + steps >= route.length;
  return [info.name, meaning(), ...(lap ? [seat === me ? t('signLapMine') : t('signLap', { name: name(seat) })] : [])];
}

/** Who threw what to begin, and who does. */
export function openingText(opening: Opening, { me, name }: Reader): string {
  const throws = opening.map((round, i) => t(i === 0 ? 'opening' : 'openingAgain', { totals: round.map(({ seat, dice: [a, b] }) => `${seat === me ? t('you') : name(seat)} ${a + b}`).join(', ') }));
  const first = opening.at(-1)!.reduce((best, one) => (one.dice[0] + one.dice[1] > best.dice[0] + best.dice[1] ? one : best)).seat;
  return [...throws, t('begins', { who: first === me ? t('You') : name(first) })].join(' ');
}

export interface Entry {
  id: number;
  event: GameEvent | Said;
}
export interface Turn {
  /** Of the first event that is known of it. */
  id: number;
  /** Null when its beginning is no longer known. */
  start: Extract<GameEvent, { type: 'turnStarted' }> | null;
  entries: Entry[];
}

/** The newest turn first, and in each the newest event first. */
export function byTurn(log: readonly Entry[]): Turn[] {
  const turns: Turn[] = [];
  for (const entry of log) {
    const start = entry.event.type === 'turnStarted' ? entry.event : null;
    if (start || turns.length === 0) turns.unshift({ id: entry.id, start, entries: [] });
    if (!start) turns[0]!.entries.unshift(entry);
  }
  return turns;
}
