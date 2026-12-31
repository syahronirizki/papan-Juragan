// Decisions that need more than one button. Each shows what it leads to before it is confirmed, and closes by itself when
// the match has moved on.
import { afterSale, HOTEL, legalActions, REGIONS, rentFor, rulesOf, TILES, transferFee } from '@juragan/engine';
import type { Goods, Option, PublicState, Seat, Trade } from '@juragan/engine';
import { signal } from '@preact/signals';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { PLAYER_COLORS, tileColor } from './colors';
import { closeDeed, costOf, doText, tradeResult } from './hud';
import { levelName, money, t } from './i18n';
import { Amount, BackButton, Main, nameOf, Picture, seatInfo, Sheet, stock, tileName } from './parts';
import { after, botsWant, cannotPayFee, mayOffer } from './preview';
import { act, playing, room, selected, unanswered } from './room';
import { close, open } from './screen';
import { progress } from './standing';

type TileOption = Extract<Option, { tile: number }>;
export type PropertyKind = TileOption['type'];

const KINDS: PropertyKind[] = ['fly', 'freeBuild', 'build', 'sell', 'mortgage', 'redeem'];
/** These are over after one; of the others people often need several. */
const ONCE = new Set<PropertyKind>(['fly', 'freeBuild']);

const regionOf = (tile: number | null): string | null => {
  const info = tile === null ? null : TILES[tile]!;
  return info?.type === 'city' ? info.region : null;
};

/** What the dialog starts with. */
const start = signal<{ kind: PropertyKind; tile: number | null }>({ kind: 'build', tile: null });

export function startProperty(kind: PropertyKind, tile = selected.peek()): void {
  start.value = { kind, tile };
  open('property');
}

/** Closes when the decision it belongs to is over: the time ran out, or it was answered. */
function useMoment(state: PublicState, possible: boolean): void {
  const moment = `${state.turn} ${state.step.type}`;
  const first = useRef(moment);
  const over = moment !== first.current || !possible;
  useLayoutEffect(() => void (over && close()), [over]);
}

const isBusy = (): boolean => playing.value || unanswered.value !== null || room.value!.phase !== 'playing';

/** How far a city is built, and what comes on top or goes away. */
function Steps({ level, next, of }: { level: number; next: number; of: number }) {
  return (
    <span class="steps">
      {Array.from({ length: of }, (_, i) => (
        <i key={i} data-hotel={i + 1 === HOTEL || undefined} class={i < Math.min(level, next) ? 'has' : i < level ? 'less' : i < next ? 'more' : ''} />
      ))}
    </span>
  );
}

/** Where a flight leads, in words. */
function flight(state: PublicState, me: Seat, tile: number): string[] {
  const info = TILES[tile]!;
  const { owner, mortgaged } = state.tiles[tile]!;
  const lines: string[] = [];
  if ('price' in info && owner === null) lines.push(t('flyBuy', { cost: money(info.price) }));
  else if (owner === me) lines.push(t('flyOwn'));
  else if (owner !== null) lines.push(mortgaged ? t('isMortgaged') : t('flyRent', { name: nameOf(state, owner), cost: money(rentFor(state, tile)) }));
  if (info.type === 'tax') lines.push(t('tax', { cost: money(info.amount) }));
  if (info.type === 'card') lines.push(t('cardTile'));
  if (info.type === 'corner' && info.kind === 'market') lines.push(t('pot', { cost: money(state.pot) }));
  if (info.type === 'corner' && info.kind === 'jam') lines.push(t('jamTile'));
  if (tile <= state.players[me]!.position) lines.push(t('flySalary', { cost: money(rulesOf(state.mode).salary) }));
  return lines;
}

