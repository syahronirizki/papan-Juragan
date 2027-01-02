import { describe, expect, it } from 'vitest';
import { createMatch, hotelsLeft, housesLeft, legalActions, mayGiveUp, reduce, rulesOf, TILES, waitingFor } from '../src/index.ts';
import type { Action, GameEvent, Goods, MatchState, ModeId, Move, Option, Rolls } from '../src/index.ts';
import { seeded } from './helpers.ts';

/** What the bank pays out (positive) or takes in (negative) with each event. All other events move money between players and the pot. */
function fromBank(event: GameEvent, mode: ModeId): number {
  switch (event.type) {
    case 'salaryPaid':
    case 'received':
    case 'sold':
    case 'mortgaged':
      return event.amount;
    case 'bought':
    case 'auctionEnded':
    case 'built':
    case 'redeemed':
      return -event.amount;
    case 'paid':
      return event.to === null && (mode === 'klasik' || event.loan !== undefined) ? -event.amount : 0;
    case 'bankrupt':
      return event.to === null && mode === 'klasik' ? -event.cash : 0;
    default:
      return 0;
  }
}

const total = (state: MatchState) => state.players.reduce((sum, player) => sum + player.cash, state.pot);

/** Plain checks: `expect` is too slow to call millions of times. */
function must(condition: boolean, what: string): void {
  if (!condition) throw new Error(what);
}

function check(state: MatchState): void {
  for (const { cash } of state.players) must(Number.isInteger(cash) && cash >= 0, `cash is ${cash}`);
  for (const { loan, out } of state.players) must(loan === undefined || (Number.isInteger(loan) && loan > 0 && loan <= 720 && out === null && state.mode !== 'klasik'), `loan is ${loan}`);
  state.tiles.forEach(({ owner, level, mortgaged }, index) => {
    must(level >= 0 && level <= (TILES[index]!.type === 'city' ? rulesOf(state.mode).maxLevel : 0), `level ${level} on tile ${index}`);
    must(!mortgaged || level === 0, `mortgaged with buildings on tile ${index}`);
    must(owner !== null || (level === 0 && !mortgaged), `unowned but not empty: tile ${index}`);
    must(owner === null || state.players[owner]!.out === null, `tile ${index} belongs to a bankrupt player`);
  });
  must(housesLeft(state) >= 0 && hotelsLeft(state) >= 0, 'more buildings than the bank has');
  const cards = [...state.decks.kabar, ...state.decks.rezeki, ...state.players.flatMap((player) => player.passes)];
  const all = state.mode === 'klasik' ? 23 : 24;
  must(cards.length === all && new Set(cards).size === all, 'a card is missing or doubled');
  must(state.mode !== 'klasik' || state.pot === 0, 'Klasik has no pot');
}

const some = (have: Goods, rolls: Rolls): Goods => ({
  cash: rolls(3) === 0 ? rolls(have.cash + 1) : 0,
  tiles: have.tiles.filter(() => rolls(4) === 0),
  passes: rolls(have.passes + 1),
});

/** Any move this option allows. May still be a trade that makes no sense, which must then be refused. */
function anyMove(option: Option, rolls: Rolls): Move {
  if (option.type === 'bid') return { type: 'bid', amount: option.min + rolls(Math.min(option.max - option.min, 60) + 1) };
  if (option.type !== 'offerTrade') return option;
  const partner = option.partners[rolls(option.partners.length)]!;
  return { type: 'offerTrade', to: partner.seat, give: some(option.have, rolls), get: some(partner, rolls) };
}

function randomMatch(seed: number): { start: MatchState; end: MatchState; actions: Action[] } {
  const rolls = seeded(seed);
  const mode = (['cepat', 'normal', 'tuntas', 'klasik'] as ModeId[])[seed % 4]!;
  const start = createMatch({ mode, players: ['a', 'b', 'c', 'd'].slice(0, 2 + (seed % 3)) }, rolls);
  const actions: Action[] = [];
  let state = start;
  for (let i = 0; i < 1500 && state.step.type !== 'over'; i++) {
    const seats = waitingFor(state);
    const seat = seats[rolls(seats.length)]!;
    const options = legalActions(state, seat);
    const move: Move = mayGiveUp(state, seat) && rolls(300) === 0 ? { type: 'giveUp' } : anyMove(options[rolls(options.length)]!, rolls);
    const action = { ...move, seat };
    // Every action gets its own numbers, so the list can be replayed.
    const result = reduce(state, action, seeded(seed * 10_000 + actions.length));
    if (!result.ok) {
      must(action.type === 'offerTrade', `${action.type} was offered but refused`);
      continue;
    }
    actions.push(action);
    const bank = result.events.reduce((sum, event) => sum + fromBank(event, mode), 0);
    must(total(result.state) - total(state) === bank, `${action.type} changed the total by something other than the bank`);
    must(result.state.revision === state.revision + 1, 'revision');
    check(result.state);
    state = result.state;
  }
  return { start, end: state, actions };
}

describe('random legal play', () => {
  it('only changes the total through the bank, and never breaks the state', () => {
    let finished = 0;
    const gaveUp = new Set<ModeId>();
    const loans = { borrow: 0, repay: 0 };
    for (let seed = 0; seed < 120; seed++) {
      const { end, actions } = randomMatch(seed);
      if (end.step.type === 'over') finished++;
      if (actions.some(({ type }) => type === 'giveUp')) gaveUp.add(end.mode);
      for (const { type } of actions) if (type === 'borrow' || type === 'repay') loans[type]++;
    }
    expect(finished).toBeGreaterThan(20);
    expect(gaveUp.size).toBe(4); // it happened in every mode
    expect(Math.min(loans.borrow, loans.repay)).toBeGreaterThan(20);
  }, 60_000);

  it('replays to the identical state from the same seed and actions', () => {
    for (let seed = 0; seed < 10; seed++) {
      const { start, end, actions } = randomMatch(seed);
      const replayed = actions.reduce((state, action, i) => {
        const result = reduce(state, action, seeded(seed * 10_000 + i));
        if (!result.ok) throw new Error('refused on replay');
        return result.state;
      }, start);
      expect(replayed).toEqual(end);
    }
  }, 60_000);
});
