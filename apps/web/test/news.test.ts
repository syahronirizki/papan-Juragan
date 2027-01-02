import { createMatch, earned, isPayment, playOut, publicView, type GameEvent, type ModeId } from '@juragan/engine';
import { afterEach, describe, expect, it } from 'vitest';
import { seeded } from '../../../packages/engine/test/helpers';
import { byTurn, landing, payment, sentence } from '../src/news';
import { money } from '../src/i18n';
import { change } from '../src/settings';

const NAMES = ['Ani', 'Budi', 'Citra', 'Dewi'];
const reader = (me = 0, mode: ModeId = 'normal') => ({ me, mode, name: (seat: number) => NAMES[seat]! });
const tell = (event: GameEvent, me = 0, mode?: ModeId) => sentence(event, reader(me, mode));

/** These say nothing by themselves, because the event right before or after them does. */
const SILENT = ['flightBooked'];

describe('the sign above a token that has stopped', () => {
  it.each(['cepat', 'normal', 'tuntas', 'klasik'] as const)('says what then happens, in every match (%s)', (mode) => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 40; seed++) {
      let before = publicView(createMatch({ mode, players: ['a', 'b', 'c'] }, seeded(seed)));
      let dice: number | undefined;
      playOut(createMatch({ mode, players: ['a', 'b', 'c'] }, seeded(seed)), ['bold', 'careful', 'bold'], seeded(seed + 1), (state, events) => {
        events.forEach((event, i) => {
          if (event.type === 'turnStarted') dice = undefined;
          if (event.type === 'diceRolled') dice = event.dice[0] + event.dice[1];
          if (event.type !== 'tokenMoved') return;
          const [title, text, lap] = landing(event, before, dice, reader(0, mode));
          expect(title).not.toBe('');
          expect(text).not.toMatch(/undefined|null|NaN|\{|\}|^[a-z]/);
          const next = events.slice(i + 1).findIndex(({ type }) => type === 'tokenMoved');
          const rest = events.slice(i + 1, next < 0 ? undefined : i + 1 + next);
          const paid = rest.find((one) => one.type === 'paid' && one.reason === 'rent' && one.seat === event.seat);
          const owed = state.debts.find(({ seat, reason }) => seat === event.seat && reason === 'rent');
          const rent = paid?.type === 'paid' ? paid.amount : next < 0 ? owed?.amount : undefined;
          if (rent) {
            seen.add('rent');
            expect(text).toMatch(/^Milik(mu| \S+)\. Sewa Rp/);
            expect(Number(text!.match(/Rp([\d.]+)/)![1]!.replace('.', ''))).toBe(rent);
          } else if (next < 0 && state.step.type === 'buy') {
            seen.add('free');
            expect(text).toMatch(/^Belum ada pemilik\. Harga Rp/);
          } else if (!rest.some(({ type }) => type === 'bankrupt')) expect(text).not.toMatch(/Sewa Rp|Belum ada pemilik/); // or there was nothing left to pay it with
          if (text!.endsWith('Tanpa sewa.')) seen.add('none');
          const first = !before.players[event.seat]!.lapped && state.players[event.seat]!.lapped === true && rest.some(({ type }) => type === 'salaryPaid');
          expect(lap !== undefined).toBe(first);
          if (first) seen.add('lap');
        });
        before = publicView(state);
      });
    }
    expect([...seen].sort()).toEqual(mode === 'normal' ? ['free', 'lap', 'none', 'rent'] : ['free', 'none', 'rent']);
  });

  it('speaks to the player at the screen', () => {
    const state = publicView(createMatch({ mode: 'normal', players: ['a', 'b'] }, seeded(1)));
    const move = { type: 'tokenMoved', seat: 0, from: 30, to: 1, steps: 7, by: 'dice' } as const;
    expect(landing(move, state, 7, reader(0))).toEqual(['Kupang', 'Belum ada pemilik. Harga Rp60\u00a0jt.', 'Kamu sudah satu putaran: sekarang boleh membangun di semua kotamu.']);
    expect(landing(move, state, 7, reader(1)).at(-1)).toBe('Ani sudah satu putaran: sekarang boleh membangun di semua kotanya.');
    state.tiles[1]!.owner = 1;
    state.players[0]!.lapped = true;
    expect(landing(move, state, 7, reader(1))).toEqual(['Kupang', expect.stringMatching(/^Milikmu\. Sewa Rp/)]);
    state.tiles[1]!.mortgaged = true;
    expect(landing(move, state, 7, reader(0))).toEqual(['Kupang', 'Milik Budi, digadaikan. Tanpa sewa.']);
    state.tiles[1] = { ...state.tiles[1]!, owner: 0, mortgaged: false };
    expect(landing(move, state, 7, reader(0))).toEqual(['Kupang', 'Milikmu. Tanpa sewa.']);
  });
});

