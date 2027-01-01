import { chooseMove, createMatch, legalActions, mortgageValue, netWorth, playOut, publicView, REGION_TILES, rentFor, reduce, tileIndex, TILES, type BotStyle, type MatchState, type ModeId } from '@juragan/engine';
import { describe, expect, it } from 'vitest';
import { blank, own, play, seeded, tile } from '../../../packages/engine/test/helpers';
import { after, afterTrade, botsWant, cannotPayFee, gains, mayOffer } from '../src/preview';

const at = (state: MatchState, step: MatchState['step']): MatchState => ({ ...state, step });

describe('what a move would lead to', () => {
  const state = at(blank(), { type: 'end' });
  own(state, 0, 'padang', 'palembang');

  it('is what the engine makes of it, without touching the state', () => {
    const before = structuredClone(state);
    const move = { type: 'build', tile: tileIndex('padang') } as const;
    const next = after(publicView(state), 0, move)!;
    const real = reduce(state, { ...move, seat: 0 }, () => 0);
    expect(next).toEqual(real.ok && publicView(real.state));
    expect(rentFor(next, move.tile)).toBeGreaterThan(rentFor(state, move.tile));
    expect(state).toEqual(before);
  });

  it('is nothing when the move is not allowed', () => {
    expect(after(publicView(state), 0, { type: 'build', tile: tileIndex('medan') })).toBeNull();
  });
});

describe('selling to pay a debt', () => {
  const state = at(blank(), { type: 'debt' });
  own(state, 0, 'ubud');
  Object.assign(state.players[0]!, { cash: 40, position: tileIndex('macet') });
  Object.assign(state, { debts: [{ seat: 0, to: null, amount: 50, reason: 'jam' }] });

  it('shows the money it brings, and not where the move that is still owed would end', () => {
    for (let owedMove = 3; owedMove <= 11; owedMove++) {
      const next = after(publicView({ ...state, owedMove }), 0, { type: 'mortgage', tile: tileIndex('ubud') })!;
      const { price } = TILES[tileIndex('ubud')] as { price: number };
      expect(next.players[0], `${owedMove} steps`).toMatchObject({ cash: 40 + mortgageValue(price), position: tileIndex('macet') });
      expect(next.tiles[tileIndex('ubud')]!.mortgaged).toBe(true);
    }
  });

  it('works for a player whose turn it is not', () => {
    const other = { ...publicView(state), turn: 1 };
    expect(after(other, 0, { type: 'mortgage', tile: tileIndex('ubud') })!.players[0]!.cash).toBeGreaterThan(40);
  });
});

describe('interest on a mortgage that changes hands', () => {
  const state = at(createMatch({ mode: 'klasik', players: ['a', 'b'] }, seeded(1)), { type: 'end' });
  state.turn = 0;
  own(state, 0, 'kupang');
  own(state, 1, 'jakarta');
  tile(state, 'jakarta').mortgaged = true; // for 200, so 20 to the bank
  const trade = (cash: number, back = 0) => ({ from: 0, to: 1, give: { cash, tiles: [tileIndex('kupang')], passes: 0 }, get: { cash: back, tiles: [tileIndex('jakarta')], passes: 0 } });
  const rich = (first: number, second = 1500) => ({ ...publicView(state), players: state.players.map((player, seat) => ({ ...player, cash: [first, second][seat]! })) });

  it('is paid by whoever gets the land, and is in what they are told they have left', () => {
    expect(afterTrade(rich(500), trade(100))!.players.map(({ cash }) => cash)).toEqual([380, 1600]);
  });

  it('is the reason when one of the two could not pay it, and only then', () => {
    expect(cannotPayFee(rich(120), trade(100))).toBeNull();
    expect(cannotPayFee(rich(119), trade(100))).toBe(0);
    expect(cannotPayFee(rich(0), trade(0, 20))).toBeNull(); // out of what the other one gives
    for (const cash of [119, 120]) expect(mayOffer(rich(cash), trade(100))).toBe(cash === 120);
    const other = { ...trade(0), from: 1, to: 0, give: trade(0).get, get: trade(0).give };
    expect(cannotPayFee(rich(10), other)).toBe(0);
  });
});

describe('what a trade would lead to', () => {
  const state = at(blank(3), { type: 'end' });
  own(state, 0, 'padang', 'palembang', 'ambon');
  own(state, 1, 'medan', 'sorong');
  const trade = { from: 0, to: 1, give: { cash: 50, tiles: [tileIndex('ambon')], passes: 0 }, get: { cash: 0, tiles: [tileIndex('medan')], passes: 0 } };

  it('is the same before it was offered and after', () => {
    const next = afterTrade(publicView(state), trade)!;
    expect(next.tiles[tileIndex('medan')]!.owner).toBe(0);
    expect(next.players.map(({ cash }) => cash)).toEqual([1150, 1250, 1200]);
    const offered = play(state, 0, { type: 'offerTrade', to: 1, give: trade.give, get: trade.get }).state;
    const later = afterTrade(publicView(offered), trade)!;
    expect(later.players).toEqual(next.players);
    expect(later.tiles).toEqual(next.tiles);
  });

  it('is nothing when it is not possible', () => {
    expect(afterTrade(publicView(state), { ...trade, give: { cash: 0, tiles: [], passes: 0 }, get: { cash: 0, tiles: [], passes: 0 } })).toBeNull();
    expect(afterTrade(publicView(state), { ...trade, give: { ...trade.give, cash: 5000 } })).toBeNull();
  });

  it('tells which regions somebody completes, and where building becomes possible', () => {
    const before = publicView(state);
    const next = afterTrade(before, trade)!;
    expect(gains(before, next, 0)).toEqual({ complete: ['sumatra'], buildable: [] }); // two cities there already
    expect(gains(before, next, 1)).toEqual({ complete: [], buildable: ['timur'] });
    expect(gains(before, before, 0)).toEqual({ complete: [], buildable: [] });
  });
});

