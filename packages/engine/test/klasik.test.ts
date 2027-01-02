import { describe, expect, it } from 'vitest';
import { createMatch, DECKS, legalActions, playOut, publicView, rentFor, REGION_TILES, tileIndex } from '../src/index.ts';
import type { BotStyle, MatchState, ModeId, Option } from '../src/index.ts';
import { blank, dice, landOn, nextCard, own, play, refuse, seeded, tile, types } from './helpers.ts';

const at = tileIndex;
const klasik = (setup: (state: MatchState) => void = () => {}, players = 2) => {
  const state = blank(players, 'klasik');
  state.step = { type: 'end' };
  setup(state);
  return state;
};
const tilesOf = (state: MatchState, type: Option['type'], seat = 0) =>
  legalActions(state, seat).flatMap((option) => (option.type === type && 'tile' in option ? [option.tile] : []));

describe('Klasik', () => {
  it('starts without land, with 1,500 for everybody', () => {
    const state = createMatch({ mode: 'klasik', players: ['a', 'b', 'c', 'd'] }, seeded(7));
    expect(state.players.map(({ cash }) => cash)).toEqual([1500, 1500, 1500, 1500]);
    expect(state.players.map(({ position }) => position)).toEqual([0, 0, 0, 0]);
    expect(state.tiles.every(({ owner }) => owner === null)).toBe(true);
  });

  it('pays 200 at Gajian', () => {
    const state = blank(2, 'klasik');
    state.players[0]!.position = at('pajak-barang-mewah');
    own(state, 0, 'kupang');
    const { state: next, events } = play(state, 0, { type: 'roll' }, dice(1, 2));
    expect(next.players[0]!.cash).toBe(1400);
    expect(events.filter(({ type }) => type === 'salaryPaid')).toEqual([{ type: 'salaryPaid', seat: 0, amount: 200 }]);
    const landed = play(state, 0, { type: 'roll' }, dice(1, 1));
    expect(landed.state.players[0]).toMatchObject({ position: 0, cash: 1400 });
    expect(landed.events.filter(({ type }) => type === 'salaryPaid')).toHaveLength(1);
  });

  it('allows building only with the whole region, and with nothing of it mortgaged', () => {
    const state = klasik((s) => own(s, 0, 'ambon', 'sorong'));
    expect(REGION_TILES.timur).toHaveLength(3);
    expect(tilesOf(state, 'build')).toEqual([]);
    own(state, 0, 'jayapura');
    expect(tilesOf(state, 'build').sort((a, b) => a - b)).toEqual(REGION_TILES.timur);
    tile(state, 'ambon').mortgaged = true;
    expect(tilesOf(state, 'build')).toEqual([]);
    // A region of two is whole with two.
    own(state, 0, 'kupang', 'labuan-bajo');
    expect(tilesOf(state, 'build').sort((a, b) => a - b)).toEqual(REGION_TILES.nusa);
  });

  it('doubles the rent of bare land with the whole region, and leaves built land as the deed says', () => {
    const state = klasik((s) => own(s, 1, 'kupang', 'labuan-bajo'));
    expect(rentFor(state, at('kupang'))).toBe(10);
    tile(state, 'kupang').level = 1;
    expect(rentFor(state, at('kupang'))).toBe(30);
  });

  it('keeps a city while there is a building anywhere in its region: no mortgage, no trade', () => {
    const state = klasik((s) => own(s, 0, 'kupang', 'labuan-bajo', 'padang'));
    const mayGive = (s: MatchState) => legalActions(s, 0).flatMap((option) => (option.type === 'offerTrade' ? option.have.tiles : []));
    expect(tilesOf(state, 'mortgage')).toEqual([at('kupang'), at('labuan-bajo'), at('padang')].sort((a, b) => a - b));
    tile(state, 'kupang').level = 1;
    expect(tilesOf(state, 'mortgage')).toEqual([at('padang')]);
    expect(mayGive(state)).toEqual([at('padang')]);
  });

  it('lets whoever stops on Macet by dice pass, also with another roll after doubles', () => {
    const visit = landOn(blank(2, 'klasik'), 'macet');
    expect(visit.state.players[0]).toMatchObject({ position: at('macet'), jam: 0 });
    expect(visit.state.step).toEqual({ type: 'end' });
    expect(types(visit.events)).not.toContain('jammed');
    expect(landOn(blank(2, 'klasik'), 'macet', 2, 2).state.step).toEqual({ type: 'roll' });
  });

  it('gives three tries out of Macet, then charges 50 and moves', () => {
    const state = blank(2, 'klasik');
    state.players[0]!.position = 34;
    state.doubles = 2;
    let now = play(state, 0, { type: 'roll' }, dice(3, 3)).state; // the third double
    expect(now.players[0]).toMatchObject({ position: at('macet'), jam: 3 });
    for (const left of [2, 1]) {
      now = play(now, 0, { type: 'endTurn' }).state;
      now = play({ ...now, turn: 0 }, 0, { type: 'roll' }, dice(1, 2)).state;
      expect(now.players[0]).toMatchObject({ position: at('macet'), jam: left });
    }
    now = play(now, 0, { type: 'endTurn' }).state;
    const last = play({ ...now, turn: 0 }, 0, { type: 'roll' }, dice(1, 2));
    expect(last.events).toContainEqual({ type: 'paid', seat: 0, to: null, amount: 50, reason: 'jam' });
    expect(last.state.players[0]).toMatchObject({ position: at('banjarmasin'), jam: 0 });
  });

  it('cancels every flight: Bandara leads straight to Macet, without another roll', () => {
    const { state, events } = landOn(blank(2, 'klasik'), 'bandara', 2, 2);
    expect(state.players[0]).toMatchObject({ position: at('macet'), jam: 3, flight: false, cash: 1200 });
    expect(state.step).toEqual({ type: 'end' });
    expect(types(events)).toEqual(['diceRolled', 'tokenMoved', 'flightCancelled', 'tokenMoved', 'jammed']);
  });

  it('has no card that sends a player to Bandara', () => {
    const { decks } = createMatch({ mode: 'klasik', players: ['a', 'b'] }, seeded(3));
    expect([...decks.kabar].sort()).toEqual(DECKS.kabar.filter((id) => id !== 'k01'));
    expect([...decks.rezeki].sort()).toEqual(DECKS.rezeki);
  });

  it('pays taxes, fees and what a bankrupt player leaves to the bank, so Pasar Malam is a rest', () => {
    const taxed = landOn(blank(2, 'klasik'), 'pajak-barang-mewah');
    expect(taxed.state.players[0]!.cash).toBe(1080); // what the tile says, 120
    expect(taxed.state.pot).toBe(0);
    const poor = blank(3, 'klasik');
    poor.players[0]!.cash = 5;
    expect(landOn(poor, 'pajak-barang-mewah').state).toMatchObject({ pot: 0, players: [{ out: 1, cash: 0 }, {}, {}] });
    const rest = landOn(blank(2, 'klasik'), 'pasar-malam');
    expect(types(rest.events)).toEqual(['diceRolled', 'tokenMoved']);
    expect(rest.state.players[0]!.cash).toBe(1200);
  });

  it('gives nobody a free building without a whole region', () => {
    const state = blank(2, 'klasik');
    own(state, 0, 'ambon', 'sorong');
    nextCard(state, 'r04');
    const { state: next } = landOn(state, 'rezeki-14');
    expect(next.step).toEqual({ type: 'end' });
    own(state, 0, 'jayapura');
    expect(landOn(state, 'rezeki-14').state.step).toEqual({ type: 'freeBuild' });
  });

  it('refuses a flight', () => {
    refuse(landOn(blank(2, 'klasik'), 'bandara').state, 0, { type: 'bookFlight' });
  });

  it('is left to bots that look for a trade more often, because a whole region needs one', () => {
    const trades = (mode: ModeId) => {
      let offers = 0;
      for (let seed = 0; seed < 20; seed++) {
        const rolls = seeded(seed);
        const start = createMatch({ mode, players: ['a', 'b', 'c'] }, rolls);
        const end = playOut(start, ['careful', 'bold', 'careful'], rolls, (_, events) => (offers += events.filter(({ type }) => type === 'tradeOffered').length));
        expect(publicView(end).step.type).toBe('over');
      }
      return offers;
    };
    expect(trades('klasik')).toBeGreaterThan(trades('tuntas'));
  });
});