describe('what happened, in a sentence', () => {
  afterEach(() => change({ language: 'id' }));

  it.each(['id', 'en'] as const)('there is one for every kind of event (%s)', (language) => {
    change({ language });
    const told = new Map<string, string | null>();
    for (let seed = 1; seed < 120; seed += 2) {
      const mode = seed % 8 === 1 ? 'klasik' : 'cepat';
      const start = createMatch({ mode, players: ['a', 'b', 'c', 'd'] }, seeded(seed));
      playOut(start, ['bold', 'careful', 'bold', 'careful'], seeded(seed + 1), (_, events) => {
        for (const event of events) {
          const text = tell(event, 0, mode);
          if (isPayment(event)) expect(payment(event, reader(0, mode)), JSON.stringify(event)).toMatch(/Rp\d/);
          told.set(event.type, told.get(event.type) ?? text);
          if (text !== null) expect(text, JSON.stringify(event)).not.toMatch(/undefined|null|NaN|\{|\}|^[a-z]/);
        }
      });
    }
    expect(told.size).toBeGreaterThanOrEqual(25);
    expect(told.get('flightCancelled')).toBeTruthy();
    expect([...told].flatMap(([type, text]) => (text === null ? [type] : []))).toEqual(SILENT);
  });

  it('tells a loan from other money of the bank, and says what is left of it', () => {
    const borrowed: GameEvent = { type: 'received', seat: 0, amount: 250, loan: 300 };
    const back = (loan: number): GameEvent => ({ type: 'paid', seat: 0, to: null, amount: 100, reason: 'interest', loan });
    expect(tell(borrowed)).toBe('Kamu meminjam Rp250\u00a0jt dari bank dan harus mengembalikan Rp300\u00a0jt.');
    expect(tell(back(200), 1)).toBe('Ani mengembalikan Rp100\u00a0jt ke bank, sisa utang Rp200\u00a0jt.');
    expect(tell(back(0))).toBe('Kamu mengembalikan Rp100\u00a0jt ke bank. Utang lunas.');
    expect(tell({ type: 'received', seat: 0, amount: 50 })).toBe('Kamu menerima Rp50\u00a0jt.');
    change({ language: 'en' });
    expect(tell(borrowed)).toBe('You borrowed Rp250m from the bank, to be paid back as Rp300m.');
    expect(tell(back(200), 1)).toBe('Ani paid Rp100m back to the bank, Rp200m still to go.');
    expect(tell(back(0))).toBe('You paid Rp100m back to the bank. The loan is paid off.');
  });

  it('repeats what players said, as they wrote it', () => {
    const said = { type: 'said', seat: 1, text: 'Ini {cost} $& <b>ya</b>' } as const;
    expect(sentence(said, reader())).toBe('Budi: Ini {cost} $& <b>ya</b>');
    expect(sentence(said, reader(1))).toBe('Kamu: Ini {cost} $& <b>ya</b>');
  });

  it('speaks to the player, and about the others', () => {
    const rent: GameEvent = { type: 'paid', seat: 0, to: 1, amount: 40, reason: 'rent' };
    expect(tell(rent, 0)).toBe('Kamu membayar sewa Rp40\u00a0jt ke Budi.');
    expect(tell(rent, 1)).toBe('Ani membayar sewa Rp40\u00a0jt ke kamu.');
    change({ language: 'en' });
    expect(tell(rent, 0)).toBe('You paid Rp40m rent to Budi.');
    expect(tell(rent, 1)).toBe('Ani paid Rp40m rent to you.');
    expect(tell({ type: 'turnStarted', seat: 0, round: 2 }, 0)).toBe('Your turn.');
  });
});

describe('Klasik in a sentence', () => {
  it('counts houses, and calls a hotel a hotel', () => {
    const built = (level: number, mode: ModeId) => tell({ type: 'built', seat: 1, tile: 1, level, amount: 50 }, 0, mode);
    expect(built(3, 'klasik')).toBe('Budi membangun di Kupang, sekarang 3 rumah.');
    expect(built(5, 'klasik')).toBe('Budi membangun di Kupang, sekarang hotel.');
    expect(built(3, 'normal')).toBe('Budi membangun Pasar di Kupang.');
    expect(built(5, 'normal')).toBe('Budi membangun Landmark di Kupang.');
  });
  it('says how the rent of a utility came about', () => {
    const rent: GameEvent = { type: 'paid', seat: 0, to: 1, amount: 36, reason: 'rent', dice: 9 };
    expect(tell(rent, 0, 'klasik')).toBe('Kamu membayar sewa Rp36\u00a0jt ke Budi, 4 × 9.');
    change({ language: 'en' });
    expect(tell({ ...rent, amount: 90 }, 1, 'klasik')).toBe('Ani paid Rp90m rent to you, 10 × 9.');
    change({ language: 'id' });
  });
  it('names the interest on mortgaged land', () => {
    expect(tell({ type: 'paid', seat: 0, to: null, amount: 12, reason: 'interest' }, 0, 'klasik')).toBe('Kamu membayar bunga gadai Rp12\u00a0jt.');
  });
});

