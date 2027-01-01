// Giving up, since 1.0.12: the same as going bankrupt, but by choice.
import { describe, expect, it } from 'vitest';
import { CARDS, createMatch, defaultMove, legalActions, mayGiveUp, playOut, publicView, reduce, standings, tileIndex, waitingFor } from '../src/index.ts';
import type { GameEvent, MatchState, ModeId, Move, Step } from '../src/index.ts';
import { blank, landOn, own, play, refuse, seeded, tile, types } from './helpers.ts';

const at = tileIndex;
const GIVE_UP: Move = { type: 'giveUp' };
const MODES: ModeId[] = ['cepat', 'normal', 'tuntas', 'klasik'];

/** Player 0 owns two cities, one mortgaged and one with a building, and a card. */
function rich(players: number, mode: ModeId = 'normal'): MatchState {
  const state = blank(players, mode);
  own(state, 0, 'kupang', 'labuan-bajo', 'ambon');
  tile(state, 'kupang').level = 1;
  tile(state, 'ambon').mortgaged = true;
  const pass = state.decks.kabar.findIndex((id) => CARDS[id]!.effect.type === 'jamPass');
  state.players[0]!.passes = state.decks.kabar.splice(pass, 1);
  return state;
}

describe('giving up', () => {
  it.each(MODES)('ends a match of two at once, and the other one wins (%s)', (mode) => {
    const { state, events } = play(rich(2, mode), 0, GIVE_UP);
    expect(events.at(-1)).toMatchObject({ type: 'matchEnded', reason: 'lastStanding' });
    expect(events).toContainEqual(expect.objectContaining({ type: 'bankrupt', seat: 0, to: null, gaveUp: true }));
    expect(state.step).toMatchObject({ type: 'over', reason: 'lastStanding' });
    expect(standings(state).map(({ seat }) => seat)).toEqual([1, 0]);
    expect(waitingFor(state)).toEqual([]);
  });

  it('hands the land back to the bank, bare and without mortgages, and the turn goes on to the next player', () => {
    const { state, events } = play(rich(3), 0, GIVE_UP);
    expect(types(events)).toEqual(['bankrupt', 'turnStarted']);
    for (const id of ['kupang', 'labuan-bajo', 'ambon']) expect(tile(state, id)).toEqual({ owner: null, level: 0, mortgaged: false });
    expect(state.players[0]).toMatchObject({ cash: 0, passes: [], out: 1, gaveUp: true });
    expect(state.pot).toBe(1200); // as with every bankruptcy to the bank in this mode
    expect(state).toMatchObject({ turn: 1, step: { type: 'roll' } });
    expect(state.decks.kabar).toHaveLength(blank().decks.kabar.length);
  });

  it('in Klasik the bank auctions it all, one tile after the other, among those who are left', () => {
    let { state, events } = play(rich(3, 'klasik'), 0, GIVE_UP);
    const auctioned: number[] = [];
    for (let i = 0; i < 20 && state.step.type === 'auction'; i++) {
      if (events.some(({ type }) => type === 'auctionStarted')) auctioned.push(state.step.tile);
      expect(state.step.active).not.toContain(0);
      ({ state, events } = play(state, waitingFor(state)[0]!, { type: 'pass' }));
    }
    expect(auctioned.sort((a, b) => a - b)).toEqual(['kupang', 'labuan-bajo', 'ambon'].map(at).sort((a, b) => a - b));
    expect(state).toMatchObject({ turn: 1, step: { type: 'roll' } });
  });

  it('during a debt to another player it all goes to them, as if there had been no other way', () => {
    const before = rich(3);
    own(before, 1, 'jakarta');
    tile(before, 'jakarta').level = 4;
    before.players[0]!.cash = 10;
    const owing = landOn(before, 'jakarta').state;
    expect(owing.step.type).toBe('debt');
    const { state, events } = play(owing, 0, GIVE_UP);
    expect(events[0]).toMatchObject({ type: 'bankrupt', seat: 0, to: 1, gaveUp: true });
    expect(tile(state, 'labuan-bajo').owner).toBe(1);
    expect(state.debts).toEqual([]);
    expect(state.turn).toBe(1);
  });

  it('somebody who owes in the turn of another player can give up as well, and that turn goes on', () => {
    const before = blank(3);
    own(before, 1, 'ambon');
    before.players[1]!.cash = 5;
    before.debts = [{ seat: 1, to: 0, amount: 50, reason: 'card' }, { seat: 2, to: 0, amount: 50, reason: 'card' }];
    before.step = { type: 'debt' };
    const { state } = play(before, 1, GIVE_UP);
    expect(state.players.map(({ out }) => out)).toEqual([null, 1, null]);
    expect(tile(state, 'ambon').owner).toBe(0);
    expect(state.players[0]!.cash).toBe(1255);
    expect(state).toMatchObject({ turn: 0, step: { type: 'end' } });
  });

  it('is possible at every decision of one\'s own turn', () => {
    const steps: Step[] = [{ type: 'roll' }, { type: 'end' }, { type: 'buy', tile: at('ambon') }, { type: 'airport' }, { type: 'freeBuild' }, { type: 'tax', tile: at('pajak-penghasilan') }];
    for (const step of steps) {
      const state = { ...blank(3, step.type === 'tax' ? 'klasik' : 'normal'), step };
      expect(mayGiveUp(state, 0)).toBe(true);
      expect(play(state, 0, GIVE_UP).state).toMatchObject({ turn: 1, step: { type: 'roll' } });
      for (const other of [1, 2]) {
        expect(mayGiveUp(state, other)).toBe(false);
        refuse(state, other, GIVE_UP);
      }
    }
  });

  it('is refused during an auction, while an offer is open, when one is out already, and when the match is over', () => {
    const auction = play(landOn(blank(3), 'ambon').state, 0, { type: 'decline' }).state;
    const offer: Move = { type: 'offerTrade', to: 1, give: { cash: 10, tiles: [], passes: 0 }, get: { cash: 0, tiles: [at('medan')], passes: 0 } };
    const selling = rich(3);
    own(selling, 1, 'medan');
    const trade = play(selling, 0, offer).state;
    for (const state of [auction, trade]) for (const seat of [0, 1, 2]) refuse(state, seat, GIVE_UP);
    const out = play(blank(3), 0, GIVE_UP).state;
    refuse(out, 0, GIVE_UP);
    const over = play(blank(2), 0, GIVE_UP).state;
    for (const seat of [0, 1]) refuse(over, seat, GIVE_UP);
  });

  it('puts whoever gives up later on a better place, also mixed with a real bankruptcy', () => {
    let state = blank(4);
    Object.assign(state.players[2]!, { cash: 0, out: 1 });
    state = play(state, 0, GIVE_UP).state;
    state = play(state, 1, GIVE_UP).state;
    expect(state.step).toMatchObject({ type: 'over' });
    expect(standings(state).map(({ seat }) => seat)).toEqual([3, 1, 0, 2]);
    expect(state.players.map(({ gaveUp }) => gaveUp ?? false)).toEqual([true, true, false, false]);
  });

  it('ends the match when it was the last turn of the last round', () => {
    const state = blank(3);
    Object.assign(state, { round: state.cap, turn: 2 });
    const { events } = play(state, 2, GIVE_UP);
    expect(events.at(-1)).toMatchObject({ type: 'matchEnded', reason: 'roundCap' });
  });

  it('is never what a bot does, nor what happens when the time runs out, nor one of the listed options', () => {
    for (let seed = 0; seed < 8; seed++) {
      const mode = MODES[seed % 4]!;
      const seen: GameEvent[] = [];
      const rolls = seeded(seed);
      playOut(createMatch({ mode, players: ['a', 'b', 'c'] }, rolls), ['bold', 'careful', 'sharp'], rolls, (state, events) => {
        seen.push(...events);
        for (const seat of waitingFor(state)) {
          if (defaultMove(state, seat)?.type === 'giveUp') throw new Error('gave up because the time ran out');
          if (legalActions(state, seat).some(({ type }) => (type as string) === 'giveUp')) throw new Error('listed');
        }
      });
      expect(seen.filter((event) => event.type === 'bankrupt' && event.gaveUp)).toEqual([]);
    }
  });

  it('can be seen by everybody', () => {
    const { state } = play(blank(3), 0, GIVE_UP);
    expect(publicView(state).players[0]).toMatchObject({ out: 1, gaveUp: true });
    expect(reduce(state, { type: 'roll', seat: 0 }, seeded(1)).ok).toBe(false);
  });
});
