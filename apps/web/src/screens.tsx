// Everything before and after a match, and the pages that can be opened from anywhere.
import { earned, mayGiveUp, netWorth, REGIONS, RULES, rulesOf, MODES, solventSeats, TILES, worthOf, type ModeId, type PublicState, type Seat, type TaxTile } from '@juragan/engine';
import { MAX_SEATS, PIECES } from '@juragan/protocol';
import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { PLAYER_COLORS, tileColor } from './colors';
import { inMode, levelName, money, t, type TextKey } from './i18n';
import { byTurn, payment, sentence, taxNumbers } from './news';
import { usePanel } from './panels';
import { BackButton, BackToMatch, keyName, Main, myself, nameOf, Notice, Picture, readerOf, rentText, seatInfo, Sheet, tileName } from './parts';
import { act, again, alone, choosePiece, createRoom, eager, enterPlaza, giveUp, joinRoom, leave, log, mySeat, nickname, payments, playing, practise, problem, purses, rejoin, rematch, room, roomCode, seatedIn, selected, send, shown, status, unanswered } from './room';
import { close, go, open } from './screen';
import { ACTIONS, bind, change, DEFAULT_KEYS, settings, type Action, type Settings } from './settings';
import { hear } from './speaker';
import { holdings, placeOf } from './standing';
import { lookAt, sight, Trouble } from './table';

/** A plate beside the board. The keyboard and a screen reader start at its title, except on the very first one. */
let first = true;
function Plate({ title, name, children }: { title: ComponentChildren; name: string; children: ComponentChildren }) {
  const panel = usePanel<HTMLElement>();
  const heading = useRef<HTMLHeadingElement>(null);
  // Before anything is drawn, or it takes the focus from whoever is quick to type.
  useLayoutEffect(() => {
    if (!first) heading.current!.focus();
    first = false;
  }, []);
  return (
    <main class="plate screen" ref={panel} data-testid={name}>
      <h1 ref={heading} tabIndex={-1}>
        {title}
      </h1>
      <Trouble />
      {children}
    </main>
  );
}

const Pages = () => (
  <nav class="pages">
    {(['settings', 'controls', 'help'] as const).map((page) => (
      <button key={page} type="button" onClick={() => open(page)}>
        {t(page)}
      </button>
    ))}
  </nav>
);

function NameField() {
  return (
    <div class="field">
      <label for="name">{t('nameLabel')}</label>
      <input id="name" value={nickname.value} maxLength={16} autocomplete="nickname" spellcheck={false} onInput={(event) => (nickname.value = event.currentTarget.value)} />
    </div>
  );
}

export function Menu() {
  const busy = status.value === 'connecting';
  const seat = seatedIn();
  const create = (event: SubmitEvent) => {
    event.preventDefault();
    if (!busy) void createRoom();
  };
  return (
    <Plate title="Juragan" name="menu">
      <p>{t('tagline')}</p>
      {seat && (
        <Main busy={busy} onPress={() => rejoin(seat)}>
          {t('rejoin', { code: seat })}
        </Main>
      )}
      <form onSubmit={create}>
        <NameField />
        {seat ? <button class="second" aria-disabled={busy || undefined}>{t('createRoom')}</button> : <Main busy={busy}>{t('createRoom')}</Main>}
      </form>
      <button
        type="button"
        class="second"
        onClick={() => {
          problem.value = null;
          go('join');
        }}
      >
        {t('joinRoom')}
      </button>
      <button type="button" class="second" aria-disabled={busy || undefined} onClick={() => !busy && practise()}>
        {t('practice')}
      </button>
      <Notice />
      <Pages />
    </Plate>
  );
}

export function Join() {
  const busy = status.value === 'connecting';
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (!busy) joinRoom(String(new FormData(event.currentTarget as HTMLFormElement).get('code') ?? ''));
  };
  return (
    <Plate title={t('joinRoom')} name="join">
      <form onSubmit={submit}>
        <div class="field">
          <label for="code">{t('codeLabel')}</label>
          <input id="code" name="code" class="code" defaultValue={roomCode.value} maxLength={5} autocomplete="off" autocapitalize="characters" spellcheck={false} />
        </div>
        <NameField />
        <Main busy={busy}>{t('join')}</Main>
      </form>
      <Notice />
      <button type="button" class="second" onClick={giveUp}>
        {t('back')}
      </button>
    </Plate>
  );
}

