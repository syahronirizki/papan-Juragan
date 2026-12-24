import type { GameEvent, Trade } from '@juragan/engine';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { closeLoop, NOT_FROM_EVENTS, pieceFor, SOUND_OF, soundOf, VOICES, Voices, type Effect } from '../src/sound.ts';

const files = readdirSync(new URL('../src/sounds/', import.meta.url)).flatMap((name) => (name.endsWith('.wav') ? [name.slice(0, -4)] : [])) as Effect[];

describe('AC-7.2 what happened decides what is heard', () => {
  // From the source, because types are gone by the time a test runs.
  const source = readFileSync(new URL('../../../packages/engine/src/types.ts', import.meta.url), 'utf8');
  const union = /export type GameEvent =([\s\S]*?);\s*\n\s*export type Result/.exec(source)![1]!;
  const types = [...union.matchAll(/type: ((?:'\w+'(?: \| )?)+)/g)].flatMap(([, names]) => [...names!.matchAll(/\w+/g)].map(([name]) => name));

  test('every event of the engine has one sound, or is silent on purpose', () => {
    expect(types.length).toBeGreaterThan(25);
    expect(Object.keys(SOUND_OF).sort()).toEqual([...types].sort());
    expect(types.filter((type) => SOUND_OF[type as GameEvent['type']] === null).sort()).toEqual(['auctionStarted', 'bidPassed', 'jamRollFailed', 'tradeCancelled', 'tradeRejected']);
  });

  test('every effect we have is used, by an event or by something else that is named', () => {
    const used = new Set<string>([...Object.values(SOUND_OF).filter((name) => name !== null), 'plane', ...NOT_FROM_EVENTS]);
    expect([...used].sort()).toEqual([...files].sort());
  });

  test('a chime is only for the player it is about', () => {
    const trade = { from: 0, to: 2 } as Trade;
    expect(soundOf({ type: 'turnStarted', seat: 1, round: 1 }, 1)).toBe('turn');
    expect(soundOf({ type: 'turnStarted', seat: 0, round: 1 }, 1)).toBeNull();
    expect(soundOf({ type: 'tradeOffered', trade }, 2)).toBe('offer');
    expect(soundOf({ type: 'tradeOffered', trade }, 1)).toBeNull();
  });

  test('a token hops, or flies, and is carried to the jam in silence, because the horn follows', () => {
    const moved = { type: 'tokenMoved', seat: 0, from: 1, to: 9, steps: 8 } as const;
    expect(soundOf({ ...moved, by: 'dice' }, 0)).toBe('hop');
    expect(soundOf({ ...moved, by: 'card' }, 0)).toBe('hop');
    expect(soundOf({ ...moved, by: 'dice' }, 1)).toBeNull(); // in the film of phase 07 the others hopped all the time
    expect(soundOf({ ...moved, by: 'flight' }, 1)).toBe('plane');
    expect(soundOf({ ...moved, by: 'jam' }, 0)).toBeNull();
    expect(soundOf({ type: 'auctionEnded', seat: null, tile: 1, amount: 0 }, 0)).toBeNull(); // nobody wanted it
  });
});

test('AC-7.1 the music belongs to where the player is and to the time of day', () => {
  expect(['menu', 'join', 'lobby'].map((screen) => pieceFor(screen as 'menu', true))).toEqual(['menu', 'menu', 'menu']);
  expect([pieceFor('match', false), pieceFor('match', true), pieceFor('results', true)]).toEqual(['siang', 'malam', 'hasil']);
});

describe('AC-7.6 sounds do not pile up', () => {
  test('fifty coins in one second', () => {
    const voices = new Voices();
    const starts: number[] = [];
    for (let i = 0; i < 50; i++) if (voices.take('coin', i * 0.02, 0.32)) starts.push(i * 0.02);
    expect(starts.length).toBeGreaterThan(5); // it still sounds like a lot of coins
    for (const at of starts) {
      const together = starts.filter((start) => start <= at && at < start + 0.32).length;
      expect(together).toBeLessThanOrEqual(5);
    }
    starts.slice(1).forEach((at, i) => expect(at - starts[i]!).toBeGreaterThanOrEqual(0.045 - 1e-9));
  });

  test(`never more than ${VOICES} voices, whatever is asked`, () => {
    const voices = new Voices();
    const playing: number[] = [];
    let most = 0;
    for (let i = 0; i < 2000; i++) {
      const now = i * 0.005;
      if (voices.take(files[i % files.length]!, now, 1)) playing.push(now + 1);
      most = Math.max(most, playing.filter((end) => end > now).length);
    }
    expect(most).toBe(VOICES);
    expect(VOICES).toBe(16);
  });

  test('a voice is free again when its sound is over', () => {
    const voices = new Voices();
    expect(voices.take('horn', 0, 0.4)).toBe(true);
    expect(voices.take('horn', 0.01, 0.4)).toBe(false); // too soon
    expect(voices.take('horn', 0.2, 0.4)).toBe(true);
    expect(voices.take('horn', 0.35, 0.4)).toBe(false); // both are playing
    expect(voices.take('horn', 0.41, 0.4)).toBe(true);
  });
});

test('AC-7.1 a piece goes round without a step, even if both ends were compressed differently', () => {
  const [rate, from, to] = [1000, 50, 850];
  // Four whole swings between the two marks. What follows the end has another error than what precedes the beginning.
  const wave = Float32Array.from({ length: 900 }, (_, i) => Math.sin(((i - from) / 200) * 2 * Math.PI) + (i > 450 ? 0.2 : 0));
  const before = wave.slice();
  closeLoop([wave], rate, [from / rate, to / rate]);

  const usual = (2 * Math.PI) / 200;
  expect(Math.abs(before[from]! - before[to - 1]!)).toBeGreaterThan(5 * usual); // the test would notice
  expect(Math.abs(wave[from]! - wave[to - 1]!)).toBeLessThan(1.1 * usual);
  for (let i = to - 12; i < to; i++) expect(Math.abs(wave[i]! - wave[i - 1]!), String(i)).toBeLessThan(2 * usual);
  expect(wave.slice(0, to - 10)).toEqual(before.slice(0, to - 10)); // and nothing else has changed
});
