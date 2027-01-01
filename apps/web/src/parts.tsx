// Pieces that several screens, panels and dialogs are made of.
import { hotelsLeft, housesLeft, rentFor, RULES, TILES, type PublicState, type Seat, type TaxTile } from '@juragan/engine';
import type { Piece, SeatInfo } from '@juragan/protocol';
import type { ComponentChildren, TargetedPointerEvent } from 'preact';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { PLAYER_COLORS } from './colors';
import { money, t } from './i18n';
import type { Reader } from './news';
import { allowed, called, deadline, mySeat, problem, room, status } from './room';
import { PATTERNS, REGIONS as REGION_IDS, type Region } from './scene/layout';
import { close } from './screen';
import { calm, settings, type Action } from './settings';
import ayam from './pictures/ayam.webp';
import angkot from './pictures/angkot.webp';
import becak from './pictures/becak.webp';
import gerobak from './pictures/gerobak.webp';
import kancil from './pictures/kancil.webp';
import pinisi from './pictures/pinisi.webp';
import komodo from './pictures/komodo.webp';
import ondel from './pictures/ondel.webp';
import badak from './pictures/badak.webp';
import balok from './pictures/balok.webp';
import kapibara from './pictures/kapibara.webp';
import kucing from './pictures/kucing.webp';
import orangutan from './pictures/orangutan.webp';
import penyu from './pictures/penyu.webp';
import pocong from './pictures/pocong.webp';
import robot from './pictures/robot.webp';

// ---------------------------------------------------------------- Who and what

const PICTURES: Record<Piece, string> = { becak, pinisi, angkot, gerobak, ayam, kancil, ondel, komodo, kapibara, balok, robot, kucing, orangutan, badak, penyu, pocong };
export const Picture = ({ piece }: { piece: Piece }) => <img src={PICTURES[piece]} alt="" width={160} height={160} draggable={false} />;

/** By seat, the same as on the tiles they own: see the face of a plate in scene/materials.ts. */
const SIGNS = ['M2 8a6 6 0 1 0 12 0a6 6 0 1 0-12 0', 'M8 1l7 7-7 7-7-7z', 'M3 3h10v10H3z', 'M8 2l7 12H1z'];
export const Sign = ({ seat }: { seat: Seat }) => (
  <svg class="sign" viewBox="0 0 16 16" aria-hidden="true">
    <path d={SIGNS[seat]} fill={PLAYER_COLORS[seat]} />
  </svg>
);

export const seatInfo = (state: PublicState, seat: Seat): SeatInfo => room.value!.seats.find(({ id }) => id === state.players[seat]!.id)!;
export const nameOf = (state: PublicState, seat: Seat): string => seatInfo(state, seat).name;
export const tileName = (tile: number): string => TILES[tile]!.name;
/** The player at this screen, or -1. */
export const myself = (state: PublicState): Seat => state.players.findIndex(({ id }) => id === mySeat.value);

/** For the sentences about what happens. */
export const readerOf = (state: PublicState): Reader => ({ me: myself(state), mode: state.mode, name: (seat) => nameOf(state, seat) });

/** How many houses and hotels are left, where they can run out. A match from before 1.0.9 may have more than there are. */
export const stock = (state: PublicState): string | null =>
  housesLeft(state) === Infinity ? null : t('stock', { houses: Math.max(housesLeft(state), 0), hotels: Math.max(hotelsLeft(state), 0) });

/** What it costs to stop here, or would if somebody owned it. At a utility nobody knows before the dice have fallen. */
export function rentText(state: PublicState, tile: number): string {
  const info = TILES[tile]!;
  const { owner, mortgaged } = state.tiles[tile]!;
  if (info.type === 'utility' && !mortgaged) return t('timesDice', { times: owner === null ? RULES.utilityRent[0]! : rentFor(state, tile, 1) });
  if (owner !== null) return money(rentFor(state, tile));
  return money(info.type === 'city' ? info.rent[0]! : info.type === 'transport' ? RULES.transportRent[0]! : 0);
}

/** For the sentences about the choice at the income tax. */
export const taxNumbers = ({ amount, share = 0 }: TaxTile) => ({ cost: money(amount), share: Math.round(share * 100) });