// ---------------------------------------------------------------- Lobby

function Invitation() {
  const [copied, setCopied] = useState(false);
  const url = `${location.origin}/r/${roomCode.value}`;
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = () => navigator.clipboard.writeText(url).then(() => setCopied(true), () => undefined);
  return (
    <section class="invitation">
      <p>
        {t('codeLabel')} <strong data-testid="room-code">{roomCode.value}</strong>
      </p>
      {/* Two buttons need a row of their own, and then they say it themselves. */}
      {!(navigator.clipboard && 'share' in navigator) && <p>{t('inviteHelp')}</p>}
      {!navigator.clipboard && <p class="link">{url}</p>}
      <div class="tray">
        {navigator.clipboard && (
          <button type="button" class="second" onClick={() => void copy()}>
            <span aria-live="polite">{t(copied ? 'copied' : 'copyLink')}</span>
          </button>
        )}
        {'share' in navigator && (
          <button type="button" class="second" onClick={() => void navigator.share({ title: 'Juragan', url }).catch(() => undefined)}>
            {t('share')}
          </button>
        )}
      </div>
    </section>
  );
}

export function Lobby() {
  const { host, seats, mode } = room.value!;
  const me = seats.find(({ id }) => id === mySeat.value);
  const isHost = host === mySeat.value;
  const waiting = seats.find(({ id, ready }) => !ready && id !== host);
  const hostName = seats.find(({ id }) => id === host)?.name ?? '';
  const reason = !isHost ? t('waitHost', { name: hostName }) : seats.length < 2 ? t('needTwo') : waiting ? t('waitReady', { name: waiting.name }) : null;
  return (
    <Plate title={t('room')} name="lobby">
      <Invitation />
      <section>
        <div class="title">
          <h2>{t('seats')}</h2>
          {sight.value !== 'none' && (
            <button type="button" class="second" aria-disabled={sight.value === 'soon' || undefined} onClick={() => sight.value === 'here' && enterPlaza()}>
              {t('toPlaza')}
            </button>
          )}
        </div>
        <ul class="seats">
          {seats.map(({ id, name, piece, bot, sharp, ready, connected }) => (
            <li key={id}>
              <Picture piece={piece} />
              <span>
                <b>{name}</b> <small class={ready || id === host ? 'gain' : ''}>{id === host ? t('host') : bot ? t(sharp ? 'sharp' : 'bot') : !connected ? t('away') : t(ready ? 'isReady' : 'notReady')}</small>
                {purses.value[id] ? <small> {t('coins', { n: purses.value[id] })}</small> : null}
              </span>
              {isHost && id !== host && (
                <button type="button" class="tool" aria-label={t('removeSeat', { name })} title={t('removeSeat', { name })} onClick={() => send({ t: 'removeSeat', seat: id })}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              )}
            </li>
          ))}
        </ul>
        {isHost && seats.length < MAX_SEATS && (
          <div class="tray">
            <button type="button" class="second" onClick={() => send({ t: 'addBot' })}>
              {t('addBot')}
            </button>
            <button type="button" class="second" onClick={() => send({ t: 'addBot', sharp: true })}>
              {t('addSharp')}
            </button>
          </div>
        )}
      </section>
      <fieldset class="pieces">
        <legend>{t('yourToken')}</legend>
        {PIECES.map((piece) => (
          <label key={piece} title={t(piece)}>
            <input type="radio" name="piece" value={piece} aria-label={t(piece)} checked={piece === me?.piece} disabled={seats.some((seat) => seat !== me && seat.piece === piece)} onChange={() => choosePiece(piece)} />
            <Picture piece={piece} />
          </label>
        ))}
      </fieldset>
      <fieldset class="tabs modes">
        <legend>{t('length')}</legend>
        {(Object.keys(MODES) as ModeId[]).map((one) => (
          <label key={one}>
            <input type="radio" name="mode" value={one} checked={one === mode} disabled={!isHost && one !== mode} onChange={() => send({ t: 'configure', mode: one })} />
            <span>
              {t(one)} <small>{t(`${one}Help`)}</small>
            </span>
          </label>
        ))}
        {mode === 'klasik' && <p class="about">{t('klasikAbout', { cash: money(rulesOf(mode).startCash) })}</p>}
      </fieldset>
      <div class="foot">
        {reason && <p>{reason}</p>}
        <Notice />
        <div class="buttons">
          <button type="button" class="second" data-key="leave" onClick={leave}>
            {t('leave')}
          </button>
          {isHost ? (
            <Main busy={reason !== null} onPress={() => send({ t: 'start' })}>
              {t('start')}
            </Main>
          ) : (
            <Main onPress={() => send({ t: 'setReady', ready: !me?.ready })}>{t(me?.ready ? 'notReadyYet' : 'ready')}</Main>
          )}
        </div>
      </div>
    </Plate>
  );
}