export function PropertySheet({ state, me }: { state: PublicState; me: Seat }) {
  const options = legalActions(state, me).filter((option): option is TileOption => 'tile' in option);
  const kinds = KINDS.filter((kind) => options.some(({ type }) => type === kind));
  const [wanted, want] = useState(start.peek().kind);
  const [picked, pick] = useState(start.peek().tile);
  const [last, did] = useState<number | null>(null);
  // When nothing is left of what somebody was doing, something else in the same place would meet a finger that is still
  // tapping: right after the last sale a button that builds. Only a debt needs both sales and mortgages.
  const goesOn = kinds.includes(wanted) || last === null || state.step.type === 'debt';
  useMoment(state, kinds.length > 0 && goesOn);
  const kind = kinds.includes(wanted) ? wanted : kinds[0];
  if (!kind) return null;
  const tiles = options.flatMap(({ type, tile }) => (type === kind ? [tile] : []));
  // Levels in a region may differ by one only, so after a building it is mostly the turn of its neighbour.
  const tile = picked !== null && tiles.includes(picked) ? picked : (tiles.find((one) => last !== null && regionOf(one) === regionOf(last)) ?? tiles[0]!);
  const next = kind === 'fly' ? null : after(state, me, { type: kind, tile });
  const [was, will] = [state.tiles[tile]!, next?.tiles[tile]];
  const [before, then] = [rentFor(state, tile), next ? rentFor(next, tile) : 0];
  // Without four houses for a hotel, its neighbours go down with it.
  const falls = kind === 'sell' ? afterSale(state, tile) : [];
  const left = kind === 'build' || kind === 'sell' || kind === 'freeBuild' ? stock(state) : null;
  const confirm = (event: SubmitEvent) => {
    event.preventDefault();
    if (isBusy()) return;
    act({ type: kind, tile });
    want(kind);
    pick(null);
    did(tile);
    if (ONCE.has(kind)) close();
    if ((ONCE.has(kind) || kind === 'build') && selected.value !== null) closeDeed();
  };
  return (
    <Sheet title={t(kind)} name="property" timed>
      <form onSubmit={confirm}>
        {kinds.length > 1 && (
          <fieldset class="tabs">
            <legend class="spoken">{t('what')}</legend>
            {kinds.map((one) => (
              <label key={one}>
                <input type="radio" name="kind" value={one} checked={one === kind} onChange={() => want(one)} />
                {t(one)}
              </label>
            ))}
          </fieldset>
        )}
        <div class="choices" role="radiogroup" aria-label={t(kind)}>
          {tiles.map((one) => {
            const { level } = state.tiles[one]!;
            const cost = costOf(state, kind, one);
            return (
              <label key={one} class="choice" style={{ '--region': tileColor(one) }}>
                <input type="radio" name="tile" value={one} checked={one === tile} onChange={() => pick(one)} />
                <span>
                  <b>{tileName(one)}</b>
                  {TILES[one]!.type === 'city' && kind !== 'fly' && <Steps of={rulesOf(state.mode).maxLevel} level={level} next={next?.tiles[one]!.level ?? level} />}
                </span>
                {cost > 0 && <small>{money(cost)}</small>}
              </label>
            );
          })}
        </div>
        <div class="result" aria-live="polite">
          {kind === 'fly' ? (
            <p>{flight(state, me, tile).join(' ')}</p>
          ) : (
            <>
              <p>
                {falls.length > 1
                  ? `${t('regionDown', { region: REGIONS[regionOf(tile)!]!.name, cities: falls.map(({ tile, level }) => `${tileName(tile)} (${levelName(state.mode, level).toLowerCase()})`).join(', ') })} `
                  : will && will.level !== was.level && `${t('levelChange', { from: levelName(state.mode, was.level), to: levelName(state.mode, will.level) })} `}
                {next && t('cashLeft', { cost: money(next.players[me]!.cash) })}
              </p>
              <p class="change">
                {t('rentFromTo', { tile: tileName(tile) })} <b>{money(before)}</b> {t('becomes')} <b class={then < before ? 'loss' : 'gain'}>{money(then)}</b>
              </p>
              {kind === 'redeem' && was.feePaid && <p>{t('feePaid')}</p>}
              {left && <p>{left}</p>}
            </>
          )}
        </div>
        <div class="buttons">
          <BackButton />
          <Main move={kind} busy={isBusy()} timed>
            {doText(state, kind, tile)}
          </Main>
        </div>
      </form>
    </Sheet>
  );
}

// ---------------------------------------------------------------- Trade

const NONE: Goods = { cash: 0, tiles: [], passes: 0 };

/** What a tile is good for in the hands of the player it would go to. */
function Good({ state, tile, to, me }: { state: PublicState; tile: number; to: Seat; me: Seat }) {
  const info = TILES[tile]!;
  const found = progress(state, tile, to);
  const [mine, name] = [to === me, nameOf(state, to)];
  const region = found && REGIONS[found.region]!.name;
  return (
    <small>
      {'price' in info && money(info.price)}
      {state.tiles[tile]!.mortgaged && ` ${t('inPawn')}`}
      {found && region && (found.completes ? (
        <b>{t(mine ? 'lastOne' : 'lastOneFor', { region, name })}</b>
      ) : (
        <>
          <span class="dots" aria-hidden="true">
            {Array.from({ length: found.of }, (_, i) => (
              <i key={i} data-has={i < found.has || undefined} />
            ))}
          </span>
          <span class="spoken">{t(mine ? 'youHave' : 'theyHave', { region, name, n: found.has, of: found.of })}</span>
        </>
      ))}
    </small>
  );
}

