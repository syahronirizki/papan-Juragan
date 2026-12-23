// The time of day. One number, how far the match is, decides everything: 0 is afternoon, 0.5 dusk, 0.75 and later night.
import { Color, MathUtils } from 'three';

export interface Light {
  sunColor: Color;
  sun: number;
  /** Where the sun or moon stands. */
  x: number;
  height: number;
  z: number;
  sky: Color;
  ground: Color;
  fill: number;
  back: Color;
  reflections: number;
  windows: number;
  lanterns: number;
  exposure: number;
}

const key = (at: number, sun: string, sunPower: number, [x, height, z]: [number, number, number], sky: string, ground: string, fill: number, back: string, rest: number[]) => ({
  at,
  light: {
    sunColor: new Color(sun),
    sun: sunPower,
    x,
    height,
    z,
    sky: new Color(sky),
    ground: new Color(ground),
    fill,
    back: new Color(back),
    reflections: rest[0]!,
    windows: rest[1]!,
    lanterns: rest[2]!,
    exposure: rest[3]!,
  } satisfies Light,
});

const KEYS = [
  key(0, '#FFE0AE', 2.6, [-7, 8, 5], '#DCEBF2', '#8A5A34', 0.95, '#E9C48E', [0.5, 0, 0, 1]),
  key(0.5, '#FF8B4E', 2.4, [-10, 2.9, 2.4], '#9A86BC', '#5B3446', 0.95, '#C9695A', [0.32, 1.1, 1, 1]),
  // Between sunset and moonrise there is hardly any direct light, so nobody sees the light change sides.
  key(0.63, '#C98A9C', 0.3, [-4, 5, 3.4], '#5A5A9E', '#33244A', 0.85, '#4A3A66', [0.2, 1.9, 2.4, 1.06]),
  key(0.75, '#8EA4F0', 1.15, [5, 8, 4], '#39458F', '#1A1430', 0.75, '#141A3D', [0.12, 2.4, 3.4, 1.12]),
];

const now: Light = { ...KEYS[0]!.light, sunColor: new Color(), sky: new Color(), ground: new Color(), back: new Color() };
const COLORS = ['sunColor', 'sky', 'ground', 'back'] as const;
const NUMBERS = ['sun', 'x', 'height', 'z', 'fill', 'reflections', 'windows', 'lanterns', 'exposure'] as const;

/** The light for this progress. Returns the same object every time: copy it to keep it. */
export function lightAt(progress: number): Light {
  const t = MathUtils.clamp(progress, 0, 1);
  let i = 0;
  while (i + 2 < KEYS.length && KEYS[i + 1]!.at < t) i++;
  const [from, to] = [KEYS[i]!, KEYS[i + 1]!];
  const mix = MathUtils.smoothstep(t, from.at, to.at);
  for (const name of COLORS) now[name].lerpColors(from.light[name], to.light[name], mix);
  for (const name of NUMBERS) now[name] = MathUtils.lerp(from.light[name], to.light[name], mix);
  return now;
}
