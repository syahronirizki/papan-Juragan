import { afterEach, beforeEach, expect } from 'vitest';
import { createMatch, DECKS, reduce, routeOf, rulesOf, tileAhead, tileIndex } from '../src/index.ts';
import type { GameEvent, MatchState, ModeId, Move, Rolls, Seat } from '../src/index.ts';

/** Repeatable random numbers (mulberry32). */
export function seeded(seed: number): Rolls {
  let a = seed;
  return (limit) => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * limit);
  };
}

/** Dice that show exactly these values, in order. Anything more is a mistake in the test. */
export function dice(...values: number[]): Rolls {
  return (limit) => {
    const value = values.shift();
    if (limit !== 6 || value === undefined) throw new Error('the engine asked for an unexpected random value');
    return value - 1;
  };
}
const noDice = dice();

/** For tests about going bankrupt: the bank of Normal lends nothing while they run, so nobody is saved. loan.test.ts has the loans. */
export function noLoans(): void {
  const rules = rulesOf('normal');
  const { loanLimit } = rules;
  beforeEach(() => void (rules.loanLimit = 0));
  afterEach(() => void (rules.loanLimit = loanLimit));
}

/** A started match with nothing owned, 1,200 cash each and the decks in file order. */
export function blank(players = 2, mode: ModeId = 'normal'): MatchState {
  const state = createMatch({ mode, players: ['a', 'b', 'c', 'd'].slice(0, players) }, seeded(1));
  for (const tile of state.tiles) tile.owner = null;
  for (const player of state.players) player.cash = 1200;
  state.decks = { kabar: [...DECKS.kabar], rezeki: [...DECKS.rezeki] };
  return state;
}

export function own(state: MatchState, seat: Seat, ...ids: string[]): void {
  for (const id of ids) tile(state, id).owner = seat;
}

export function tile(state: MatchState, id: string) {
  return state.tiles[tileIndex(id)]!;
}

/** Makes this card the next one drawn. */
export function nextCard(state: MatchState, card: string): void {
  for (const deck of Object.values(state.decks)) {
    if (deck.includes(card)) deck.unshift(...deck.splice(deck.indexOf(card), 1));
  }
}

/** Applies a move that must be allowed. Freezes the input, so any mutation throws. */
export function play(state: MatchState, seat: Seat, move: Move, rolls: Rolls = noDice): { state: MatchState; events: GameEvent[] } {
  const result = reduce(deepFreeze(structuredClone(state)), { ...move, seat }, rolls);
  if (!result.ok) throw new Error(`${move.type} by seat ${seat} was refused during "${result.error.step}"`);
  expect(JSON.parse(JSON.stringify(result.state))).toEqual(result.state);
  return { state: structuredClone(result.state), events: result.events };
}

/** The move must be refused and leave the state alone. */
export function refuse(state: MatchState, seat: Seat, move: Move): void {
  const result = reduce(deepFreeze(structuredClone(state)), { ...move, seat }, noDice);
  expect(result).toEqual({ ok: false, error: { code: 'illegal', seat, move: move.type, step: state.step.type } });
}

/** The player whose turn it is rolls 1 and 2 (or the given dice) and ends up on this tile. */
export function landOn(state: MatchState, id: string, first = 1, second = 2) {
  const start = structuredClone(state);
  if (!routeOf(state).includes(tileIndex(id))) throw new Error(`${id} is not on this board`);
  start.players[start.turn]!.position = tileAhead(routeOf(start), tileIndex(id), -first - second);
  return play(start, start.turn, { type: 'roll' }, dice(first, second));
}

export const types = (events: GameEvent[]) => events.map((event) => event.type);

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}
