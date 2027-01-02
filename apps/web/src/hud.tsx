// Everything around the board during a match: who plays, what to do now, and the deed of a tile.
// What is offered comes from legalActions, so nothing here knows the rules.
import { afterSale, buildingSale, CARDS, legalActions, loanFor, mortgageValue, needsToBuild, netWorth, redeemPrice, REGION_TILES, REGIONS, rentAt, rentFor, routeOf, RULES, rulesOf, tileAhead, TILES, toRepay, transferFee, waitingFor, whyNot } from '@juragan/engine';
import type { CityTile, Goods, Move, Obstacle, Option, PublicState, Seat, TaxTile, Trade } from '@juragan/engine';
import { CHAT_LENGTH, chatSchema, EMOTE_GAP, EMOTES, type ClientMessageInput, type Emote } from '@juragan/protocol';
import { Fragment, type ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { PLAYER_COLORS, tileColor } from './colors';
import { startProperty, type PropertyKind } from './dialogs';
import { inMode, language, levelName, money, t, type TextKey } from './i18n';
import { openingText, placeText, sentence, taxNumbers } from './news';
import { usePanel } from './panels';
import { Amount, Band, Cash, Countdown, Key, Main, myself, nameOf, Notice, Picture, readerOf, rentText, seatInfo, Sign, stock, tileName } from './parts';
import { after, afterTrade, gains } from './preview';
import { act, alone, lastCard, lastRoll, log, mySeat, playing, room, running, said, selected, send, shown, unanswered } from './room';
import { open } from './screen';
import { showPlayer } from './screens';
import { change, settings, type Action } from './settings';
import { leader, progress, regionsOf } from './standing';
import { lookAround, lookAt, lookBack, pointed, Trouble } from './table';

// ---------------------------------------------------------------- The three tools

const Icon = ({ path }: { path: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={path} />
  </svg>
);

const mayFill = globalThis.document?.fullscreenEnabled === true;
function fill(): void {
  const done = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  done.catch(() => undefined); // the browser said no, so everything stays as it is
}

const TOOLS = [
  { action: 'map', name: 'wholeBoard', path: 'M4 4h16v16H4zM8.500 4v16M15.500 4v16M4 8.500h16M4 15.500h16', run: lookAround, shown: true },
  { action: 'full', name: 'fullscreen', path: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', run: fill, shown: mayFill },
  { action: 'menu', name: 'menu', path: 'M4 7h16M4 12h16M4 17h16', run: () => open('pause'), shown: true },
] as const;

/** Things to say, and a field for anything else. They appear above the token of whoever says them. */
function Emotes() {
  const list = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [wait, setWait] = useState(false);
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(false), EMOTE_GAP);
    return () => clearTimeout(timer);
  }, [wait]);
  const say = (message: ClientMessageInput) => {
    send(message);
    setWait(true);
    list.current?.hidePopover();
    field.current?.blur(); // or the next key would still be meant for it
  };
  const choose = (emote: Emote) => void (wait || say({ t: 'emote', emote }));
  const write = (event: Event) => {
    event.preventDefault();
    const { data: text } = chatSchema.safeParse(field.current!.value);
    if (wait || !text) return; // what was written stays
    field.current!.value = '';
    say({ t: 'chat', text });
  };
  // In the same step as the picture, or a digit would be lost that comes just when the list says it is ready again.
  useLayoutEffect(() => {
    // While they are open the digits choose, before any other key is looked at. In the field they are only digits.
    const listen = (event: KeyboardEvent) => {
      const emote = EMOTES[Number(event.key) - 1];
      if ((!emote && event.key !== '0') || event.target === field.current || !list.current?.matches(':popover-open')) return;
      event.stopImmediatePropagation();
      event.preventDefault();
      if (emote) choose(emote);
      else field.current!.focus();
    };
    addEventListener('keydown', listen, { capture: true });
    return () => removeEventListener('keydown', listen, { capture: true });
  });
  return (
    <>
      <button type="button" class="tool" data-key="emote" title={t('emote')} popovertarget="emotes">
        <Icon path="M4 5h16v11h-9l-4 4v-4H4zM9 10h.01M15 10h.01" />
        <span class="spoken">{t('emote')}</span>
        <Key action="emote" />
      </button>
      <div id="emotes" class="emotes" popover="auto" ref={list} role="group" aria-label={t('emote')}>
        {EMOTES.map((emote, i) => (
          <button key={emote} type="button" aria-disabled={wait || undefined} onClick={() => choose(emote)}>
            {t(emote)}
            {i < 9 && <kbd aria-hidden="true">{i + 1}</kbd>}
          </button>
        ))}
        <form onSubmit={write}>
          <input ref={field} maxLength={CHAT_LENGTH} placeholder={t('ownWords')} aria-label={t('ownWords')} autocomplete="off" enterkeyhint="send" />
          <button type="submit" aria-disabled={wait || undefined}>
            {t('sendWords')}
          </button>
        </form>
      </div>
    </>
  );
}

