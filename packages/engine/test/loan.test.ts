// Pinjam Bank, since patch 1.0.17: whoever cannot pay may borrow what is missing, in every mode but Klasik.
import { describe, expect, it } from 'vitest';
import { chooseMove, defaultMove, earned, legalActions, loanFor, netWorth, rulesOf, standings, tileIndex, toRepay, worthOf } from '../src/index.ts';
import type { MatchState, ModeId } from '../src/index.ts';
import { blank, landOn, nextCard, own, play, refuse, tile, types } from './helpers.ts';

const at = tileIndex;
const offered = (state: MatchState, seat = 0) => legalActions(state, seat).map(({ type }) => type);

/** Seat 0 has 20 cash, owns these tiles and has just stopped on Padang, where a Warung costs 110. */
function owing({ tiles = [], cash = 20, mode = 'normal', players = 3, loan }: { tiles?: string[]; cash?: number; mode?: ModeId; players?: number; loan?: number } = {}): MatchState {
  const start = blank(players, mode);
  own(start, 1, 'padang');
  tile(start, 'padang').level = 1;
  own(start, 0, ...tiles);
  Object.assign(start.players[0]!, { cash, ...(loan && { loan }) });
  return landOn(start, 'padang').state;
}

/** At the end of the turn of seat 0, who owes the bank this much. */
function indebted(loan: number, cash = 1200): MatchState {
  const state = blank(3);
  state.step = { type: 'end' };
  Object.assign(state.players[0]!, { loan, cash });
  return state;
}

describe('borrowing', () => {
  it('is offered for exactly what is missing, rounded up to ten, next to selling and mortgaging', () => {
    const state = owing({ tiles: ['kupang'], cash: 25 });
    expect(loanFor(state, 0)).toBe(90); // 110 minus 25 is 85
    expect(offered(state)).toEqual(['mortgage', 'borrow', 'settleDebt']);
  });

  it('pays the debt at once, and 20% more has to be paid back', () => {
    const { state, events } = play(owing({ cash: 25 }), 0, { type: 'borrow' });
    expect(events).toEqual([
      { type: 'received', seat: 0, amount: 90, loan: 108 },
      { type: 'paid', seat: 0, to: 1, amount: 110, reason: 'rent' },
    ]);
    expect(state.players.map(({ cash, loan }) => [cash, loan])).toEqual([[5, 108], [1310, undefined], [1200, undefined]]);
    expect(state.step).toEqual({ type: 'end' });
    expect([30, 70, 230, 250, 600].map(toRepay)).toEqual([36, 84, 276, 300, 720]);
  });

  it('saves whoever has nothing to sell, who was out at once before', () => {
    const state = owing();
    expect([state.step, offered(state)]).toEqual([{ type: 'debt' }, ['borrow', 'settleDebt']]);
  });

  it('needs the rest to come from sales when more than 600 is missing', () => {
    const start = blank(3);
    own(start, 1, 'jakarta');
    tile(start, 'jakarta').level = 2; // 500
    start.players[0]!.cash = 0;
    expect(offered(landOn(start, 'jakarta').state)).toEqual(['borrow', 'settleDebt']);
    tile(start, 'jakarta').level = 3; // 920
    expect(landOn(start, 'jakarta').state.players[0]).toMatchObject({ out: 1 });
    own(start, 0, 'surabaya', 'yogyakarta', 'semarang');
    tile(start, 'jakarta').level = 3;
    const state = landOn(start, 'jakarta').state;
    expect(loanFor(state, 0)).toBe(0);
    refuse(state, 0, { type: 'borrow' });
    const less = ['surabaya', 'yogyakarta', 'semarang'].reduce((now, id) => play(now, 0, { type: 'mortgage', tile: at(id) }).state, state);
    expect(less.players[0]!.cash).toBeGreaterThan(320);
    expect(offered(less)).toContain('borrow');
  });

  it('takes exactly 600 and not a coin more', () => {
    const of = (cash: number) => {
      const start = blank(3);
      own(start, 1, 'jakarta');
      tile(start, 'jakarta').level = 3; // 920
      own(start, 0, 'kupang');
      start.players[0]!.cash = cash;
      return loanFor(landOn(start, 'jakarta').state, 0);
    };
    expect([320, 319].map(of)).toEqual([600, 0]);
  });

  it('is possible once at a time', () => {
    const state = owing({ tiles: ['kupang', 'medan'], loan: 50 });
    expect(loanFor(state, 0)).toBe(0);
    refuse(state, 0, { type: 'borrow' });
    expect(owing({ loan: 50 }).players[0]!.out).toBe(1); // nothing to sell, and no second loan
  });

  it('is not possible without a debt, nor for anybody else', () => {
    const state = blank(3);
    state.players[0]!.cash = 0;
    refuse(state, 0, { type: 'borrow' });
    state.step = { type: 'end' };
    refuse(state, 0, { type: 'borrow' });
    refuse(owing(), 1, { type: 'borrow' });
    expect(loanFor(state, 0)).toBe(0);
  });

  it('helps in Cepat and Tuntas as well, but not in Klasik', () => {
    for (const mode of ['cepat', 'normal', 'tuntas'] as const) expect(offered(owing({ mode }))).toContain('borrow');
    expect(rulesOf('klasik').loanLimit).toBe(0);
    expect(offered(owing({ mode: 'klasik', tiles: ['medan', 'surabaya'] }))).not.toContain('borrow');
    expect(owing({ mode: 'klasik' }).players[0]!.out).toBe(1);
  });

  it('is there for several players in debt after one card', () => {
    const start = blank(4);
    nextCard(start, 'r02'); // everybody pays
    start.players[1]!.cash = start.players[2]!.cash = 0;
    let { state } = landOn(start, 'rezeki-14');
    for (const seat of [1, 2]) state = play(state, seat, { type: 'borrow' }).state;
    expect(state).toMatchObject({ step: { type: 'end' }, players: [{}, { out: null }, { out: null }, {}] });
  });
});