/** A short number for everything that happened, the same on every computer. */
function fingerprint(mode: ModeId, tiles?: number): string {
  let hash = 0x811c9dc5;
  for (let seed = 0; seed < 60; seed++) {
    const rolls = seeded(seed);
    const players = ['a', 'b', 'c', 'd'].slice(0, 2 + (seed % 3));
    const styles = players.map((_, i): BotStyle => ((seed + i) % 2 ? 'careful' : 'bold'));
    const start = createMatch({ mode, players }, rolls);
    if (tiles) start.tiles.length = tiles;
    playOut(start, styles, rolls, (state, events) => {
      for (const char of JSON.stringify([state, events])) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
    });
  }
  return (hash >>> 0).toString(16);
}

// Taken from 1.0.5 before Klasik was added, and for Klasik on 36 tiles from 1.0.9: a match that began before 1.0.10 has those, and goes on with them.
// Whoever changes these modes or the bots on purpose takes new ones, as 1.0.14 did for Normal, and 1.0.17 for the three with a higher Gaji and loans.
it.each([
  ['cepat', '13a7f9db'],
  ['normal', 'eee93d56'],
  ['tuntas', '93e5cd3b'],
  ['klasik', 'd1a43c6e', 36],
] as [ModeId, string, number?][])('%s is played exactly as before', (mode, before, tiles) => {
  expect(fingerprint(mode, tiles)).toBe(before);
}, 60_000);
