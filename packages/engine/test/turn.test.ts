import { afterEach, describe, expect, it } from 'vitest';
import { CARDS, createMatch, DECKS, defaultMove, legalActions, publicView, REGION_TILES, routeOf, tileIndex, TILES, waitingFor } from '../src/index.ts';
import { blank, dice, landOn, nextCard, own, play, refuse, seeded, tile, types } from './helpers.ts';

describe('board data', () => {
  it('has 36 tiles in order and five more for Klasik, 22 cities, 4 transports and complete price lists', () => {
    expect(TILES.map((t) => t.index)).toEqual(Array.from({ length: 41 }, (_, i) => i));
    for (const mode of ['cepat', 'normal', 'tuntas'] as const) expect(routeOf(blank(2, mode))).toEqual(TILES.slice(0, 36).map((t) => t.index));
    const cities = TILES.filter((t) => t.type === 'city');
    expect(cities).toHaveLength(22);
    expect(TILES.filter((t) => t.type === 'transport')).toHaveLength(4);
    for (const city of cities) expect(city.rent).toHaveLength(5);
    expect(Object.values(REGION_TILES).flat()).toHaveLength(22);
    expect(() => tileIndex('atlantis')).toThrow('atlantis');
  });
});

describe('setting up a match', () => {
  it('gives each seat its bonus, two cities up to 280 and shuffled decks', () => {
    const state = createMatch({ mode: 'normal', players: ['a', 'b', 'c', 'd'] }, seeded(7));
    expect(state.players.map((p) => p.cash)).toEqual([1200, 1220, 1240, 1260]);
    expect(state.players.map((p) => p.id).sort()).toEqual(['a', 'b', 'c', 'd']);
    for (const seat of [0, 1, 2, 3]) {
      const mine = TILES.filter((t) => state.tiles[t.index]?.owner === seat);
      expect(mine).toHaveLength(2);
      for (const t of mine) expect(t.type === 'city' && t.price <= 280).toBe(true);
    }
    expect(state.decks.kabar).not.toEqual(DECKS.kabar);
    expect([...state.decks.kabar].sort()).toEqual(DECKS.kabar);
    expect([...state.decks.rezeki].sort()).toEqual(DECKS.rezeki);
    expect(state).toMatchObject({ round: 1, cap: 20, turn: 0, pot: 0, step: { type: 'roll' } });
  });

  it('seats players in random order', () => {
    const first = new Set(Array.from({ length: 40 }, (_, i) => createMatch({ mode: 'cepat', players: ['a', 'b', 'c'] }, seeded(i)).players[0]!.id));
    expect([...first].sort()).toEqual(['a', 'b', 'c']);
  });

  it('takes the round cap from the mode and the number of players', () => {
    const cap = (mode: 'cepat' | 'normal' | 'tuntas', n: number) => createMatch({ mode, players: ['a', 'b', 'c', 'd'].slice(0, n) }, seeded(1)).cap;
    expect([cap('cepat', 2), cap('cepat', 4), cap('normal', 3), cap('tuntas', 4)]).toEqual([18, 12, 24, 60]);
  });

  it('refuses fewer than two and more than four players', () => {
    expect(() => createMatch({ mode: 'normal', players: ['a'] }, seeded(1))).toThrow();
    expect(() => createMatch({ mode: 'normal', players: ['a', 'b', 'c', 'd', 'e'] }, seeded(1))).toThrow();
  });
});

describe('what players may see', () => {
  it('leaves out the deck order', () => {
    const view = publicView(blank());
    expect(view).not.toHaveProperty('decks');
    expect(view.players).toHaveLength(2);
  });
});