// ---------------------------------------------------------------- The rim of a region

/** One repeat of each pattern on the board, 18 by 14. Dyed white on the colour of the region. */
const DRAWN: Record<string, { path: string; line?: boolean }> = {
  dots: { path: 'M6 7a3 3 0 1 0 6 0a3 3 0 1 0-6 0' },
  waves: { path: 'M0 7Q4.5 0 9 7T18 7', line: true },
  chevrons: { path: 'M4 11L9 3L14 11', line: true },
  diamonds: { path: 'M9 2L14.500 7L9 12L3.500 7Z' },
  steps: { path: 'M0 10.500H6V3.500H12V10.500H18', line: true },
  kawung: { path: 'M9 7Q9 2 14 2Q14 7 9 7ZM9 7Q9 12 14 12Q14 7 9 7ZM9 7Q9 12 4 12Q4 7 9 7ZM9 7Q9 2 4 2Q4 7 9 7Z' },
  checks: { path: 'M0 7H9V14H0ZM9 0H18V7H9Z' },
  stripes: { path: 'M6 13L12 1', line: true },
};

export const regionOf = (tile: number): Region | null => {
  const info = TILES[tile]!;
  return info.type === 'city' ? (info.region as Region) : null;
};

/** The enamel rim of the tile, along the top of a plate. */
export function Band({ tile }: { tile: number }) {
  const id = useId();
  const region = regionOf(tile);
  const drawn = region && REGION_IDS.includes(region) ? DRAWN[PATTERNS[region]] : undefined;
  return (
    <svg class="band" aria-hidden="true">
      {drawn && (
        <>
          <pattern id={id} width={18} height={14} patternUnits="userSpaceOnUse">
            <path d={drawn.path} fill={drawn.line ? 'none' : '#fff'} stroke={drawn.line ? '#fff' : 'none'} stroke-width={2} />
          </pattern>
          <rect width="100%" height={14} fill={`url(#${id})`} />
        </>
      )}
    </svg>
  );
}

// ---------------------------------------------------------------- Keys