const isLast = ({ round, cap }: PublicState): boolean => round === cap;

function Top({ state, me }: { state: PublicState; me: Seat }) {
  const panel = usePanel<HTMLElement>();
  const roll = lastRoll.value;
  return (
    <header class="top" ref={panel}>
      <button type="button" class="round" data-key="history" title={t('history')} aria-haspopup="dialog" onClick={() => open('history')}>
        <span>
          <span>{isLast(state) ? t('lastRound') : state.cap === null ? t('inRound', { n: state.round }) : t('round', { round: state.round, cap: state.cap })}</span>
          <span class={roll ? '' : 'spoken'}>
            {roll && `${t('dice')} `}
            <b data-testid="dice">{roll && `${roll[0]} + ${roll[1]}`}</b>
          </span>
          <span class="spoken">{t('history')}</span>
        </span>
        <Icon path="M6 9l6 6 6-6" />
        <Key action="history" />
      </button>
      <p class="spoken" aria-live="polite" data-testid="said">
        {said.value}
      </p>
      {state.players[me]?.out === null && <Emotes />}
      {TOOLS.map(
        ({ action, name, path, run, shown }) =>
          shown && (
            <button key={action} type="button" class="tool" data-key={action} title={t(name)} onClick={run}>
              <Icon path={path} />
              <span class="spoken">{t(name)}</span>
              <Key action={action} />
            </button>
          ),
      )}
    </header>
  );
}

// ---------------------------------------------------------------- Players

/** One dot for each region: a speck, half full, or full when all of it is theirs. */
function Regions({ state, seat }: { state: PublicState; seat: Seat }) {
  const regions = regionsOf(state, seat);
  const whole = regions.filter(({ has }) => has === 'all').map(({ region }) => REGIONS[region]!.name);
  return (
    <>
      <svg class="regions" viewBox="0 0 80 10" aria-hidden="true">
        {regions.map(({ region, has }, i) => (
          <g key={region} data-region={region} data-has={has} transform={`translate(${i * 10 + 5} 5)`} style={{ '--region': REGIONS[region]!.color }}>
            <circle r={has === 'none' ? 1.5 : 4} />
            {has === 'some' && <path d="M-4 0a4 4 0 0 0 8 0z" />}
          </g>
        ))}
      </svg>
      {whole.length > 0 && <p class="spoken">{t('wholeRegions', { regions: whole.join(', ') })}</p>}
    </>
  );
}

