import type { GameEvent, PublicState } from '@juragan/engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventQueue } from '../src/queue.ts';

const event = (seat: number): GameEvent => ({ type: 'jammed', seat });
const state = (revision: number) => ({ revision }) as PublicState;
const batch = (revision: number, ...seats: number[]) => ({ events: seats.map(event), match: state(revision) });
const settle = () => vi.advanceTimersByTimeAsync(0);

/** A scene whose animations end when the test says so. */
function scene() {
  const log: string[] = [];
  let hidden = false;
  const open: { seat: number; end: () => void; signal: AbortSignal }[] = [];
  const queue = new EventQueue(
    {
      passed: (passed) => log.push(`passed ${(passed as { seat: number }).seat}`),
      reached: (match, played) => log.push(`${played ? 'played' : 'jumped'} to ${match?.revision}`),
    },
    () => hidden,
  );
  queue.play = (played, signal) =>
    new Promise((resolve, reject) => {
      const { seat } = played as { seat: number };
      log.push(`play ${seat}`);
      open.push({ seat, end: resolve, signal });
      signal.addEventListener('abort', () => reject(signal.reason as Error));
    });
  return { queue, log, open, hide: () => (hidden = true) };
}

describe('event queue', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('plays one event at a time, in order, and then says which state was reached (AC-5.5)', async () => {
    const { queue, log, open } = scene();
    queue.push(batch(1, 1, 2));
    queue.push(batch(2, 3));
    await settle();
    expect(log).toEqual(['play 1']);
    open[0]!.end();
    await settle();
    expect(log).toEqual(['play 1', 'passed 1', 'play 2']);
    open[1]!.end();
    await settle();
    expect(log.slice(3)).toEqual(['passed 2', 'played to 1', 'play 3']);
    expect(queue.idle).toBe(false);
    open[2]!.end();
    await settle();
    expect(log.slice(6)).toEqual(['passed 3', 'played to 2']);
    expect(queue.idle).toBe(true);
  });

  it('jumps to the newest state when more than 12 events are waiting', async () => {
    const { queue, log, open } = scene();
    queue.push(batch(1, ...Array.from({ length: 12 }, (_, i) => i)));
    await settle();
    expect(log).toEqual(['play 0']);
    queue.push(batch(2, 99));
    expect(open[0]!.signal.aborted).toBe(true);
    expect(log.at(-1)).toBe('jumped to 2');
    expect(log.filter((line) => line.startsWith('passed'))).toHaveLength(13);
    await settle();
    expect(log.at(-1)).toBe('jumped to 2'); // the cancelled animation does not carry on
    queue.push(batch(3, 5));
    await settle();
    expect(log.at(-1)).toBe('play 5'); // and the next event is played as usual
  });

  it('plays nothing while the page is hidden (AC-10.7)', async () => {
    const { queue, log, hide } = scene();
    hide();
    queue.push(batch(1, 1, 2));
    queue.push(batch(2, 3));
    await settle();
    expect(log).toEqual(['passed 1', 'passed 2', 'jumped to 1', 'passed 3', 'jumped to 2']);
  });

  it('keeps going when an animation never ends or fails', async () => {
    const { queue, log } = scene();
    const complain = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    queue.push(batch(1, 1));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(log).toEqual(['play 1', 'passed 1', 'played to 1']);
    queue.play = () => Promise.reject(new Error('broken'));
    queue.push(batch(2, 2));
    await settle();
    expect(log.slice(3)).toEqual(['passed 2', 'played to 2']);
    expect(complain).toHaveBeenCalledTimes(2);
    complain.mockRestore();
  });

  it('goes along at once while there is no scene', () => {
    const { queue, log } = scene();
    queue.play = null;
    queue.push(batch(4, 1));
    expect(log).toEqual(['passed 1', 'jumped to 4']);
  });

  it('drops what was waiting when a snapshot says where the match is now', async () => {
    const { queue, log, open } = scene();
    queue.push(batch(1, 1));
    await settle();
    queue.jump(state(9));
    expect(log.slice(1)).toEqual(['passed 1', 'jumped to 9']);
    open[0]!.end();
    await settle();
    expect(log.at(-1)).toBe('jumped to 9');
    expect(queue.idle).toBe(true);
  });
});
