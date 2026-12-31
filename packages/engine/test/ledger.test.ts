import { describe, expect, it } from 'vitest';
import { createMatch, earned, isPayment, playOut, record } from '../src/index.ts';
import type { BotStyle, GameEvent, ModeId } from '../src/index.ts';
import { seeded } from './helpers.ts';

const MODES: ModeId[] = ['cepat', 'normal', 'tuntas', 'klasik'];

describe('the list of payments', () => {
  it('has no hole: what everybody had at the start and what is on the list make up their cash, in every mode', () => {
    for (let seed = 0; seed < 80; seed++) {
      const rolls = seeded(seed);
      const styles = (['careful', 'bold', 'sharp', 'careful'] as BotStyle[]).slice(0, 2 + (seed % 3));
      const start = createMatch({ mode: MODES[seed % 4]!, players: styles.map((_, i) => String(i)) }, rolls);
      let list: GameEvent[] = [];
      playOut(start, styles, rolls, (state, events) => {
        list = record(list, events, start);
        if (state.revision % 25 !== 0 && state.step.type !== 'over') return;
        const cash = start.players.map((player, seat) => list.reduce((sum, event) => sum + earned(event, seat), player.cash));
        expect(cash).toEqual(state.players.map((player) => player.cash));
      });
      expect(list.every((event) => isPayment(event) || event.type === 'turnStarted')).toBe(true);
    }
  });

  it('says in which turn it was, and leaves out turns without a payment', () => {
    const at = { turn: 0, round: 1 };
    const salary: GameEvent = { type: 'salaryPaid', seat: 1, amount: 200 };
    const turn = (seat: number, round: number): GameEvent => ({ type: 'turnStarted', seat, round });
    let list = record([], [{ type: 'received', seat: 0, amount: 50 }, { type: 'jammed', seat: 0 }], at);
    expect(list).toEqual([turn(0, 1), { type: 'received', seat: 0, amount: 50 }]);
    list = record(list, [turn(1, 1)], at);
    list = record(list, [turn(0, 2)], at);
    list = record(list, [turn(1, 2)], at);
    list = record(list, [{ type: 'diceRolled', seat: 1, dice: [1, 2] }, salary], at);
    list = record(list, [salary], at);
    // The last turn is always there, because a payment may still come.
    expect(list).toEqual([turn(0, 1), { type: 'received', seat: 0, amount: 50 }, turn(1, 2), salary, salary]);
  });

  it('leaves out a trade without cash, an auction without a buyer, a building for free, and a bankruptcy that leaves nothing', () => {
    const goods = (cash: number) => ({ cash, tiles: [1], passes: 0 });
    const trade = (cash: number): GameEvent => ({ type: 'tradeAccepted', trade: { from: 0, to: 1, give: goods(cash), get: goods(0) } });
    expect([trade(0), trade(50)].map(isPayment)).toEqual([false, true]);
    expect([null, 2].map((seat) => isPayment({ type: 'auctionEnded', seat, tile: 1, amount: 40 }))).toEqual([false, true]);
    expect([0, 30].map((amount) => isPayment({ type: 'built', seat: 0, tile: 1, level: 1, amount }))).toEqual([false, true]); // a card can build for nothing
    expect([0, 30].map((cash) => isPayment({ type: 'bankrupt', seat: 0, to: null, cash, tiles: [1] }))).toEqual([false, true]);
  });

  it('keeps the newest 2,000 of a match that never ends', () => {
    let list: GameEvent[] = [];
    for (let i = 0; i < 2500; i++) list = record(list, [{ type: 'received', seat: 0, amount: i }], { turn: 0, round: 1 });
    expect(list).toHaveLength(2000);
    expect(list.at(-1)).toEqual({ type: 'received', seat: 0, amount: 2499 });
  });
});