describe('when the time runs out', () => {
  it('sells and mortgages first, and borrows nothing when that is enough', () => {
    const { state, events } = play(owing({ tiles: ['medan', 'kupang'] }), 0, { type: 'settleDebt' });
    expect(types(events)).toEqual(['mortgaged', 'mortgaged', 'paid']);
    expect(state.players[0]!.loan).toBeUndefined();
  });

  it('borrows what is still missing after that', () => {
    const before = owing({ tiles: ['kupang'] });
    expect(defaultMove(before, 0)).toEqual({ type: 'settleDebt' });
    const { state, events } = play(before, 0, { type: 'settleDebt' });
    expect(events.slice(0, 2)).toEqual([
      { type: 'mortgaged', seat: 0, tile: at('kupang'), amount: 30 },
      { type: 'received', seat: 0, amount: 60, loan: 72 },
    ]);
    expect(state.players[0]).toMatchObject({ cash: 0, loan: 72, out: null });
  });
});

describe('paying back', () => {
  it('takes half of every Gaji until nothing is left', () => {
    const start = blank(3);
    Object.assign(start.players[0]!, { loan: 130, cash: 0 });
    const first = landOn(start, 'gajian');
    expect(first.events.slice(-2)).toEqual([
      { type: 'salaryPaid', seat: 0, amount: 200 },
      { type: 'paid', seat: 0, to: null, amount: 100, reason: 'interest', loan: 30 },
    ]);
    expect(first.state.players[0]).toMatchObject({ cash: 100, loan: 30 });
    const second = landOn({ ...first.state, step: { type: 'roll' } }, 'gajian');
    expect(second.events.at(-1)).toEqual({ type: 'paid', seat: 0, to: null, amount: 30, reason: 'interest', loan: 0 });
    expect(second.state.players[0]).toEqual({ ...first.state.players[0], cash: 270, loan: undefined });
  });

  it('goes to the bank and not into the pot, where the others could win it', () => {
    const start = blank(3);
    start.players[0]!.loan = 130;
    expect(landOn(start, 'gajian').state.pot).toBe(0);
    expect(play(indebted(300), 0, { type: 'repay' }).state.pot).toBe(0);
  });

  it('pays the rest at once on one’s own turn, before the roll or after it', () => {
    const { state, events } = play(indebted(300), 0, { type: 'repay' });
    expect(events).toEqual([{ type: 'paid', seat: 0, to: null, amount: 300, reason: 'interest', loan: 0 }]);
    expect(state.players[0]).toMatchObject({ cash: 900 });
    expect('loan' in state.players[0]!).toBe(false);
    refuse(state, 0, { type: 'repay' });
    expect(offered({ ...indebted(300), step: { type: 'roll' } })).toContain('repay');
  });

  it('needs the cash for all of it, a loan, and one’s own turn', () => {
    refuse(indebted(300, 299), 0, { type: 'repay' });
    refuse(indebted(0), 0, { type: 'repay' });
    refuse({ ...indebted(300), turn: 1 }, 0, { type: 'repay' });
  });

  it('allows the next loan', () => {
    const state = owing({ loan: 20, tiles: ['medan'] });
    delete state.players[0]!.loan;
    expect(loanFor(state, 0)).toBe(90);
  });
});

