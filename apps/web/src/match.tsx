// A whole match in plain controls. What is offered comes from legalActions, so nothing here knows the rules.
// Phase 06 gives this its real look.
import { buildingSale, CARDS, legalActions, mortgageValue, redeemCost, REGIONS, rentFor, RULES, TILES } from '@juragan/engine';
import type { Goods, Option, PublicState, Seat, Trade } from '@juragan/engine';
import { Fragment } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { PLAYER_COLORS } from './colors';
import { language, money, t, type TextKey } from './i18n';
import { act, deadline, focused, lastCard, lastRoll, mySeat, playing, room, selected, send, unanswered } from './room';

type TileOption = Extract<Option, { tile: number }>;
type TradeOption = Extract<Option, { type: 'offerTrade' }>;

const nameOf = (state: PublicState, seat: Seat): string => room.value!.seats.find(({ id }) => id === state.players[seat]!.id)!.name;
const tileName = (tile: number): string => TILES[tile]!.name;

function Countdown() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  if (deadline.value === null) return null;
  return <span class="clock">{t('seconds', { n: Math.max(0, Math.ceil((deadline.value - now) / 1000)) })}</span>;
}

function Players({ state }: { state: PublicState }) {
  return (
    <ul class="players">
      {state.players.map(({ id, cash, out, jam }, seat) => {
        const info = room.value!.seats.find((one) => one.id === id)!;
        const notes = [info.bot && t('bot'), !info.bot && !info.connected && t('away'), jam > 0 && t('stuck'), out !== null && t('bankrupt')].filter(Boolean);
        return (
          <li key={id} aria-current={seat === state.turn ? 'true' : undefined}>
            <span class="color" style={{ background: PLAYER_COLORS[seat] }} />
            <span>
              {info.name} {notes.length > 0 && `(${notes.join(', ')})`}
            </span>
            <span>{money(cash)}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** What a move on this tile costs or brings in. */
function amountOf(type: TileOption['type'], tile: number): string {
  const info = TILES[tile]!;
  if (type === 'build' && info.type === 'city') return `, ${money(info.build)}`;
  if (type === 'sell' && info.type === 'city') return `, +${money(buildingSale(info.build))}`;
  if (type === 'mortgage' && 'price' in info) return `, +${money(mortgageValue(info.price))}`;
  if (type === 'redeem' && 'price' in info) return `, ${money(redeemCost(info.price))}`;
  return '';
}

/** One kind of move, with a choice of tiles. Starts at the tile that was picked on the board. */
function TileMove({ type, tiles }: { type: TileOption['type']; tiles: number[] }) {
  const [choice, choose] = useState<number | null>(null);
  const picked = selected.value;
  useEffect(() => choose(null), [picked]);
  const tile = [choice, picked].find((one) => one !== null && tiles.includes(one)) ?? tiles[0]!;
  return (
    <div class="row">
      <select aria-label={t(type)} data-tiles={type} value={tile} onChange={(event) => choose(Number(event.currentTarget.value))}>
        {tiles.map((index) => (
          <option key={index} value={index}>
            {tileName(index)}
            {amountOf(type, index)}
          </option>
        ))}
      </select>
      <button type="button" data-move={type} onClick={() => act({ type, tile })}>
        {t(type)}
      </button>
    </div>
  );
}

/** Others bid in the meantime, so what was typed stays. The browser itself says so when it has become too low. */
function Bid({ min, max, busy }: { min: number; max: number; busy: boolean }) {
  const [typed, type] = useState<string | null>(null);
  if (min > max) return null;
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    act({ type: 'bid', amount: Number(new FormData(event.currentTarget as HTMLFormElement).get('amount')) });
  };
  return (
    <form onSubmit={submit}>
      <label for="bid">{t('bidLabel')}</label>
      <div class="row">
        <input id="bid" name="amount" type="number" min={min} max={max} value={typed ?? String(min)} onInput={(event) => type(event.currentTarget.value)} required />
        <button type="submit" class="primary" data-move="bid" disabled={busy}>
          {t('bid')}
        </button>
      </div>
    </form>
  );
}

function GoodsFields({ side, have }: { side: 'give' | 'get'; have: Goods }) {
  return (
    <fieldset>
      <legend>{t(side)}</legend>
      <label for={`${side}-cash`}>{t('cash')}</label>
      <input id={`${side}-cash`} name={`${side}-cash`} type="number" min={0} max={have.cash} defaultValue="0" required />
      {have.tiles.map((tile) => (
        <label key={tile} class="check">
          <input type="checkbox" name={`${side}-tiles`} value={tile} />
          {tileName(tile)}
        </label>
      ))}
      {have.passes > 0 && (
        <>
          <label for={`${side}-passes`}>{t('passes')}</label>
          <input id={`${side}-passes`} name={`${side}-passes`} type="number" min={0} max={have.passes} defaultValue="0" required />
        </>
      )}
    </fieldset>
  );
}

function OfferTrade({ state, option }: { state: PublicState; option: TradeOption }) {
  const [to, choose] = useState(option.partners[0]!.seat);
  const partner = option.partners.find(({ seat }) => seat === to) ?? option.partners[0]!;
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget as HTMLFormElement);
    const goods = (side: string): Goods => ({
      cash: Number(data.get(`${side}-cash`)),
      tiles: data.getAll(`${side}-tiles`).map(Number),
      passes: Number(data.get(`${side}-passes`)),
    });
    act({ type: 'offerTrade', to: partner.seat, give: goods('give'), get: goods('get') });
  };
  return (
    <details>
      <summary>{t('offerTrade')}</summary>
      <form onSubmit={submit}>
        <label for="partner">{t('tradeWith')}</label>
        <select id="partner" value={partner.seat} onChange={(event) => choose(Number(event.currentTarget.value))}>
          {option.partners.map(({ seat }) => (
            <option key={seat} value={seat}>
              {nameOf(state, seat)}
            </option>
          ))}
        </select>
        <GoodsFields side="give" have={option.have} />
        <GoodsFields key={partner.seat} side="get" have={partner} />
        <button type="submit" data-move="offerTrade">
          {t('offerTrade')}
        </button>
      </form>
    </details>
  );
}

const goodsText = ({ cash, tiles, passes }: Goods): string =>
  [cash > 0 && money(cash), ...tiles.map(tileName), passes > 0 && t('passCount', { n: passes })].filter(Boolean).join(', ') || t('nothing');

function TradeText({ state, trade }: { state: PublicState; trade: Trade }) {
  return (
    <>
      <p>{t('gives', { name: nameOf(state, trade.from), goods: goodsText(trade.give) })}</p>
      <p>{t('gives', { name: nameOf(state, trade.to), goods: goodsText(trade.get) })}</p>
    </>
  );
}

/** What everyone is waiting for, when that is not simply someone's turn. */
function Situation({ state }: { state: PublicState }) {
  const { step } = state;
  if (step.type === 'trade') return <TradeText state={state} trade={step.trade} />;
  if (step.type === 'debt') {
    const { seat, amount } = state.debts[0]!;
    return <p>{t('debt', { name: nameOf(state, seat), cost: money(amount) })}</p>;
  }
  if (step.type === 'auction') {
    return (
      <p>
        {t('auction', { tile: tileName(step.tile) })}. {step.bidder === null ? t('noBid') : t('highBid', { cost: money(step.bid), name: nameOf(state, step.bidder) })}.
      </p>
    );
  }
  return null;
}

/** The first of these that is possible is the one to press next. */
const MAIN: Option['type'][] = ['roll', 'buy', 'endTurn', 'bookFlight', 'acceptTrade', 'settleDebt'];

function Controls({ state, me, busy }: { state: PublicState; me: Seat; busy: boolean }) {
  const options = legalActions(state, me);
  const main = options.find(({ type }) => MAIN.includes(type));
  const values = (type: Option['type']) => {
    const tile = state.step.type === 'buy' ? TILES[state.step.tile]! : null;
    const cost = type === 'payJam' ? RULES.jamFee : type === 'bookFlight' ? RULES.flightCost : tile && 'price' in tile ? tile.price : 0;
    return { tile: tile?.name ?? '', cost: money(cost) };
  };
  const byTile = new Map<TileOption['type'], number[]>();
  for (const option of options) if ('tile' in option) byTile.set(option.type, [...(byTile.get(option.type) ?? []), option.tile]);
  return (
    <>
      {options.map((option) => {
        if (option.type === 'bid') return <Bid key="bid" min={option.min} max={option.max} busy={busy} />;
        if ('tile' in option || option.type === 'offerTrade') return null;
        const { type } = option;
        return (
          <button key={type} type="button" data-move={type} class={option === main ? 'primary' : ''} disabled={busy} onClick={() => act({ type })}>
            {t(type, values(type))}
          </button>
        );
      })}
      {[...byTile].map(([type, tiles]) => (
        <TileMove key={type} type={type} tiles={tiles} />
      ))}
      {options.map((option) => option.type === 'offerTrade' && option.partners.length > 0 && <OfferTrade key="trade" state={state} option={option} />)}
    </>
  );
}

const PLACES: Record<string, TextKey> = { payday: 'salaryTile', jam: 'jamTile', market: 'pot', airport: 'airportTile' };

function Deed({ state, tile }: { state: PublicState; tile: number }) {
  const info = TILES[tile]!;
  const { owner, level, mortgaged } = state.tiles[tile]!;
  return (
    <section aria-label={info.name} data-testid="deed">
      <h2>{info.name}</h2>
      {info.type === 'city' && <p>{REGIONS[info.region]!.name}</p>}
      {info.type === 'tax' && <p>{t('tax', { cost: money(info.amount) })}</p>}
      {info.type === 'card' && <p>{t('cardTile')}</p>}
      {info.type === 'corner' && <p>{t(PLACES[info.kind]!, { cost: money(info.kind === 'market' ? state.pot : RULES.salary) })}</p>}
      {'price' in info && (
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
          {(info.type === 'city' ? info.rent : RULES.transportRent).map((rent, i) => (
            <Fragment key={i}>
              <dt>
                {t('rent')}: {info.type === 'city' ? t(`level${i}` as TextKey) : t('transportRent', { n: i + 1 })}
              </dt>
              <dd>{money(rent)}</dd>
            </Fragment>
          ))}
          {owner !== null && !mortgaged && (
            <>
              <dt>
                {t('rentNow')} {info.type === 'city' && `(${t(`level${level}` as TextKey)})`}
              </dt>
              <dd>{money(rentFor(state, tile))}</dd>
            </>
          )}
        </dl>
      )}
      {mortgaged && <p>{t('isMortgaged')}</p>}
      {selected.value !== null && (
        <button type="button" onClick={() => (selected.value = null)}>
          {t('close')}
        </button>
      )}
    </section>
  );
}

function Results({ state }: { state: PublicState }) {
  if (state.step.type !== 'over') return null;
  const { ranking } = state.step;
  return (
    <section data-testid="results">
      <h2>{t('results', { name: nameOf(state, ranking[0]!.seat) })}</h2>
      <ol>
        {ranking.map(({ seat, netWorth }) => (
          <li key={seat}>
            {nameOf(state, seat)}: {t('worth', { cost: money(netWorth) })}
          </li>
        ))}
      </ol>
      {room.value!.phase === 'results' && room.value!.host === mySeat.value && (
        <button type="button" class="primary" onClick={() => send({ t: 'rematch' })}>
          {t('rematch')}
        </button>
      )}
    </section>
  );
}

export function Match({ state }: { state: PublicState }) {
  const me = state.players.findIndex(({ id }) => id === mySeat.value);
  const over = state.step.type === 'over';
  const roll = lastRoll.value;
  const card = lastCard.value;
  // Only what everyone can already see on the board may be answered.
  const busy = playing.value || unanswered.value !== null;
  // In an auction the controls stay, or a bid from someone else would take the field away from whoever is typing.
  const mayAct = me >= 0 && (!busy || state.step.type === 'auction') && room.value!.phase === 'playing';
  return (
    <>
      {!over && (
        <p>
          <strong>{state.turn === me ? t('yourTurn') : t('turn', { name: nameOf(state, state.turn) })}</strong>. {t('round', { round: state.round, cap: state.cap })}
        </p>
      )}
      <div class="row">
        <p class="dice" data-testid="dice" aria-live="polite">
          {roll && `${roll[0]} + ${roll[1]}`}
        </p>
        {!over && <Countdown />}
      </div>
      {card && <p data-testid="card">{CARDS[card]!.text[language.value]}</p>}
      <Results state={state} />
      {!over && (
        <section class="controls" data-testid="controls">
          <Situation state={state} />
          {room.value!.phase === 'paused' && <p>{t('paused')}</p>}
          {mayAct && <Controls state={state} me={me} busy={busy} />}
        </section>
      )}
      {focused.value !== null && <Deed state={state} tile={focused.value} />}
      <Players state={state} />
    </>
  );
}
