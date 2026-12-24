import { describe, expect, it } from 'vitest';
import { actionFor, dragged } from '../src/input';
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