describe('rolling and moving', () => {
  it('moves clockwise by the dice and reports it', () => {
    const { state, events } = play(blank(), 0, { type: 'roll' }, dice(1, 2));
    expect(state.players[0]!.position).toBe(3);
    expect(events.slice(0, 2)).toEqual([
      { type: 'diceRolled', seat: 0, dice: [1, 2] },
      { type: 'tokenMoved', seat: 0, from: 0, to: 3, steps: 3, by: 'dice' },
    ]);
    expect(state.revision).toBe(1);
  });

  it('pays 150 for passing Gajian and for landing on it', () => {
    expect(landOn(blank(), 'kabar-2').events).toContainEqual({ type: 'salaryPaid', seat: 0, amount: 150 });
    const landed = landOn(blank(), 'gajian');
    expect(landed.state.players[0]).toMatchObject({ position: 0, cash: 1350 });
    expect(landed.state.step).toEqual({ type: 'end' });
  });

  it('lets only the player whose turn it is act, and only once per roll', () => {
    refuse(blank(), 1, { type: 'roll' });
    refuse(landOn(blank(), 'gajian').state, 0, { type: 'roll' });
    refuse(blank(), 0, { type: 'endTurn' });
  });

  it('gives another roll after doubles', () => {
    const { state } = landOn(blank(), 'pajak-parkir', 2, 2);
    expect(state).toMatchObject({ turn: 0, doubles: 1, step: { type: 'roll' } });
  });

  it('sends the third double in one turn to Macet without moving or paying salary', () => {
    const start = blank();
    start.doubles = 2;
    start.players[0]!.position = 34;
    const { state, events } = play(start, 0, { type: 'roll' }, dice(3, 3));
    expect(state.players[0]).toMatchObject({ position: tileIndex('macet'), jam: 2, cash: 1200 });
    expect(state.step).toEqual({ type: 'end' });
    expect(events).toContainEqual({ type: 'tokenMoved', seat: 0, from: 34, to: 9, steps: 0, by: 'jam' });
  });

  it('passes the turn on, clears the turn counters and skips bankrupt players', () => {
    const start = blank(3);
    Object.assign(start, { step: { type: 'end' }, doubles: 1, offers: 2 });
    start.players[1]!.out = 1;
    const { state, events } = play(start, 0, { type: 'endTurn' });
    expect(state).toMatchObject({ turn: 2, round: 1, doubles: 0, offers: 0, step: { type: 'roll' } });
    expect(events).toEqual([{ type: 'turnStarted', seat: 2, round: 1 }]);
  });

  it('starts a new round after the last solvent seat', () => {
    const start = blank(3);
    Object.assign(start, { step: { type: 'end' }, turn: 1 });
    start.players[2]!.out = 1;
    expect(play(start, 1, { type: 'endTurn' }).state).toMatchObject({ turn: 0, round: 2 });
  });
});

describe('tiles', () => {
  it('sells an unowned city or transport at its listed price', () => {
    const { state } = landOn(blank(), 'padang');
    expect(state.step).toEqual({ type: 'buy', tile: tileIndex('padang') });
    const bought = play(state, 0, { type: 'buy' });
    expect(bought.state.players[0]!.cash).toBe(980);
    expect(tile(bought.state, 'padang').owner).toBe(0);
    expect(bought.state.step).toEqual({ type: 'end' });
    expect(landOn(blank(), 'stasiun-tugu').state.step.type).toBe('buy');
  });

  it('refuses a purchase without enough cash, but lets the player raise it first', () => {
    const start = blank();
    own(start, 0, 'padang');
    start.players[0]!.cash = 200;
    const { state } = landOn(start, 'medan');
    refuse(state, 0, { type: 'buy' });
    const raised = play(state, 0, { type: 'mortgage', tile: tileIndex('padang') }).state;
    expect(raised.step.type).toBe('buy');
    expect(play(raised, 0, { type: 'buy' }).state.players[0]!.cash).toBe(70);
  });

  it('puts taxes in the pot, and Pasar Malam pays the pot out', () => {
    const taxed = landOn(blank(), 'pajak-parkir').state;
    expect(taxed).toMatchObject({ pot: 50, players: [{ cash: 1150 }, {}] });
    const start = blank();
    start.pot = 170;
    const { state, events } = landOn(start, 'pasar-malam');
    expect(state).toMatchObject({ pot: 0, players: [{ cash: 1370 }, {}] });
    expect(events).toContainEqual({ type: 'potCollected', seat: 0, amount: 170 });
    expect(types(landOn(blank(), 'pasar-malam').events)).not.toContain('potCollected');
  });

  it('does nothing on a tile you own', () => {
    const start = blank();
    own(start, 0, 'padang');
    expect(landOn(start, 'padang').state).toMatchObject({ step: { type: 'end' }, players: [{ cash: 1200 }, {}] });
  });
});