describe('what one owes', () => {
  it('is taken off the net worth, also when nothing else is left', () => {
    const state = indebted(300);
    own(state, 0, 'kupang');
    expect(worthOf(state, 0)).toEqual({ cash: 1200, land: 60, buildings: 0, loan: 300 });
    expect(netWorth(state, 0)).toBe(960);
    expect(netWorth(indebted(300, 10), 0)).toBe(-290);
  });

  it('counts in the results', () => {
    const state = indebted(300);
    expect(standings(state).at(-1)).toEqual({ seat: 0, netWorth: 900, cash: 1200 });
  });

  it('comes before the other debts of whoever goes bankrupt, as far as the cash goes', () => {
    const { state, events } = play(owing({ tiles: ['kupang'], loan: 40 }), 0, { type: 'settleDebt' });
    expect(events.slice(1, 3)).toEqual([
      { type: 'paid', seat: 0, to: null, amount: 40, reason: 'interest', loan: 0 },
      { type: 'bankrupt', seat: 0, to: 1, cash: 10, tiles: [at('kupang')] },
    ]);
    expect(state.players.map(({ cash }) => cash)).toEqual([0, 1210, 1200]);
    expect('loan' in state.players[0]!).toBe(false);
  });

  it('is forgiven where the cash does not reach, and giving up pays it too', () => {
    const { state, events } = play(owing({ tiles: ['kupang'], loan: 500 }), 0, { type: 'settleDebt' });
    expect(events).toContainEqual({ type: 'paid', seat: 0, to: null, amount: 50, reason: 'interest', loan: 450 });
    expect(events).toContainEqual({ type: 'bankrupt', seat: 0, to: 1, cash: 0, tiles: [at('kupang')] });
    expect(state).toMatchObject({ pot: 0, players: [{ cash: 0, out: 1 }, { cash: 1200 }, {}] });
    const gone = play(indebted(300), 0, { type: 'giveUp' });
    expect(gone.events[0]).toMatchObject({ type: 'paid', amount: 300 });
    expect(gone.state.pot).toBe(900);
  });

  it('is in the list of payments', () => {
    expect(earned({ type: 'received', seat: 0, amount: 90, loan: 108 }, 0)).toBe(90);
    expect(earned({ type: 'paid', seat: 0, to: null, amount: 100, reason: 'interest', loan: 30 }, 0)).toBe(-100);
  });
});

describe('bots', () => {
  const never = () => 0;

  it('borrow before they sell a building', () => {
    const state = owing({ tiles: ['kupang', 'labuan-bajo', 'medan'] });
    expect(chooseMove(state, 0, 'careful', never)).toEqual({ type: 'settleDebt' }); // no building yet: mortgages are cheaper
    tile(state, 'kupang').level = 1;
    for (const style of ['careful', 'bold'] as const) expect(chooseMove(state, 0, style, never)).toEqual({ type: 'borrow' });
    expect(chooseMove(state, 0, 'sharp', never)).toEqual({ type: 'mortgage', tile: at('labuan-bajo') });
  });

  it('pay back early once they have plenty', () => {
    expect(chooseMove(indebted(300), 0, 'careful', never)).toEqual({ type: 'repay' });
    expect(chooseMove(indebted(300, 310), 0, 'careful', never)).not.toEqual({ type: 'repay' });
  });
});