// ---------------------------------------------------------------- Results

/** What the worth of somebody is made of. */
function worthText(state: PublicState, seat: Seat): string {
  const { cash, land, buildings, loan } = worthOf(state, seat);
  return [t('worthCash', { cost: money(cash) }), t('worthLand', { cost: money(land) }), t('worthBuildings', { cost: money(buildings) }), ...(loan > 0 ? [t('owes', { cost: money(loan) })] : [])].join(', ');
}

export function Results({ state }: { state: PublicState }) {
  if (state.step.type !== 'over') return null;
  const { ranking, reason } = state.step;
  const { highlights } = room.value!;
  const me = myself(state);
  const winner = ranking[0]!.seat;
  const name = (seat: Seat) => nameOf(state, seat);
  return (
    <Plate title={winner === me ? t('resultsYou') : t('results', { name: name(winner) })} name="results">
      <p>{reason === 'roundCap' ? t('endedCap', { n: state.cap ?? state.round }) : t('endedLast')}</p>
      <ol class="ranking">
        {ranking.map(({ seat, netWorth }, place) => {
          const { out, gaveUp } = state.players[seat]!;
          return (
            <li key={seat} class={`plate ${place === 0 ? 'turn' : ''}`} style={{ '--rim': PLAYER_COLORS[seat] }}>
              <b class="place">{place + 1}</b>
              <Picture piece={seatInfo(state, seat).piece} />
              <div>
                <p class="name">{name(seat)}</p>
                <small>{out !== null ? t(gaveUp ? 'gaveUp' : 'bankrupt') : worthText(state, seat)}</small>
              </div>
              <b class="cash" data-testid="worth">
                {money(netWorth)}
              </b>
            </li>
          );
        })}
      </ol>
      {highlights && (highlights.rent || highlights.earner || highlights.busiest) && (
        <section data-testid="highlights">
          <h2>{t('highlights')}</h2>
          <ul>
            {highlights.rent && (
              <li>{t('bestRent', { cost: money(highlights.rent.amount), from: name(highlights.rent.from), to: name(highlights.rent.to), tile: tileName(highlights.rent.tile) })}</li>
            )}
            {highlights.earner && <li>{t('bestEarner', { tile: tileName(highlights.earner.tile), cost: money(highlights.earner.amount) })}</li>}
            {highlights.busiest && <li>{t('busiest', { tile: tileName(highlights.busiest.tile), n: highlights.busiest.visits })}</li>}
          </ul>
        </section>
      )}
      <div class="foot">
        <p role="status">{eager.value.length > 0 && t('eager', { names: eager.value.join(', ') })}</p>
        <Notice />
        <div class="buttons">
          <button type="button" class="second" data-key="leave" onClick={leave}>
            {t('leave')}
          </button>
          <Main busy={again.value} onPress={rematch}>{t('rematch')}</Main>
        </div>
      </div>
    </Plate>
  );
}