describe('Macet', () => {
  const stuck = (jam = 2) => {
    const state = blank();
    Object.assign(state.players[0]!, { position: tileIndex('macet'), jam });
    return state;
  };

  it('catches anyone who lands there, and doubles give no extra roll', () => {
    const { state, events } = landOn(blank(), 'macet', 2, 2);
    expect(state).toMatchObject({ step: { type: 'end' }, players: [{ jam: 2 }, {}] });
    expect(events).toContainEqual({ type: 'jammed', seat: 0 });
  });

  it('frees you for 50, after which you roll as usual', () => {
    const paid = play(stuck(), 0, { type: 'payJam' }).state;
    expect(paid).toMatchObject({ pot: 50, step: { type: 'roll' }, players: [{ cash: 1150, jam: 0 }, {}] });
    expect(landOn(paid, 'pasar-malam', 2, 2).state.step.type).toBe('roll');
    const poor = stuck();
    poor.players[0]!.cash = 49;
    refuse(poor, 0, { type: 'payJam' });
    refuse(blank(), 0, { type: 'payJam' });
  });

  it('takes a Jalan Tikus card and returns it to the bottom of its deck', () => {
    refuse(stuck(), 0, { type: 'usePass' });
    const start = stuck();
    start.decks.rezeki = start.decks.rezeki.filter((id) => id !== 'r08');
    start.players[0]!.passes = ['r08'];
    const { state } = play(start, 0, { type: 'usePass' });
    expect(state.players[0]).toMatchObject({ jam: 0, passes: [], cash: 1200 });
    expect(state.decks.rezeki.at(-1)).toBe('r08');
    refuse({ ...blank(), players: [{ ...start.players[0]!, jam: 0 }, start.players[1]!] }, 0, { type: 'usePass' });
  });

  it('frees you on doubles: you move, with no extra roll', () => {
    const { state, events } = play(stuck(), 0, { type: 'roll' }, dice(1, 1));
    expect(state.players[0]).toMatchObject({ position: 11, jam: 0 });
    expect(events).toContainEqual({ type: 'jamLeft', seat: 0, how: 'doubles' });
    expect(play(state, 0, { type: 'buy' }).state.step).toEqual({ type: 'end' });
  });

  it('keeps you after the first failed roll, then charges 50 and moves you by the second', () => {
    const once = play(stuck(), 0, { type: 'roll' }, dice(1, 2));
    expect(once.state).toMatchObject({ step: { type: 'end' }, players: [{ position: 9, jam: 1, cash: 1200 }, {}] });
    const twice = play(stuck(1), 0, { type: 'roll' }, dice(1, 2));
    expect(twice.state).toMatchObject({ pot: 50, step: { type: 'buy' }, players: [{ position: 12, jam: 0, cash: 1150 }, {}] });
    expect(types(twice.events)).toEqual(['diceRolled', 'paid', 'jamLeft', 'tokenMoved']);
  });

  it('lets a player without cash raise the forced fee, then moves', () => {
    const start = stuck(1);
    start.players[0]!.cash = 10;
    own(start, 0, 'padang');
    const waiting = play(start, 0, { type: 'roll' }, dice(1, 2)).state;
    expect(waiting).toMatchObject({ step: { type: 'debt' }, players: [{ position: 9 }, {}] });
    const { state } = play(waiting, 0, { type: 'mortgage', tile: tileIndex('padang') });
    expect(state).toMatchObject({ pot: 50, players: [{ position: 12, cash: 70, jam: 0 }, {}] });
  });
});