function Side({ side, state, have, goods, seat, to, me, onChange }: { side: 'give' | 'get'; state: PublicState; have: Goods; goods: Goods; seat: Seat; to: Seat; me: Seat; onChange(goods: Goods): void }) {
  const [typed, type] = useState('0');
  const completes = (tile: number) => Number(progress(state, tile, to)?.completes ?? false);
  const tiles = [...have.tiles].sort((a, b) => completes(b) - completes(a)); // the rest stays in the order of the board
  const cash = (value: string) => {
    type(value);
    onChange({ ...goods, cash: Number(value) });
  };
  return (
    <fieldset class="side" style={{ '--color': PLAYER_COLORS[seat] }}>
      <legend>{t(side)}</legend>
      {have.tiles.length === 0 && <p>{t('noTiles')}</p>}
      {tiles.map((tile) => (
        <label key={tile} class="pick" data-completes={completes(tile) || undefined} style={{ '--region': tileColor(tile) }}>
          <input
            type="checkbox"
            name={`${side}-tiles`}
            value={tile}
            checked={goods.tiles.includes(tile)}
            onChange={({ currentTarget: { checked } }) => onChange({ ...goods, tiles: checked ? [...goods.tiles, tile] : goods.tiles.filter((one) => one !== tile) })}
          />
          <span>
            {tileName(tile)}
            <Good state={state} tile={tile} to={to} me={me} />
          </span>
        </label>
      ))}
      {have.passes > 0 && (
        <Amount id={`${side}-passes`} label={t('passes')} value={String(goods.passes)} min={0} max={have.passes} step={1} onChange={(value) => onChange({ ...goods, passes: Number(value) })} />
      )}
      <Amount id={`${side}-cash`} label={t('cash')} value={typed} min={0} max={have.cash} step={10} onChange={cash} />
    </fieldset>
  );
}

export function TradeSheet({ state, me }: { state: PublicState; me: Seat }) {
  const option = legalActions(state, me).find(({ type }) => type === 'offerTrade') as Extract<Option, { type: 'offerTrade' }> | undefined;
  const [to, choose] = useState<Seat | null>(null);
  const [give, setGive] = useState(NONE);
  const [get, setGet] = useState(NONE);
  useMoment(state, option !== undefined && option.partners.length > 0);
  const partner = option?.partners.find(({ seat }) => seat === to) ?? option?.partners[0];
  if (!option || !partner) return null;
  const trade: Trade = { from: me, to: partner.seat, give, get };
  const possible = mayOffer(state, trade);
  const name = nameOf(state, partner.seat);
  const poor = cannotPayFee(state, trade);
  const fee = (tiles: number[]) => money(transferFee(state, tiles));
  const problem = poor === null ? t('tradeEmpty') : poor === me ? t('feeTooMuchMine', { cost: fee(get.tiles) }) : t('feeTooMuchTheirs', { name, cost: fee(give.tiles) });
  const last = seatInfo(state, partner.seat).bot ? get.tiles.find((tile) => progress(state, tile, me)?.completes) : undefined;
  const info = last === undefined ? null : TILES[last]!;
  const confirm = (event: SubmitEvent) => {
    event.preventDefault();
    if (isBusy() || !possible) return;
    act({ type: 'offerTrade', to: partner.seat, give, get });
    close();
  };
  return (
    <Sheet title={t('trade')} name="trade" timed>
      <form onSubmit={confirm}>
        <fieldset class="tabs partners">
          <legend>{t('tradeWith')}</legend>
          {option.partners.map(({ seat }) => (
            <label key={seat} style={{ '--color': PLAYER_COLORS[seat] }}>
              <input
                type="radio"
                name="partner"
                value={seat}
                checked={seat === partner.seat}
                onChange={() => {
                  choose(seat);
                  setGet(NONE);
                }}
              />
              <Picture piece={seatInfo(state, seat).piece} />
              {nameOf(state, seat)}
            </label>
          ))}
        </fieldset>
        <div class="sides">
          <Side side="give" state={state} have={option.have} goods={give} seat={me} to={partner.seat} me={me} onChange={setGive} />
          <Side key={partner.seat} side="get" state={state} have={partner} goods={get} seat={partner.seat} to={me} me={me} onChange={setGet} />
        </div>
        <div class="result" aria-live="polite" data-testid="trade-result">
          <p>{possible ? tradeResult(state, trade, me).join(' ') : problem}</p>
          {info && 'price' in info && <p>{t('botsWant', { tile: info.name, cost: money(botsWant(state.mode, info.price)) })}</p>}
        </div>
        <div class="buttons">
          <BackButton />
          <Main move="offerTrade" busy={isBusy() || !possible} timed>
            {t('offerTrade', { name })}
          </Main>
        </div>
      </form>
    </Sheet>
  );
}