// ---------------------------------------------------------------- What happened

const LISTS = ['happened', 'payments', 'ownMoney'] as const;

/** What the board has shown lately, or every payment of the match. It goes on while it is open. */
export function HistorySheet({ state }: { state: PublicState }) {
  const me = myself(state);
  const reader = readerOf(state);
  const { name } = reader;
  const [list, choose] = useState<(typeof LISTS)[number]>('happened');
  const turns =
    list === 'happened'
      ? byTurn(log.value)
      : byTurn(payments.value.map((event, id) => ({ id, event })).filter(({ event }) => list === 'payments' || event.type === 'turnStarted' || earned(event, me) !== 0)).filter(({ entries }) => entries.length > 0);
  return (
    <Sheet title={t('history')} name="history" timed>
      <fieldset class="tabs">
        <legend class="spoken">{t('what')}</legend>
        {LISTS.map((one) => (
          <label key={one}>
            <input type="radio" name="list" value={one} checked={one === list} onChange={() => choose(one)} />
            {t(one)}
          </label>
        ))}
      </fieldset>
      <div class="say grouped history" tabIndex={0} role="region" aria-label={t('history')}>
        {turns.length === 0 && <p>{t(list === 'happened' ? 'noHistory' : 'noPayments')}</p>}
        {turns.map(({ id, start, entries }, i) => {
          const seat = start?.seat ?? (i === 0 ? state.turn : null);
          return (
            <section key={id}>
              <h3>
                {seat !== null && <Picture piece={seatInfo(state, seat).piece} />}
                {seat === null ? t('earlier') : seat === me ? t('yourTurn') : t('turn', { name: name(seat) })}
                {start && <small>{t('inRound', { n: start.round })}</small>}
              </h3>
              <ul>
                {entries.map(({ id, event }) => {
                  const text = (list === 'happened' ? sentence : payment)(event, reader);
                  const cash = event.type === 'said' ? 0 : earned(event, me);
                  return (
                    text && (
                      <li key={id}>
                        {text}
                        {cash !== 0 && <b class={cash > 0 ? 'gain' : 'loss'}>{(cash > 0 ? '+' : '') + money(cash)}</b>}
                      </li>
                    )
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
      <BackToMatch />
    </Sheet>
  );
}

// ---------------------------------------------------------------- How a player stands

const looked = signal<Seat>(0);

export function showPlayer(seat: Seat): void {
  looked.value = seat;
  open('player');
}

/** What somebody is worth, and what they own. The results count in the same way. */
export function PlayerSheet({ state }: { state: PublicState }) {
  const seat = looked.value;
  const { out, gaveUp, passes } = state.players[seat]!;
  const title = t('worthOf', { name: nameOf(state, seat) });
  const owned = holdings(state, seat);
  const showTile = (tile: number) => {
    close();
    selected.value = tile;
    lookAt(tile);
  };
  return (
    <Sheet title={title} name="player" timed>
      <fieldset class="tabs people">
        <legend class="spoken">{t('seats')}</legend>
        {state.players.map(({ id }, one) => (
          <label key={id}>
            <input type="radio" name="player" value={one} checked={one === seat} onChange={() => (looked.value = one)} />
            <Picture piece={seatInfo(state, one).piece} />
            <span class="who">
              <span class="name">{nameOf(state, one)}</span>
              <small>{money(netWorth(state, one))}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <div class="say grouped" tabIndex={0} role="region" aria-label={title}>
        <div class="result standing">
          <p>
            <b data-testid="worth">{money(netWorth(state, seat))}</b>
            <span>{out === null ? t('place', { n: placeOf(state, seat), of: state.players.length }) : t(gaveUp ? 'gaveUp' : 'bankrupt')}</span>
          </p>
          <p>{worthText(state, seat)}</p>
          {passes.length > 0 && <p>{t('passCount', { n: passes.length })}</p>}
        </div>
        {owned.length === 0 && <p>{t('noOwned')}</p>}
        {owned.map(({ region, tiles, of }) => (
          <section key={region}>
            <h3>
              {region === 'transport' || region === 'utility' ? t(region) : REGIONS[region]!.name}
              <small>{tiles.length === of ? t('complete') : t('outOf', { n: tiles.length, of })}</small>
            </h3>
            <ul class="tiles">
              {tiles.map((tile) => {
                const { level, mortgaged } = state.tiles[tile]!;
                return (
                  <li key={tile}>
                    <button type="button" class="choice" style={{ '--region': tileColor(tile) }} onClick={() => showTile(tile)}>
                      <span>
                        <b>{TILES[tile]!.name}</b> {level > 0 && <small>{levelName(state.mode, level)}</small>}
                      </span>
                      <small>{mortgaged ? t('inPawn') : t('rentNow', { cost: rentText(state, tile) })}</small>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      <BackToMatch />
    </Sheet>
  );
}

// ---------------------------------------------------------------- The menu during a match

/** The question before something that nobody can take back. */
function Sure({ title, name, yes, busy = false, onYes, onNo, children }: { title: string; name: string; yes: string; busy?: boolean; onYes: () => void; onNo: () => void; children: ComponentChildren }) {
  return (
    <Sheet title={title} name={name} timed>
      {children}
      <div class="buttons">
        <button type="button" class="second" onClick={onNo}>
          {t('stay')}
        </button>
        <button type="button" class="main danger" aria-disabled={busy || undefined} onClick={() => !busy && onYes()}>
          {yes}
        </button>
      </div>
    </Sheet>
  );
}

/** What giving up now would mean. */
function giveUpText(state: PublicState, me: Seat): string {
  const [other, ...more] = solventSeats(state).filter((seat) => seat !== me);
  if (other !== undefined && more.length === 0) return t('giveUpLast', { name: nameOf(state, other) });
  const heir = state.step.type === 'debt' ? state.debts[0]!.to : null;
  return `${heir === null ? t(inMode(state.mode, 'giveUpLand')) : t('giveUpDebt', { name: nameOf(state, heir) })} ${t('giveUpStay')}`;
}

export function PauseSheet() {
  const [asked, ask] = useState<'leave' | 'giveUp' | null>(null);
  const reason = useId();
  if (!room.value) return null;
  const { phase, host, pausesLeft } = room.value;
  const isHost = host === mySeat.value;
  const shared = phase === 'paused' && !alone.value;
  const state = shown.value;
  const me = state ? myself(state) : -1;
  const isIn = state?.players[me]?.out === null;
  if (asked === 'leave') {
    return (
      <Sure title={t('leave')} name="leaving" yes={t('leaveYes')} onYes={leave} onNo={() => ask(null)}>
        <p>{t(isIn ? 'leaveSure' : 'leaveSureOut')}</p>
      </Sure>
    );
  }
  const may = isIn && !shared && mayGiveUp(state, me);
  if (asked === 'giveUp' && isIn) {
    const busy = playing.value || unanswered.value !== null;
    const surrender = () => {
      close(); // alone, this also lets the match go on
      act({ type: 'giveUp' });
    };
    return (
      <Sure title={t('giveUp')} name="givingUp" yes={t('giveUpYes')} busy={!may || busy} onYes={surrender} onNo={() => ask(null)}>
        <p>{may ? giveUpText(state, me) : t('giveUpWait')}</p>
      </Sure>
    );
  }
  return (
    <Sheet key="pause" title={t('menu')} name="pause" timed>
      <p data-testid="clock-note">{t(alone.value ? 'pauseAlone' : shared ? 'pauseShared' : 'pauseOthers')}</p>
      <p>
        {t('codeLabel')} <strong data-testid="room-code">{roomCode.value}</strong>
      </p>
      <Main onPress={close}>{t('backToGame')}</Main>
      {isHost && !alone.value && !shared && pausesLeft > 0 && (
        <button type="button" class="second" onClick={() => send({ t: 'pause' })}>
          {t('pauseAll', { n: pausesLeft })}
        </button>
      )}
      {isHost && shared && (
        <button type="button" class="second" onClick={() => send({ t: 'resume' })}>
          {t('resumeAll')}
        </button>
      )}
      <Pages />
      <div class="ways-out">
        {isIn && (
          <button type="button" class="second danger" aria-disabled={!may || undefined} aria-describedby={may ? undefined : reason} onClick={() => may && ask('giveUp')}>
            {t('giveUp')}
          </button>
        )}
        <button type="button" class="second danger" onClick={() => ask('leave')}>
          {t('leave')}
        </button>
        {isIn && !may && <small id={reason}>{t('giveUpWait')}</small>}
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------- Settings

function Choice<K extends 'language' | 'quality' | 'motion' | 'pace'>({ name, label, options }: { name: K; label: string; options: [Settings[K], string][] }) {
  return (
    <fieldset class="tabs">
      <legend>{label}</legend>
      {options.map(([value, text]) => (
        <label key={value}>
          <input type="radio" name={name} value={value} checked={settings.value[name] === value} onChange={() => change({ [name]: value })} />
          {text}
        </label>
      ))}
    </fieldset>
  );
}

function Slider({ name, max, min = 0 }: { name: 'master' | 'music' | 'effects' | 'sensitivity'; min?: number; max: number }) {
  return (
    <div class="slider">
      <label for={name}>{t(name)}</label>
      <input id={name} type="range" min={min} max={max} step={0.05} value={settings.value[name]} aria-valuetext={`${Math.round(settings.value[name] * 100)}%`} onInput={(event) => change({ [name]: Number(event.currentTarget.value) })} onChange={() => (name === 'master' || name === 'effects') && hear('coin')} />
      <output for={name}>{Math.round(settings.value[name] * 100)}%</output>
    </div>
  );
}

export function SettingsSheet() {
  return (
    <Sheet title={t('settings')} name="settings">
      <div class="say">
        <Choice name="language" label={t('language')} options={[['id', 'Bahasa Indonesia'], ['en', 'English']]} />
        <Choice name="quality" label={t('graphics')} options={(['auto', 'tinggi', 'sedang', 'rendah'] as const).map((level) => [level, t(level)])} />
        <Choice name="motion" label={t('motion')} options={[['auto', t('motionAuto')], ['less', t('motionLess')], ['full', t('motionFull')]]} />
        <Choice name="pace" label={t('pace')} options={[['normal', t('normal')], ['fast', t('paceFast')]]} />
        <section>
          <h3>{t('camera')}</h3>
          <Slider name="sensitivity" min={0.25} max={3} />
          <label class="pick">
            <input type="checkbox" name="invert" checked={settings.value.invert} onChange={(event) => change({ invert: event.currentTarget.checked })} />
            {t('invert')}
          </label>
          <label class="pick">
            <input type="checkbox" name="follow" checked={settings.value.follow} onChange={(event) => change({ follow: event.currentTarget.checked })} />
            {t('follow')}
          </label>
        </section>
        <section>
          <h3>{t('sound')}</h3>
          <Slider name="master" max={1} />
          <Slider name="music" max={1} />
          <Slider name="effects" max={1} />
          <label class="pick">
            <input type="checkbox" name="mute" checked={settings.value.mute} onChange={(event) => change({ mute: event.currentTarget.checked })} />
            {t('mute')}
          </label>
        </section>
        <section>
          <h3>{t('messages')}</h3>
          <label class="pick">
            <input type="checkbox" name="chat" checked={settings.value.chat} onChange={(event) => change({ chat: event.currentTarget.checked })} />
            {t('chat')}
          </label>
        </section>
      </div>
      <BackButton>{t('close')}</BackButton>
    </Sheet>
  );
}

// ---------------------------------------------------------------- Controls

const DOES: Record<Action, TextKey> = {
  main: 'doMain',
  decline: 'doDecline',
  build: 'doBuild',
  trade: 'doTrade',
  map: 'doMap',
  full: 'doFull',
  emote: 'doEmote',
  mute: 'doMute',
  history: 'history',
  player: 'doPlayer',
  menu: 'doMenu',
  next: 'doNext',
  previous: 'doPrevious',
};

/** Keys with a letter, digit or sign on them, the space bar and the arrows. The others mean something to the browser. */
const mayBind = (key: string): boolean => key.length === 1 || key.startsWith('Arrow');

export function ControlsSheet() {
  const [asking, ask] = useState<Action | null>(null);
  const { keys } = settings.value;
  const answer = (event: KeyboardEvent, action: Action) => {
    if (asking !== action || event.key === 'Tab') return;
    event.preventDefault();
    if (event.key === 'Escape') return ask(null);
    if (event.ctrlKey || event.altKey || event.metaKey || !mayBind(event.key)) return;
    change({ keys: bind(keys, action, event.key.length === 1 ? event.key.toLowerCase() : event.key) });
    ask(null);
  };
  return (
    <Sheet title={t('controls')} name="controls-page">
      <div class="say">
        <section>
          <h3>{t('touch')}</h3>
          <p>{t('touchHelp')}</p>
        </section>
        <section>
          <h3>{t('mouse')}</h3>
          <p>{t('mouseHelp')}</p>
        </section>
        <section>
          <h3>{t('plaza')}</h3>
          <p>{t('plazaHelp')}</p>
        </section>
        <section>
          <h3>{t('keyboard')}</h3>
          <p>{t('keyboardHelp')}</p>
          <dl class="keys">
            {ACTIONS.map((action) => (
              <div key={action}>
                <dt id={`does-${action}`}>{t(DOES[action])}</dt>
                <dd>
                  <button
                    id={`key-${action}`}
                    type="button"
                    data-binds={action}
                    aria-labelledby={`does-${action} key-${action}`}
                    onClick={({ currentTarget }) => {
                      currentTarget.focus(); // Safari does not do that for a click, and the key would go unheard
                      ask(asking === action ? null : action);
                    }}
                    onKeyDown={(event) => answer(event, action)}
                    onBlur={() => ask(null)}
                  >
                    {asking === action ? t('pressKey') : keyName(keys[action])}
                  </button>
                </dd>
              </div>
            ))}
          </dl>
          <button type="button" class="second" onClick={() => change({ keys: DEFAULT_KEYS })}>
            {t('resetKeys')}
          </button>
        </section>
      </div>
      <BackButton>{t('close')}</BackButton>
    </Sheet>
  );
}

// ---------------------------------------------------------------- How to play

const CHAPTERS = ['helpGoal', 'helpTurn', 'helpBuy', 'helpBuild', 'helpTrade', 'helpDebt', 'helpLoan', 'helpPlaces', 'helpLight'] as const;

export function HelpSheet() {
  const mode = room.value?.mode ?? 'normal';
  const { salary, auctionStart, jamTurns, houseStock, hotelStock, loanLimit, loanRate, loanHold } = rulesOf(mode);
  const incomeTax = TILES.find((tile) => tile.type === 'tax' && tile.share) as TaxTile;
  const [oneUtility, bothUtilities] = RULES.utilityRent;
  const numbers = { ...taxNumbers(incomeTax), one: oneUtility!, both: bothUtilities!, salary: money(salary), start: money(auctionStart), tries: jamTurns, houses: houseStock, hotels: hotelStock, most: money(loanLimit), rate: Math.round(loanRate * 100), part: money(salary * loanHold) };
  const chapters = CHAPTERS.filter((chapter) => chapter !== 'helpLoan' || loanLimit > 0);
  return (
    <Sheet title={t('help')} name="help">
      <div class="say" tabIndex={0} role="region" aria-label={t('help')}>
        {[...chapters, ...(room.value?.match || mode === 'klasik' ? [] : (['helpKlasik'] as const))].map((chapter) => (
          <section key={chapter}>
            <h3>{t(chapter)}</h3>
            <p>{t(inMode(mode, `${chapter}Text`), numbers)}</p>
          </section>
        ))}
      </div>
      <BackButton>{t('close')}</BackButton>
    </Sheet>
  );
}