const NAMED: Record<string, string> = { Escape: 'Esc', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' };
export const keyName = (key: string): string => (key === ' ' ? t('space') : (NAMED[key] ?? key.toUpperCase()));

/** Which key does the same as this button. Shown where there is a keyboard. */
export const Key = ({ action }: { action: Action }) => <kbd aria-hidden="true">{keyName(settings.value.keys[action])}</kbd>;

/** Money counts to its new amount, green on the way up and red on the way down. */
export function Cash({ amount }: { amount: number }) {
  const [shown, show] = useState(amount);
  const now = useRef(amount);
  useEffect(() => {
    const [from, start] = [now.current, performance.now()];
    let frame = 0;
    const step = (time: number) => {
      const t = calm.value ? 1 : Math.min(Math.max((time - start) / 700, 0), 1);
      show((now.current = Math.round(amount - (amount - from) * (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    if (from !== amount) frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [amount]);
  return <p class={`cash ${shown < amount ? 'up' : shown > amount ? 'down' : ''}`}>{money(shown)}</p>;
}

// ---------------------------------------------------------------- Time

export function Countdown() {
  const [now, setNow] = useState(Date.now);
  const at = deadline.value;
  useEffect(() => {
    setNow(Date.now());
    if (at === null) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [at]);
  if (at === null) return null;
  const left = Math.max(0, Math.ceil((at - now) / 1000));
  return <span class={`time ${left <= 10 ? 'late' : ''}`}>{t('seconds', { n: left })}</span>;
}

/** The time that is left runs around the button that needs it. */
function Ring() {
  const at = deadline.value;
  // It may appear at any moment, so it begins where the time is now.
  const gone = useMemo(() => (at === null ? 0 : Math.max(0, allowed.value - (at - Date.now()))), [at]);
  if (at === null) return null;
  return (
    <svg class="ring" aria-hidden="true">
      <rect class="track" />
      <rect key={at} class="left" pathLength={100} style={{ animationDuration: `${allowed.value}ms`, animationDelay: `${-gone}ms` }} />
    </svg>
  );
}

interface MainProps {
  children: ComponentChildren;
  /** Without one it sends the form that it is in. */
  onPress?: () => void;
  /** Not now, but it stays where it is, with the keyboard on it. */
  busy?: boolean;
  /** The kind of move this makes. */
  move?: string;
  timed?: boolean;
}

/** The one big button that does the next thing. */
export function Main({ children, onPress, busy = false, move, timed = false }: MainProps) {
  return (
    <button
      type={onPress ? 'button' : 'submit'}
      class="main"
      data-key="main"
      data-move={move}
      aria-disabled={busy || undefined}
      onClick={(event) => {
        if (busy) event.preventDefault();
        else onPress?.();
      }}
    >
      {timed && !busy && <Ring />}
      <span>{children}</span>
      <Key action="main" />
    </button>
  );
}

// ---------------------------------------------------------------- A number with a button on either side

interface AmountProps {
  id: string;
  label: string;
  value: string;
  min: number;
  max: number;
  step: number;
  /** The label stands beside it already. */
  bare?: boolean;
  onChange(value: string): void;
}

/** One step for a tap. Held down it goes on by itself, and after ten steps five at a time. */
function Step({ label, onStep, children }: { label: string; onStep(times: number): void; children: ComponentChildren }) {
  const latest = useRef(onStep);
  latest.current = onStep;
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const held = useRef(false);
  const stop = () => clearTimeout(timer.current);
  useEffect(() => stop, []);
  const start = ({ button, pointerId, currentTarget }: TargetedPointerEvent<HTMLButtonElement>) => {
    if (button !== 0) return;
    currentTarget.releasePointerCapture(pointerId); // or a finger that slides off would not be noticed
    stop();
    held.current = false;
    let steps = 0;
    const next = () => {
      held.current = true;
      latest.current(++steps > 10 ? 5 : 1);
      timer.current = setTimeout(next, 80);
    };
    timer.current = setTimeout(next, 400);
  };
  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(event) => event.preventDefault()}
      onClick={({ detail }) => (detail === 0 || !held.current) && onStep(1)}
    >
      {children}
    </button>
  );
}

export function Amount({ id, label, value, min, max, step, bare = false, onChange }: AmountProps) {
  const move = (by: number) => onChange(String(Math.min(Math.max((Number(value) || 0) + by, min), max)));
  return (
    <div class="amount">
      <label for={id} class={bare ? 'spoken' : ''}>
        {label}
      </label>
      <div class="stepper">
        <Step label={t('less', { what: label })} onStep={(times) => move(-step * times)}>
          −
        </Step>
        <input id={id} name={id} type="number" inputMode="numeric" min={min} max={max} value={value} required onInput={(event) => onChange(event.currentTarget.value)} />
        <Step label={t('more', { what: label })} onStep={(times) => move(step * times)}>
          +
        </Step>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Dialogs

/** On top of everything. The browser itself keeps the keyboard inside, closes it with Escape and puts the focus back. */
export function Sheet({ title, name, timed = false, children }: { title: string; name: string; timed?: boolean; children: ComponentChildren }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const gone = useRef(false);
  // Before anything is drawn, or a key pressed right away would still go to the page behind it.
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => {
      gone.current = true;
      element.close();
    };
  }, []);
  return (
    <dialog ref={dialog} class="plate" aria-labelledby={heading} data-testid={name} onClose={(event) => event.target === dialog.current && !gone.current && close()}>
      <header class="head">
        <h2 id={heading}>{title}</h2>
        {timed && <Countdown />}
      </header>
      {children}
    </dialog>
  );
}

export const BackButton = ({ children = t('back') }: { children?: ComponentChildren }) => (
  <button type="button" class="second" onClick={close}>
    {children}
  </button>
);

/** The way back from a page that was only to read. When the match waits for the player, it says so. */
export const BackToMatch = () => (called.value ? <Main timed onPress={close}>{`${t('yourTurn')}!`}</Main> : <BackButton>{t('close')}</BackButton>);

// ---------------------------------------------------------------- Messages

/** How the connection is doing, or what went wrong. Empty most of the time, but always there, so that it is read aloud. */
export function Notice() {
  const text = status.value === 'connecting' ? t('connecting') : status.value === 'lost' ? t('reconnecting') : problem.value && t(problem.value);
  return (
    <p class="notice" role="status">
      {text}
    </p>
  );
}