function Players({ state, me }: { state: PublicState; me: Seat }) {
  const panel = usePanel<HTMLUListElement>();
  const first = leader(state);
  const active = state.step.type === 'over' ? -1 : state.turn;
  return (
    <ul class="players" ref={panel} aria-label={t('seats')}>
      {state.players.map(({ id, cash, out, gaveUp, jam, loan }, seat) => {
        const { name, piece, bot, sharp, connected, standIn } = seatInfo(state, seat);
        const note = out !== null ? t(gaveUp ? 'gaveUp' : 'bankrupt') : standIn ? t('standIn') : !bot && !connected ? t('away') : jam > 0 ? t('stuck') : bot ? t(sharp ? 'sharp' : 'bot') : null;
        return (
          <li key={id} class={`plate player ${seat === active ? 'turn' : ''} ${out === null ? '' : 'out'}`} style={{ '--rim': PLAYER_COLORS[seat] }} aria-current={seat === active ? 'true' : undefined}>
            <Picture piece={piece} />
            {seat === first && (
              <svg class="leads" viewBox="0 0 24 20" aria-hidden="true">
                <path d="M2 5.5l5.5 4.5L12 2l4.5 8L22 5.5 20 18H4z" />
              </svg>
            )}
            <div>
              <p class="name">
                <Sign seat={seat} />
                {name}
              </p>
              {seat === first && <p class="spoken">{t('leads')}</p>}
              <Cash amount={cash} />
              {out === null && <p class="worth">{t('worthAll', { cost: money(netWorth(state, seat)) })}</p>}
              {loan && <p class="note owes">{t('owes', { cost: money(loan) })}</p>}
              {out === null && <Regions state={state} seat={seat} />}
              {note && <p class="note">{note}</p>}
            </div>
            {seat === active && <span class="tag">{t('turnTag')}</span>}
            <button type="button" class="over" data-key={seat === me ? 'player' : undefined} aria-haspopup="dialog" onClick={() => showPlayer(seat)}>
              <span class="spoken">{t('worthOf', { name })}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// ---------------------------------------------------------------- What to do now

const goodsText = ({ cash, tiles, passes }: Goods): string =>
  [cash > 0 && money(cash), ...tiles.map(tileName), passes > 0 && t('passCount', { n: passes })].filter(Boolean).join(', ') || t('nothing');

/** What a trade changes for both, in short sentences. */
export function tradeResult(state: PublicState, trade: Trade, me: Seat): string[] {
  const next = afterTrade(state, trade);
  if (!next) return [];
  const mine = gains(state, next, me);
  const other = me === trade.from ? trade.to : trade.from;
  const theirs = gains(state, next, other);
  const name = nameOf(state, other);
  const region = (id: string) => REGIONS[id]!.name;
  const [mineToGet, theirsToGet] = me === trade.from ? [trade.get, trade.give] : [trade.give, trade.get];
  const [fee, theirFee] = [transferFee(state, mineToGet.tiles), transferFee(state, theirsToGet.tiles)];
  return [
    ...(fee > 0 ? [t('feeMine', { cost: money(fee) })] : []),
    t('afterwards', { cost: money(next.players[me]!.cash) }),
    ...(theirFee > 0 ? [t('feeTheirs', { name, cost: money(theirFee) })] : []),
    ...mine.complete.map((id) => t('youComplete', { region: region(id) })),
    ...mine.buildable.map((id) => t('youBuild', { region: region(id) })),
    ...theirs.complete.map((id) => t('theyComplete', { name, region: region(id) })),
    ...theirs.buildable.map((id) => t('theyBuild', { name, region: region(id) })),
  ];
}

/** What owning this tile would mean, when it is bought for this price. */
function buyResult(state: PublicState, me: Seat, tile: number): string[] {
  const next = after(state, me, { type: 'buy' });
  if (!next) return [];
  const { complete, buildable } = gains(state, next, me);
  const { type } = TILES[tile]!;
  return [
    type === 'utility' ? t('utilityHere', { times: rentFor(next, tile, 1) }) : t(type === 'transport' ? 'transportHere' : 'rentHere', { cost: money(rentFor(next, tile)) }),
    ...complete.map((id) => t('completes', { region: REGIONS[id]!.name })),
    ...buildable.map((id) => t('canBuild', { region: REGIONS[id]!.name })),
    t('cashLeft', { cost: money(next.players[me]!.cash) }),
  ];
}

/** The last things that happened, without what the panel says in another way. */
function latest(state: PublicState): string[] {
  const reader = readerOf(state);
  return log.value
    .filter(({ event }) => !['turnStarted', 'cardDrawn', 'said'].includes(event.type))
    .slice(-2)
    .flatMap(({ event }) => sentence(event, reader) ?? []);
}

/** Whose land the player stands on who is playing, and what it costs to stop there. */
function landText(state: PublicState, me: Seat): string[] {
  const { position } = state.players[state.turn]!;
  const info = TILES[position]!;
  if (!('price' in info)) return [];
  const { owner, mortgaged } = state.tiles[position]!;
  const tile = info.name;
  if (owner === null) return [t('landFree', { tile, cost: money(info.price), rent: rentText(state, position) })];
  const whose = owner === me ? t('landMine') : t('landOf', { name: nameOf(state, owner) });
  return [t(mortgaged ? 'landMortgaged' : 'landOwned', { tile, whose, rent: rentText(state, position) })];
}

interface Now {
  title: string;
  lines: string[];
  /** The tile this is about. */
  tile?: number;
}

/** How to get the cash that is missing: from what one owns, or from the bank. */
function shortOf(state: PublicState, me: Seat, short: string): string[] {
  const loan = loanFor(state, me);
  const most = rulesOf(state.mode).loanLimit;
  const numbers = { short, cost: money(loan), total: money(toRepay(loan)), most: money(most) };
  if (!canRaise(legalActions(state, me))) return [t('loanOnly', numbers)];
  const bank = loan > 0 ? 'loanOr' : state.players[me]!.loan ? 'loanOpen' : 'loanMost';
  return [t('debtText', numbers), ...(most > 0 ? [t(bank, numbers)] : [])];
}

const canRaise = (options: Option[]): boolean => options.some(({ type }) => type === 'sell' || type === 'mortgage');

function describe(state: PublicState, me: Seat): Now {
  const { step } = state;
  const mine = waitingFor(state).includes(me);
  const player = state.players[me];
  const name = (seat: Seat) => (seat === me ? t('You') : nameOf(state, seat));
  switch (step.type) {
    case 'buy': {
      const tile = TILES[step.tile]!;
      const price = 'price' in tile ? tile.price : 0;
      if (!mine) return { title: t('turn', { name: name(state.turn) }), lines: [...latest(state), ...landText(state, me)] };
      const result = buyResult(state, me, step.tile);
      return { title: tile.name, tile: step.tile, lines: result.length ? result : [t('tooExpensive', { cost: money(price), cash: money(player!.cash) })] };
    }
    case 'auction': {
      const tile = TILES[step.tile]!;
      const { bidder, bid, active } = step;
      const lines = [bidder === null ? t('noBid') : bidder === me ? t('youLead', { cost: money(bid) }) : t('highBid', { cost: money(bid), name: name(bidder) })];
      if (me >= 0 && player!.out === null && !active.includes(me)) lines.push(t('youLeft'));
      if ('price' in tile) lines.push(t('boardPrice', { cost: money(tile.price) }));
      if (state.sale?.length) lines.push(t('saleLeft', { n: state.sale.length }));
      return { title: t('auction', { tile: tile.name }), tile: step.tile, lines };
    }
    case 'trade': {
      const { trade } = step;
      const { from, to, give, get } = trade;
      const title = to === me ? t('tradeFrom', { name: name(from) }) : from === me ? t('tradeWaiting', { name: name(to) }) : t('tradeBetween', { from: name(from), to: name(to) });
      const gives = (seat: number, what: typeof give) => `${t(seat === me ? 'youGive' : 'gives', { name: name(seat), goods: goodsText(what) })}.`;
      const goods = [gives(from, give), gives(to, get)];
      return { title, lines: to === me ? [...goods, ...tradeResult(state, trade, me)] : goods };
    }
    case 'debt': {
      const { seat, amount, dice } = state.debts[0]!;
      const cost = money(amount);
      if (seat !== me) return { title: t('turn', { name: name(state.turn) }), lines: [t('debtOther', { name: name(seat), cost })] };
      return { title: t('debtTitle', { cost }), lines: [...(dice ? [t('rentDice', { times: amount / dice, dice })] : []), ...shortOf(state, me, money(amount - player!.cash))] };
    }
    default: {
      if (player && player.out !== null) return { title: t('turn', { name: name(state.turn) }), lines: [t(player.gaveUp ? 'outOfGameGaveUp' : 'outOfGame'), ...latest(state).slice(-1), ...landText(state, me)] };
      if (!mine) return { title: t('turn', { name: name(state.turn) }), lines: [...latest(state), ...landText(state, me)] };
      if (step.type === 'airport') return { title: tileName(player!.position), lines: [t('airportText'), t('cashLeft', { cost: money(player!.cash - RULES.flightCost) })] };
      if (step.type === 'tax') return { title: tileName(step.tile), tile: step.tile, lines: [t('taxText', taxNumbers(TILES[step.tile] as TaxTile)), t('taxTime', taxNumbers(TILES[step.tile] as TaxTile))] };
      if (step.type === 'freeBuild') return { title: t('freeBuildTitle'), lines: [t('freeBuildText')] };
      if (step.type === 'roll' && player!.jam > 0) return { title: t('jamTitle'), lines: [t(player!.jam > 1 ? 'jammed2' : 'jammed1', { cost: money(RULES.jamFee), n: player!.jam })] };
      if (step.type === 'roll' && player!.flight) return { title: t('flightTitle'), lines: [t('flightText')] };
      if (step.type === 'roll' && state.doubles > 0) return { title: t('yourTurn'), lines: [...latest(state), t('rollAgain')] };
      // Instead of what happened before: a phone has no room for both, and the list has the rest.
      return { title: t('yourTurn'), lines: step.type === 'roll' && isLast(state) ? [t('lastRoundText')] : latest(state) };
    }
  }
}

/** A button for something smaller than the next step. */
function Second({ children, action, move, busy, onPress }: { children: ComponentChildren; action?: Action; move?: string; busy: boolean; onPress: () => void }) {
  return (
    <button type="button" class="second" data-key={action} data-move={move} aria-disabled={busy || undefined} onClick={() => !busy && onPress()}>
      {children}
      {action && <Key action={action} />}
    </button>
  );
}

/** Others bid in the meantime, so what was typed stays. The browser itself says so when it has become too low. */
function Bid({ min, max, busy }: { min: number; max: number; busy: boolean }) {
  const [typed, type] = useState<string | null>(null);
  const value = typed ?? String(min);
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (busy) return;
    act({ type: 'bid', amount: Number(value) });
    type(null);
  };
  return (
    <form class="bid" onSubmit={submit}>
      <Amount id="bid" label={t('bidLabel')} value={value} min={min} max={max} step={RULES.auctionStep} onChange={type} />
      <Main move="bid" busy={busy} timed>
        {t('bid')}
      </Main>
    </form>
  );
}

type Simple = Exclude<Move['type'], 'bid' | 'offerTrade' | 'giveUp' | PropertyKind>;
/** The first of these that is possible is the next step. */
const STEPS: Simple[] = ['buy', 'bookFlight', 'taxFixed', 'acceptTrade', 'roll', 'endTurn'];
/** The other answer. */
const REFUSALS: Simple[] = ['decline', 'pass', 'skipFlight', 'taxShare', 'rejectTrade', 'cancelTrade'];
const MANAGE = ['build', 'sell', 'mortgage', 'redeem'] as const;

function Controls({ state, me, options, busy }: { state: PublicState; me: Seat; options: Option[]; busy: boolean }) {
  const can = (type: Option['type']) => options.some((option) => option.type === type);
  const step = state.step;
  const price = step.type === 'buy' ? TILES[step.tile]! : null;
  const label = (type: Simple): string => {
    if (type === 'buy') return t('buy', { cost: money(price && 'price' in price ? price.price : 0) });
    if (type === 'bookFlight') return t('bookFlight', { cost: money(RULES.flightCost) });
    if (type === 'payJam') return t('payJam', { cost: money(RULES.jamFee) });
    if (type === 'borrow') return t('borrow', { cost: money(loanFor(state, me)) });
    if (type === 'repay') return t('repay', { cost: money(state.players[me]!.loan ?? 0) });
    return step.type === 'tax' ? t(type, taxNumbers(TILES[step.tile] as TaxTile)) : t(type);
  };
  const bid = options.find((option) => option.type === 'bid');
  const mayBid = bid !== undefined && bid.min <= bid.max;
  const refusal = REFUSALS.find(can);
  const next = STEPS.find(can);
  const managed = MANAGE.filter(can);
  const trading = options.find((option) => option.type === 'offerTrade');
  const mayTrade = trading !== undefined && trading.partners.length > 0;

  let main: ComponentChildren = null;
  let instead: ComponentChildren = null;
  let refusalIsMain = false;
  if (can('fly')) {
    main = <Main busy={busy} timed onPress={() => startProperty('fly')}>{t('pickPlace')}</Main>;
    instead = <Second move="roll" busy={busy} onPress={() => act({ type: 'roll' })}>{t('rollInstead')}</Second>;
  } else if (can('freeBuild')) {
    main = <Main busy={busy} timed onPress={() => startProperty('freeBuild')}>{t('pickCity')}</Main>;
  } else if (can('borrow') && managed.length === 0) {
    main = <Main move="borrow" busy={busy} timed onPress={() => act({ type: 'borrow' })}>{label('borrow')}</Main>;
  } else if (can('settleDebt')) {
    main = <Main busy={busy} timed onPress={() => startProperty(managed[0]!)}>{t('raise')}</Main>;
    instead = <Second move="settleDebt" busy={busy} onPress={() => act({ type: 'settleDebt' })}>{t('settleDebt')}</Second>;
  } else if (mayBid) {
    main = <Bid min={bid.min} max={bid.max} busy={busy} />;
  } else if (next) {
    main = <Main move={next} busy={busy} timed onPress={() => act({ type: next })}>{label(next)}</Main>;
  } else if (refusal && refusal !== 'cancelTrade') {
    refusalIsMain = true;
    main = <Main move={refusal} busy={busy} timed onPress={() => act({ type: refusal })}>{label(refusal)}</Main>;
  }
  return (
    <div class="moves">
      {main}
      <div class="tray">
        {refusal && !refusalIsMain && (
          <Second action="decline" move={refusal} busy={busy} onPress={() => act({ type: refusal })}>
            {label(refusal)}
          </Second>
        )}
        {(['payJam', 'usePass', 'repay', ...(managed.length > 0 ? (['borrow'] as const) : [])] as const).map((type) => can(type) && (
          <Second key={type} move={type} busy={busy} onPress={() => act({ type })}>
            {label(type)}
          </Second>
        ))}
        {instead}
        {managed.length > 0 && !can('settleDebt') && (
          <Second action="build" busy={busy} onPress={() => startProperty(managed[0]!)}>
            {t(managed[0] === 'build' ? 'build' : managed[0] === 'redeem' ? 'redeem' : 'raise')}
          </Second>
        )}
        {mayTrade && (
          <Second action="trade" busy={busy} onPress={() => open('trade')}>
            {t('trade')}
          </Second>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Hints in the first match

const HINTS: { id: string; text: TextKey; fits(state: PublicState, options: Option[], me: Seat): boolean }[] = [
  { id: 'debt', text: 'hintDebt', fits: (state, options) => state.step.type === 'debt' && canRaise(options) },
  { id: 'auction', text: 'hintAuction', fits: (_, options) => options.some(({ type }) => type === 'bid') },
  { id: 'buy', text: 'hintBuy', fits: (_, options) => options.some(({ type }) => type === 'buy') },
  { id: 'build', text: 'hintBuild', fits: (_, options) => options.some(({ type }) => type === 'build') },
  { id: 'trade', text: 'hintTrade', fits: (state, options, me) => options.some((option) => option.type === 'offerTrade' && option.partners.some(({ tiles }) => tiles.some((tile) => progress(state, tile, me)?.completes))) },
  { id: 'roll', text: 'hintRoll', fits: (state, options) => state.players.every(({ jam, flight }) => jam === 0 && !flight) && options.some(({ type }) => type === 'roll') },
];

/** Each one is shown once, at the moment it is about, and is over when that moment is. */
function Hint({ id, text, hidden }: { id: string; text: TextKey; hidden: boolean }) {
  const panel = usePanel<HTMLElement>();
  const understood = () => {
    const { seen } = settings.peek();
    if (!seen.includes(id)) change({ seen: [...seen, id] });
  };
  useEffect(() => understood, []);
  return (
    <aside class="hint" ref={panel} data-testid="hint" hidden={hidden}>
      <p>{t(text)}</p>
      <button type="button" onClick={understood}>
        {t('gotIt')}
      </button>
    </aside>
  );
}

/** How long the opening roll can be read when a bot goes on at once, in milliseconds. */
const OPENING = 7000;

/** Who threw what to begin. */
function Opening({ state }: { state: PublicState }) {
  const [opening] = useState(state.opening);
  const [early, setEarly] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setEarly(false), OPENING);
    return () => clearTimeout(timer);
  }, []);
  if (!opening || !(early || state.opening)) return null;
  return (
    <p class="card" role="status" data-testid="opening">
      {openingText(opening, readerOf(state))}
    </p>
  );
}

function Panel({ state, me }: { state: PublicState; me: Seat }) {
  const panel = usePanel<HTMLElement>();
  const { phase, host, seats } = room.value!;
  const paused = phase === 'paused' && !running.value;
  // Only what everyone can already see on the board may be answered.
  const busy = playing.value || unanswered.value !== null;
  const options = me >= 0 ? legalActions(state, me) : [];
  const { title, lines, tile } = describe(state, me);
  const card = lastCard.value;
  const hint = HINTS.find(({ id, fits }) => fits(state, options, me) && !settings.value.seen.includes(id));
  const mayResume = host === mySeat.value || alone.value;
  // I am out as well, or I would be a person who plays.
  const onlyBots = state.players.every(({ out }, seat) => out !== null || seatInfo(state, seat).bot);
  return (
    <section class={`plate now ${options.length ? 'mine' : ''}`} ref={panel} data-testid="controls" style={tile === undefined ? {} : { '--rim': tileColor(tile) }} aria-label={title}>
      {tile !== undefined && <Band tile={tile} />}
      <div class="head">
        <h2>{paused ? t('paused') : title}</h2>
        <Countdown />
      </div>
      <div class="say">
        <Opening state={state} />
        {card && !paused && (
          <p class="card" data-testid="card">
            {CARDS[card]!.text[language.value]}
          </p>
        )}
        <p>{paused ? t('pausedText', { name: seats.find(({ id }) => id === host)?.name ?? '' }) : lines.join(' ')}</p>
        {hint && <Hint key={hint.id} id={hint.id} text={inMode(state.mode, hint.text)} hidden={paused} />}
      </div>
      {paused
        ? mayResume && <Main timed onPress={() => send({ t: 'resume' })}>{t('resume')}</Main>
        : options.length > 0 && running.value && <Controls state={state} me={me} options={options} busy={busy} />}
      {onlyBots && running.value && host === mySeat.value && (
        // Without a key: whoever presses the one for the next step just when they go bankrupt would miss the end.
        <Second busy={false} onPress={() => send({ t: 'finish' })}>
          {t('toResults')}
        </Second>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- The deed of a tile

export function costOf(state: PublicState, kind: PropertyKind, tile: number): number {
  const info = TILES[tile]!;
  if (info.type === 'city' && kind === 'build') return info.build;
  // One building, or more when a hotel cannot become four houses.
  if (kind === 'sell') return afterSale(state, tile).reduce((sum, { tile, level }) => sum + (state.tiles[tile]!.level - level) * buildingSale((TILES[tile] as CityTile).build), 0);
  if ('price' in info && kind === 'mortgage') return mortgageValue(info.price);
  if (kind === 'redeem') return redeemPrice(state, tile);
  return 0;
}

export const doText = (state: PublicState, kind: PropertyKind, tile: number): string => t(`${kind}Do`, { cost: money(costOf(state, kind, tile)), tile: tileName(tile) });

const WHY: Record<Exclude<Obstacle, 'other' | 'bare'>, TextKey> = {
  full: 'whyFull', region: 'whyRegion', mortgaged: 'whyMortgaged', regionMortgaged: 'whyRegionMortgaged', even: 'whyEven', houses: 'whyHouses',
  hotels: 'whyHotels', cash: 'whyCash', buildings: 'whyBuildings', regionBuildings: 'whyRegionBuildings',
};

/** Why there is no button for something. Not what the deed shows anyway: that nothing stands there, or that there is a mortgage already. */
function obstacles(state: PublicState, me: Seat, tile: number, possible: PropertyKind[]): string[] {
  const info = TILES[tile]!;
  const region = info.type === 'city' ? info.region : null;
  const found = new Map<string, string[]>();
  for (const kind of MANAGE) {
    const obstacle = whyNot(state, me, kind, tile);
    if (possible.includes(kind) || obstacle === 'other' || obstacle === 'bare' || (kind === 'mortgage' && obstacle === 'mortgaged')) continue;
    const why = obstacle === null ? t('whyWait') : t(inMode(state.mode, WHY[obstacle]), {
      short: money(costOf(state, kind, tile) - state.players[me]!.cash),
      ...(region && { region: REGIONS[region]!.name, n: needsToBuild(state.mode, region), has: REGION_TILES[region]!.filter((one) => state.tiles[one]!.owner === me).length }),
    });
    found.set(why, [...(found.get(why) ?? []), t(kind)]);
  }
  return [...found].map(([why, kinds]) => `${kinds.join(', ')}: ${why}`);
}

/** From tile to tile around the board, starting at the own token. */
export function browse(by: number): void {
  const state = shown.value;
  if (!state) return;
  const from = selected.value ?? state.players[Math.max(myself(state), 0)]!.position;
  selected.value = tileAhead(routeOf(state), from, by);
  lookAt(selected.value);
}

export function closeDeed(): void {
  selected.value = null;
  lookBack();
}

/** Beside the mouse: what it points at. The keyboard has the deeds, which say all of this. */
function Tip({ state }: { state: PublicState }) {
  if (!pointed.value || pointed.value.tile === selected.value) return null;
  const { tile, x, y } = pointed.value;
  const info = TILES[tile]!;
  const { owner, mortgaged } = state.tiles[tile]!;
  // Towards the middle of the window, so there is always room.
  const style = { '--rim': tileColor(tile), [x > innerWidth / 2 ? 'right' : 'left']: `${(x > innerWidth / 2 ? innerWidth - x : x) + 16}px`, [y > innerHeight / 2 ? 'bottom' : 'top']: `${(y > innerHeight / 2 ? innerHeight - y : y) + 16}px` };
  return (
    <div class="plate tip" style={style} aria-hidden="true" data-testid="tip">
      <b>{info.name}</b>
      {'price' in info ? (
        <dl>
          <dt>{t('price')}</dt>
          <dd>{money(info.price)}</dd>
          <dt>{t('owner')}</dt>
          <dd>{owner === null ? t('noOwner') : nameOf(state, owner)}</dd>
          <dt>{t('rent')}</dt>
          <dd>{rentText(state, tile)}</dd>
        </dl>
      ) : (
        <p>{placeText(state, tile)}</p>
      )}
      {mortgaged && <p>{t('isMortgaged')}</p>}
    </div>
  );
}

function Deed({ state, me, tile }: { state: PublicState; me: Seat; tile: number }) {
  const panel = usePanel<HTMLElement>();
  const info = TILES[tile]!;
  const { owner, level, mortgaged, feePaid } = state.tiles[tile]!;
  const { maxLevel } = rulesOf(state.mode);
  const now = rentFor(state, tile);
  /** How many transports or utilities the owner has, counted from 0. */
  const count = owner === null ? -1 : TILES.filter(({ type, index }) => type === info.type && state.tiles[index]?.owner === owner).length - 1;
  const kinds = me < 0 ? [] : legalActions(state, me).flatMap((option) => ('tile' in option && option.tile === tile ? [option.type] : []));
  const busy = playing.value || unanswered.value !== null || !running.value;
  const why = owner === me && state.step.type !== 'over' ? obstacles(state, me, tile, kinds) : [];
  return (
    <section class="plate deed" ref={panel} aria-label={info.name} data-testid="deed" style={{ '--rim': tileColor(tile) }}>
      <Band tile={tile} />
      <div class="head">
        <h2>{info.name}</h2>
        {info.type === 'city' && <p>{REGIONS[info.region]!.name}</p>}
      </div>
      {/* On a low screen it scrolls, and the keyboard has to reach it for that. */}
      <div class="say" tabIndex={0} role="region" aria-label={t('deedText')}>
        {'price' in info ? (
          <div class="facts">
            <dl>
              <dt>{t('owner')}</dt>
              <dd>{owner === null ? t('noOwner') : nameOf(state, owner)}</dd>
              <dt>{t('price')}</dt>
              <dd>{money(info.price)}</dd>
              {info.type === 'city' && (
                <>
                  <dt>{t('buildCost')}</dt>
                  <dd>{money(info.build)}</dd>
                </>
              )}
            </dl>
            <dl aria-label={t('rent')}>
              {(info.type === 'city' ? Array.from({ length: maxLevel + 1 }, (_, i) => rentAt(info, i)) : info.type === 'transport' ? RULES.transportRent : RULES.utilityRent).map((rent, i, { length }) => {
                const here = owner !== null && !mortgaged && i === (info.type === 'city' ? level : count);
                return (
                  <Fragment key={i}>
                    <dt class={here ? 'here' : ''}>{info.type === 'city' ? levelName(state.mode, i) : info.type === 'transport' ? t('transports', { n: i + 1 }) : t('outOf', { n: i + 1, of: length })}</dt>
                    <dd class={here ? 'here' : ''}>{info.type === 'utility' ? t('timesDice', { times: rent }) : money(here ? now : rent)}</dd>
                  </Fragment>
                );
              })}
            </dl>
          </div>
        ) : (
          <p>{placeText(state, tile)}</p>
        )}
        {info.type === 'city' && owner !== null && !mortgaged && now !== rentAt(info, level) && <p>{t(inMode(state.mode, 'fullRegion'))}</p>}
        {mortgaged && <p>{t('isMortgaged')}</p>}
        {feePaid && owner === me && <p>{t('feePaid')}</p>}
        {why.map((text) => (
          <p key={text}>{text}</p>
        ))}
        {info.type === 'city' && stock(state) && <p>{stock(state)}</p>}
      </div>
      <div class="tray">
        {kinds.map((kind) => (
          <Second key={kind} busy={busy} onPress={() => startProperty(kind, tile)}>
            {t(kind)}
          </Second>
        ))}
        {/* On the board the next tile lies on the left. */}
        <div class="along">
          <button type="button" class="second" aria-label={t('doNext')} onClick={() => browse(1)}>
            <Icon path="M15 6l-6 6 6 6" />
          </button>
          <button type="button" class="second" onClick={closeDeed}>
            {t('close')}
          </button>
          <button type="button" class="second" aria-label={t('doPrevious')} onClick={() => browse(-1)}>
            <Icon path="M9 6l6 6-6 6" />
          </button>
        </div>
      </div>
    </section>
  );
}

/** How many sentences stay there for whoever goes back to one. */
const READ_ALOUD = 8;

/** Reads aloud what happens, one sentence after the other. */
function Spoken({ state }: { state: PublicState }) {
  const reader = readerOf(state);
  return (
    <div class="spoken" role="log" aria-live="polite" data-testid="log">
      {log.value.filter(({ event }) => event.type !== 'said').slice(-READ_ALOUD).map(({ id, event }) => {
        const text = sentence(event, reader);
        return text && <p key={id}>{text}</p>;
      })}
    </div>
  );
}

export function Hud({ state }: { state: PublicState }) {
  const me = myself(state);
  const tile = selected.value;
  return (
    <main class={`hud ${tile === null ? '' : 'reading'}`}>
      <h1 class="spoken">Juragan</h1>
      <Top state={state} me={me} />
      <Players state={state} me={me} />
      <div class="messages">
        <Trouble />
        <Notice />
      </div>
      <Panel state={state} me={me} />
      {tile !== null && <Deed state={state} me={me} tile={tile} />}
      <Tip state={state} />
      <Spoken state={state} />
    </main>
  );
}