it('in Normal any city is enough for whoever has passed Payday', () => {
  const state = at(blank(3, 'normal'), { type: 'end' });
  own(state, 1, 'sorong');
  const trade = { from: 0, to: 1, give: { cash: 100, tiles: [], passes: 0 }, get: { cash: 0, tiles: [tileIndex('sorong')], passes: 0 } };
  const won = () => gains(publicView(state), afterTrade(publicView(state), trade)!, 0);
  expect(won()).toEqual({ complete: [], buildable: [] });
  state.players[0]!.lapped = true;
  expect(won()).toEqual({ complete: [], buildable: ['timur'] });
});

it('in Klasik a whole region is what allows building, and only without a mortgage in it', () => {
  const state = at(blank(3, 'klasik'), { type: 'end' });
  own(state, 0, 'ambon');
  own(state, 1, 'sorong', 'jayapura');
  const give = { cash: 100, tiles: [], passes: 0 };
  const get = (id: string) => ({ cash: 0, tiles: [tileIndex(id)], passes: 0 });
  const two = afterTrade(publicView(state), { from: 0, to: 1, give, get: get('sorong') })!;
  expect(gains(publicView(state), two, 0)).toEqual({ complete: [], buildable: [] });
  const three = (before: typeof two) => gains(before, afterTrade(before, { from: 0, to: 1, give, get: get('jayapura') })!, 0);
  expect(three(two)).toEqual({ complete: ['timur'], buildable: ['timur'] });
  const pawned = { ...two, tiles: two.tiles.map((tile, index) => (index === tileIndex('ambon') ? { ...tile, mortgaged: true } : tile)) };
  expect(three(pawned)).toEqual({ complete: ['timur'], buildable: [] });
});

it('a mortgaged tile that comes back costs money and nothing else', () => {
  const state = at(blank(), { type: 'end' });
  own(state, 0, 'ubud');
  tile(state, 'ubud').mortgaged = true;
  const next = after(publicView(state), 0, { type: 'redeem', tile: tileIndex('ubud') })!;
  expect(next.tiles[tileIndex('ubud')]!.mortgaged).toBe(false);
  expect(netWorth(next, 0)).toBeLessThanOrEqual(netWorth(state, 0) + 200);
});

describe('what bots usually want for the tile that completes a region', () => {
  const STYLES: BotStyle[] = ['careful', 'bold', 'careful', 'bold'];

  /** The least cash a bot takes for it, as a part of what the page says, at every first chance in many matches. */
  function asked(mode: ModeId): number[] {
    const found: number[] = [];
    for (let seed = 1; seed <= 60; seed++) {
      const rolls = seeded(seed);
      const seen = new Set<string>();
      playOut(createMatch({ mode, players: ['a', 'b', 'c', 'd'] }, rolls), STYLES, rolls, (state) => {
        const { turn, step } = state;
        if (step.type !== 'end') return;
        const view = publicView(state);
        const option = legalActions(view, turn).find(({ type }) => type === 'offerTrade');
        if (option?.type !== 'offerTrade') return;
        for (const [region, tiles] of Object.entries(REGION_TILES)) {
          const missing = tiles.filter((index) => state.tiles[index]!.owner !== turn);
          const partner = option.partners.find(({ tiles }) => tiles.includes(missing[0]!));
          if (missing.length !== 1 || !partner || seen.has(`${turn} ${region}`)) continue;
          seen.add(`${turn} ${region}`);
          const info = TILES[missing[0]!]!;
          if (info.type !== 'city') continue;
          for (let cash = 10; ; cash += 10) {
            const trade = { from: turn, to: partner.seat, give: { cash, tiles: [], passes: 0 }, get: { cash: 0, tiles: missing, passes: 0 } };
            const answer = chooseMove({ ...view, step: { type: 'trade', back: 'end', trade } }, partner.seat, STYLES[partner.seat]!, rolls);
            if (answer.type !== 'acceptTrade') continue;
            found.push(cash / botsWant(mode, info.price));
            break;
          }
        }
      });
    }
    return found.sort((a, b) => a - b);
  }

  it.each(['cepat', 'normal', 'tuntas', 'klasik'] as const)('is about what they really take in %s', (mode) => {
    const parts = asked(mode);
    expect(parts.length).toBeGreaterThan(100);
    const middle = parts[Math.floor(parts.length / 2)]!;
    expect(middle).toBeGreaterThan(0.9);
    expect(middle).toBeLessThan(1.1);
    // "About" holds for nearly everybody.
    expect(parts.filter((part) => part > 0.75 && part < 1.3).length / parts.length).toBeGreaterThan(0.85);
  });

  it('is a sum that can be offered', () => {
    for (const mode of ['normal', 'klasik'] as const) for (const info of TILES) if (info.type === 'city') expect(botsWant(mode, info.price) % 10).toBe(0);
  });
});