describe('an amount', () => {
  afterEach(() => change({ language: 'id' }));
  it('has its sign in front when somebody owes more than they own', () => {
    expect([money(1200), money(0), money(-1295)]).toEqual(['Rp1.200\u00a0jt', 'Rp0\u00a0jt', '−Rp1.295\u00a0jt']);
    change({ language: 'en' });
    expect(money(-1295)).toBe('−Rp1,295m');
  });
});

describe('a payment in a sentence', () => {
  const goods = (cash: number) => ({ cash, tiles: [1], passes: 0 });
  it('says who paid whom in a trade, whichever side the cash is on', () => {
    const trade = (give: number, get: number): GameEvent => ({ type: 'tradeAccepted', trade: { from: 0, to: 1, give: goods(give), get: goods(get) } });
    expect(payment(trade(120, 0), reader(0))).toBe('Kamu membayar Rp120\u00a0jt ke Budi dalam tukar-menukar.');
    expect(payment(trade(0, 80), reader(0))).toBe('Budi membayar Rp80\u00a0jt ke kamu dalam tukar-menukar.');
  });
  it('says who gets what a bankrupt player has left', () => {
    const out = (to: number | null): GameEvent => ({ type: 'bankrupt', seat: 1, to, cash: 35, tiles: [] });
    expect(payment(out(0), reader(0))).toBe('Budi bangkrut. Sisa uang Rp35\u00a0jt untuk kamu.');
    expect(payment(out(null), reader(0))).toBe('Budi bangkrut. Sisa uang Rp35\u00a0jt untuk bank.');
  });
  it('tells giving up from going bankrupt, in both languages', () => {
    const event: GameEvent = { type: 'bankrupt', seat: 1, to: null, cash: 35, tiles: [], gaveUp: true };
    expect(tell(event)).toBe('Budi menyerah.');
    expect(tell(event, 1)).toBe('Kamu menyerah.');
    expect(tell({ ...event, gaveUp: undefined } as GameEvent)).toBe('Budi bangkrut.');
    expect(payment(event, reader(0))).toBe('Budi menyerah. Sisa uang Rp35\u00a0jt untuk bank.');
    change({ language: 'en' });
    expect(tell(event)).toBe('Budi gave up.');
    expect(payment({ ...event, to: 0 }, reader(0))).toBe('Budi gave up. The last Rp35m went to you.');
    change({ language: 'id' });
  });
});

describe('the list of what happened', () => {
  it.each([2, 3, 4])('says what every event did to the cash of a player, exactly as the engine counts it (%i players)', (count) => {
    const kinds = new Set<string>();
    for (let seed = 1; seed < 160; seed += 2) {
      const start = createMatch({ mode: seed % 8 === 1 ? 'klasik' : 'cepat', players: ['a', 'b', 'c', 'd'].slice(0, count) }, seeded(seed));
      let before = start.players.map(({ cash }) => cash);
      const styles = (['bold', 'careful', 'bold', 'careful'] as const).slice(0, count);
      playOut(start, styles, seeded(seed + 1), ({ players }, events) => {
        const told = before.map((cash, seat) => events.reduce((sum, event) => sum + earned(event, seat), cash));
        expect(told, JSON.stringify(events)).toEqual(players.map(({ cash }) => cash));
        before = told;
        for (const event of events) if (players.some((_, seat) => earned(event, seat) !== 0)) kinds.add(event.type);
      });
    }
    // Money moves in every way there is, or this proves little.
    const ways = ['salaryPaid', 'received', 'paid', 'potCollected', 'bought', 'auctionEnded', 'built', 'sold', 'mortgaged', 'redeemed', 'bankrupt'];
    expect([...kinds]).toEqual(expect.arrayContaining(ways));
  });

  it('counts both sides of a trade', () => {
    const event: GameEvent = { type: 'tradeAccepted', trade: { from: 0, to: 2, give: { cash: 120, tiles: [], passes: 0 }, get: { cash: 0, tiles: [5], passes: 0 } } };
    expect([0, 1, 2].map((seat) => earned(event, seat))).toEqual([-120, 0, 120]);
    expect(earned({ ...event, type: 'tradeOffered' }, 0)).toBe(0);
  });

  it('puts the newest turn first, and in it the newest event', () => {
    const events: GameEvent[] = [
      { type: 'salaryPaid', seat: 3, amount: 200 }, // the beginning of this turn is no longer known
      { type: 'turnStarted', seat: 0, round: 2 },
      { type: 'diceRolled', seat: 0, dice: [1, 2] },
      { type: 'jammed', seat: 0 },
      { type: 'turnStarted', seat: 1, round: 2 },
    ];
    const turns = byTurn(events.map((event, id) => ({ id, event })));
    expect(turns.map(({ start, entries }) => [start?.seat, entries.map(({ id }) => id)])).toEqual([[1, []], [0, [3, 2]], [undefined, [0]]]);
    expect(byTurn([])).toEqual([]);
  });
});
