import { describe, expect, it } from 'vitest';
import { actionFor, dragged, stepsOf } from '../src/input';
import { DEFAULT_KEYS, type Action } from '../src/settings';

const press = (key: string, held: Partial<Record<'ctrlKey' | 'altKey' | 'metaKey', boolean>> = {}) => ({ key, ctrlKey: false, altKey: false, metaKey: false, ...held });

describe('AC-4.1 what a key means', () => {
  it.each<[string, Action]>([
    [' ', 'main'],
    ['Enter', 'main'],
    ['b', 'build'],
    ['B', 'build'], // with Shift or Caps Lock
    ['t', 'trade'],
    ['m', 'map'],
    ['l', 'decline'],
    ['f', 'full'],
    ['Escape', 'menu'],
    ['ArrowLeft', 'next'],
    ['ArrowUp', 'next'],
    ['ArrowRight', 'previous'],
    ['ArrowDown', 'previous'],
  ])('%j is %s', (key, action) => expect(actionFor(press(key), DEFAULT_KEYS)).toBe(action));

  it('is nothing for other keys', () => {
    for (const key of ['x', 'Tab', 'Shift', 'F5', 'Dead', 'Unidentified']) expect(actionFor(press(key), DEFAULT_KEYS), key).toBeNull();
  });
});

describe('AC-4.1 the keys to walk with', () => {
  it.each<[string[], number, number]>([
    [[], 0, 0],
    [['KeyW'], 0, 1],
    [['ArrowUp'], 0, 1],
    [['KeyS'], 0, -1],
    [['ArrowLeft'], -1, 0],
    [['KeyD'], 1, 0],
    [['KeyA', 'KeyD'], 0, 0], // both ways at once
    [['KeyW', 'ArrowUp'], 0, 1], // no faster than with one
    [['KeyW', 'KeyD'], Math.SQRT1_2, Math.SQRT1_2],
  ])('%j go %d to the right and %d ahead', (held, side, ahead) => {
    expect(stepsOf(held)).toEqual([expect.closeTo(side), expect.closeTo(ahead)]);
  });
});

it('AC-4.5 leaves every combination with Ctrl, Alt or Meta to the browser', () => {
  for (const modifier of ['ctrlKey', 'altKey', 'metaKey']) {
    for (const key of Object.values(DEFAULT_KEYS)) expect(actionFor(press(key, { [modifier]: true }), DEFAULT_KEYS), `${modifier} ${key}`).toBeNull();
  }
});

describe('AC-4.7 chosen keys', () => {
  const keys = { ...DEFAULT_KEYS, build: 'q', main: 'x', menu: 'p' };

  it('work instead of the old ones', () => {
    expect(actionFor(press('q'), keys)).toBe('build');
    expect(actionFor(press('b'), keys)).toBeNull();
    expect(actionFor(press(' '), keys)).toBeNull();
  });

  it('come on top of Enter and Escape, so that nobody can lock themselves out', () => {
    expect(actionFor(press('Enter'), keys)).toBe('main');
    expect(actionFor(press('Escape'), keys)).toBe('menu');
  });
});

it('AC-4.7 the camera turns as fast as chosen, and the other way when inverted', () => {
  const [sideways, upwards] = dragged(10, 20, { sensitivity: 1, invert: false });
  expect([Math.sign(sideways), Math.sign(upwards)]).toEqual([-1, -1]);
  expect(dragged(10, 20, { sensitivity: 2, invert: false })).toEqual([sideways * 2, upwards * 2]);
  expect(dragged(10, 20, { sensitivity: 1, invert: true })).toEqual([-sideways, -upwards]);
});