describe('Bandara', () => {
  it('books a flight for 50, which ends the movement even after doubles', () => {
    const { state } = landOn(blank(), 'bandara', 2, 2);
    expect(state.step).toEqual({ type: 'airport' });
    const booked = play(state, 0, { type: 'bookFlight' }).state;
    expect(booked).toMatchObject({ pot: 50, step: { type: 'end' }, players: [{ cash: 1150, flight: true }, {}] });
    expect(play(state, 0, { type: 'skipFlight' }).state).toMatchObject({ pot: 0, step: { type: 'roll' } });
  });

  it('is not offered without the money', () => {
    const start = blank();
    start.players[0]!.cash = 49;
    expect(landOn(start, 'bandara').state.step).toEqual({ type: 'end' });
  });

  const flying = () => {
    const state = blank();
    Object.assign(state.players[0]!, { position: tileIndex('bandara'), flight: true });
    return state;
  };

  it('flies to any other tile, collects salary past Gajian and gives no extra roll', () => {
    refuse(flying(), 0, { type: 'fly', tile: tileIndex('bandara') });
    refuse(flying(), 0, { type: 'fly', tile: 36 });
    refuse(blank(), 0, { type: 'fly', tile: 5 });
    const { state, events } = play(flying(), 0, { type: 'fly', tile: tileIndex('kupang') });
    expect(state.players[0]).toMatchObject({ position: 1, cash: 1350, flight: false });
    expect(events[0]).toEqual({ type: 'tokenMoved', seat: 0, from: 27, to: 1, steps: 10, by: 'flight' });
    expect(play(state, 0, { type: 'buy' }).state.step).toEqual({ type: 'end' });
    expect(play(flying(), 0, { type: 'fly', tile: tileIndex('jakarta') }).state.players[0]!.cash).toBe(1200);
  });

  it('may be given up by rolling instead', () => {
    const { state } = play(flying(), 0, { type: 'roll' }, dice(1, 2));
    expect(state.players[0]).toMatchObject({ position: 30, flight: false });
  });
});

