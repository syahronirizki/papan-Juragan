import { describe, expect, it } from 'vitest';
import { freeArea, type Box } from '../src/scene/area';

const box = (left: number, top: number, width: number, height: number): Box => ({ left, top, right: left + width, bottom: top + height });

describe('the part of the screen that no panel covers', () => {
  it('is everything when there are no panels', () => {
    expect(freeArea(800, 600, [])).toEqual(box(0, 0, 800, 600));
  });

  it('is the middle of a phone held upright, between the players and the button', () => {
    expect(freeArea(360, 640, [box(12, 6, 340, 44), box(9, 58, 342, 78), box(9, 400, 342, 228)])).toEqual(box(0, 136, 360, 264));
  });

  it('is between the players and the button on a phone on its side', () => {
    const free = freeArea(800, 360, [box(9, 9, 124, 212), box(525, 8, 265, 44), box(543, 110, 246, 239)]);
    expect(free).toEqual(box(133, 0, 525 - 133, 360));
  });

  it('never touches a panel, and prefers a square to a strip', () => {
    const panels = [box(20, 20, 190, 285), box(1045, 605, 372, 272)];
    const free = freeArea(1440, 900, panels);
    expect(free).toEqual(box(210, 0, 835, 900));
  });

  it('is the whole screen when nothing is left', () => {
    expect(freeArea(300, 300, [box(-5, -5, 400, 400)])).toEqual(box(0, 0, 300, 300));
  });
});