describe('cards', () => {
  afterEach(() => void delete CARDS.test);
  const draw = (card: string, setup: (state: ReturnType<typeof blank>) => void = () => undefined, players = 2) => {
    const state = blank(players);
    nextCard(state, card);
    setup(state);
    return landOn(state, card.startsWith('k') ? 'kabar-21' : 'rezeki-14');
  };

  it('go to the bottom of the deck after use', () => {
    const { state, events } = draw('k05');
    expect(events).toContainEqual({ type: 'cardDrawn', seat: 0, card: 'k05' });
    expect(state.decks.kabar.at(-1)).toBe('k05');
    expect(state.decks.kabar).toHaveLength(12);
  });

  it('pay from the bank and charge into the pot', () => {
    expect(draw('k05').state).toMatchObject({ pot: 0, players: [{ cash: 1300 }, {}] });
    expect(draw('k06').state).toMatchObject({ pot: 40, players: [{ cash: 1160 }, {}] });
  });

  it('collect from and pay to every solvent player', () => {
    const bankruptThird = (state: ReturnType<typeof blank>) => void (state.players[2]!.out = 1);
    expect(draw('r02', bankruptThird, 4).state.players.map((p) => p.cash)).toEqual([1250, 1175, 1200, 1175]);
    expect(draw('r03', bankruptThird, 4).state.players.map((p) => p.cash)).toEqual([1160, 1220, 1200, 1220]);
  });

  it('charge per building level, and nothing without buildings', () => {
    const built = draw('k08', (state) => {
      own(state, 0, 'kupang', 'labuan-bajo');
      own(state, 1, 'padang');
      tile(state, 'kupang').level = 2;
      tile(state, 'labuan-bajo').level = 1;
      tile(state, 'padang').level = 4;
    });
    expect(built.state).toMatchObject({ pot: 45, players: [{ cash: 1155 }, {}] });
    expect(types(draw('k08').events)).not.toContain('paid');
  });

  it('advance to a tile and resolve it, with salary when passing Gajian', () => {
    expect(draw('k07').state).toMatchObject({ step: { type: 'buy', tile: tileIndex('surabaya') }, players: [{ cash: 1200 }, {}] });
    expect(draw('k01').state.step).toEqual({ type: 'airport' });
    expect(draw('r07').state.players[0]).toMatchObject({ position: 0, cash: 1350 });
    expect(draw('k09').state.step).toEqual({ type: 'buy', tile: tileIndex('stasiun-tugu') });
    expect(draw('r12').state.step).toEqual({ type: 'buy', tile: tileIndex('manado') });
  });

  it('move back without salary, also past Gajian', () => {
    expect(draw('k02').state.players[0]).toMatchObject({ position: tileIndex('pasar-malam'), cash: 1200 });
    const start = blank();
    nextCard(start, 'k02');
    const { state, events } = landOn(start, 'kabar-2'); // rolls past Gajian once, then goes back over it
    expect(state.players[0]).toMatchObject({ position: tileIndex('jakarta'), cash: 1350 });
    expect(events).toContainEqual({ type: 'tokenMoved', seat: 0, from: 2, to: 35, steps: -3, by: 'card' });
  });

  it('can lead to another card tile, which draws again', () => {
    CARDS.test = { id: 'test', text: { id: '', en: '' }, effect: { type: 'moveTo', tile: 'rezeki-31' } };
    const { state, events } = draw('k05', (s) => {
      s.decks.kabar.unshift('test');
      nextCard(s, 'r01');
    });
    expect(types(events).filter((type) => type === 'cardDrawn')).toHaveLength(2);
    expect(state.players[0]).toMatchObject({ position: 31, cash: 1320 });
  });

  it('send you to Macet without salary', () => {
    expect(draw('k03').state).toMatchObject({ step: { type: 'end' }, players: [{ position: 9, jam: 2, cash: 1200 }, {}] });
  });

  it('keep a Jalan Tikus card out of the deck while someone holds it', () => {
    const { state } = draw('k04');
    expect(state.players[0]!.passes).toEqual(['k04']);
    expect(state.decks.kabar).not.toContain('k04');
  });

  it('upgrade one property for free, by the normal building rules', () => {
    const { state } = draw('r04', (s) => {
      own(s, 0, 'kupang', 'labuan-bajo', 'padang');
      s.players[0]!.cash = 0;
    });
    expect(state.step).toEqual({ type: 'freeBuild' });
    refuse(state, 0, { type: 'freeBuild', tile: tileIndex('padang') });
    const built = play(state, 0, { type: 'freeBuild', tile: tileIndex('kupang') });
    expect(tile(built.state, 'kupang').level).toBe(1);
    expect(built.state).toMatchObject({ step: { type: 'end' }, players: [{ cash: 0 }, {}] });
    expect(draw('r04').state.step).toEqual({ type: 'end' });
  });
});

describe('who acts, and the safe option when the clock runs out', () => {
  it('rolls, declines, skips, passes, rejects, settles or ends the turn', () => {
    const start = blank();
    expect([waitingFor(start), defaultMove(start, 0), defaultMove(start, 1)]).toEqual([[0], { type: 'roll' }, null]);
    const buying = landOn(start, 'padang').state;
    expect(defaultMove(buying, 0)).toEqual({ type: 'decline' });
    const auction = play(buying, 0, { type: 'decline' }).state;
    expect([waitingFor(auction), defaultMove(auction, 1)]).toEqual([[0, 1], { type: 'pass' }]);
    expect(defaultMove(landOn(start, 'bandara').state, 0)).toEqual({ type: 'skipFlight' });
    expect(defaultMove(landOn(start, 'gajian').state, 0)).toEqual({ type: 'endTurn' });
  });

  it('takes the most valuable upgrade when a free one is not chosen', () => {
    const start = blank();
    own(start, 0, 'kupang', 'labuan-bajo');
    nextCard(start, 'r04');
    expect(defaultMove(landOn(start, 'rezeki-14').state, 0)).toEqual({ type: 'freeBuild', tile: tileIndex('labuan-bajo') });
  });

  it('offers nothing to anyone who may not act', () => {
    expect(legalActions(blank(), 1)).toEqual([]);
    expect(legalActions(blank(), 9)).toEqual([]);
  });
});
