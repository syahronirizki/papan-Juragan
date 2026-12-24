// The short sounds of the game. Each belongs to something that can be seen on the table.
import { angklung, cuk, draw, fade, filter, hiss, hz, kalimba, kendang, mix, noise, ring, suling, type Wave } from './instruments.ts';

export interface Effect {
  /** What it is, for docs/ASSETS.md and the listening page. */
  about: string;
  /** The loudest fifth of a second, in LUFS. The music plays at about -21. */
  loudness: number;
  make(): Wave;
}

/** A short knock: a click that sets a few frequencies ringing. */
const knock = (seed: number, partials: [number, number, number][], click = 0.5, tone = 3000): Wave =>
  mix([ring(Math.max(...partials.map(([, , long]) => long)), partials)], [filter(hiss(0.012, seed, (t) => fade(t, 0.008)), 'band', tone, 0.8), 0, click * 3]);

/** Two reeds of a car horn, slightly out of tune with each other. */
const honk = (seconds: number): Wave =>
  filter(filter(draw(seconds, (t) => [418, 527].reduce((sum, f) => sum + Math.tanh(3 * Math.sin(2 * Math.PI * f * t) + 0.6), 0) * Math.min(t / 0.008, (seconds - t) / 0.02, 1)), 'low', 2600), 'high', 200);

export const EFFECTS: Record<string, Effect> = {
  die: { about: 'A die hits the tray', loudness: -26, make: () => knock(1, [[1850, 0.7, 0.05], [3150, 0.5, 0.035], [640, 0.8, 0.07]], 0.7, 4200) },
  hop: { about: 'A token lands on a plate', loudness: -26, make: () => knock(2, [[480, 1, 0.09], [960, 0.3, 0.05], [2150, 0.16, 0.12]], 0.25, 1500) },
  coin: { about: 'One coin', loudness: -24, make: () => ring(0.32, [[3120, 1, 0.3], [4870, 0.7, 0.22], [7130, 0.4, 0.12], [3134, 0.5, 0.3]]) },
  stamp: { about: 'The stamp of a new owner', loudness: -18.5, make: () => mix([draw(0.26, (t) => Math.sin(2 * Math.PI * (62 * t + 3.2 * (1 - Math.exp(-t / 0.03)))) * fade(t, 0.24))], [filter(hiss(0.07, 3, (t) => fade(t, 0.05)), 'low', 1800), 0, 0.9]) },
  gavel: { about: 'Sold, at the end of an auction', loudness: -21, make: () => { const hit = knock(4, [[390, 1, 0.13], [815, 0.6, 0.09], [1420, 0.3, 0.05]], 0.6, 1800); return mix([hit, 0, 0.75], [hit, 0.17]); } },
  bid: { about: 'Someone bids', loudness: -23, make: () => mix([knock(5, [[880, 1, 0.08], [2210, 0.3, 0.04]], 0.3)], [knock(6, [[1175, 1, 0.1], [2950, 0.3, 0.05]], 0.3), 0.07]) },
  tick: { about: 'The last seconds of a decision', loudness: -29, make: () => knock(7, [[1650, 1, 0.03], [2700, 0.5, 0.02]], 0.4) },
  card: { about: 'A card is drawn', loudness: -24, make: () => { const swish = (seed: number, long: number, f: number) => filter(hiss(long, seed, (t) => Math.sin((Math.PI * t) / long) ** 2), 'band', f, 0.9); return mix([swish(8, 0.2, 2600)], [swish(9, 0.11, 4800), 0.17, 1.3]); } },
  horn: { about: 'Stuck in the jam', loudness: -19, make: () => mix([honk(0.1)], [honk(0.24), 0.17]) },
  bell: { about: 'Out of the jam: the bell of a becak', loudness: -21, make: () => { const next = noise(10); return mix(...Array.from({ length: 11 }, (_, i): [Wave, number, number] => [ring(0.3, [[2340, 1, 0.28], [3710, 0.6, 0.2], [5980, 0.3, 0.1]]), i * 0.042, (1 - i * 0.05) * (0.9 + 0.1 * next())])); } },
  plane: { about: 'A flight', loudness: -22, make: () => { const [long, next] = [1.35, noise(11)]; let slow = 0; return filter(filter(draw(long, (t) => { const near = Math.sin((Math.PI * t) / long) ** 1.6; const f = 132 - 34 * (t / long); slow += (0.03 + 0.22 * near) * (next() - slow); return near * (0.9 * slow + 0.3 * Math.tanh(2 * Math.sin(2 * Math.PI * f * t)) * (0.7 + 0.3 * Math.sin(2 * Math.PI * 23 * t))); }), 'low', 2400), 'low', 2400); } },
  airport: { about: 'A flight is booked: the chime of an airport', loudness: -20, make: () => mix(...['C5', 'E5', 'G5'].map((note, i): [Wave, number, number] => [ring(0.75, [[hz(note), 1, 0.8], [hz(note) * 2, 0.2, 0.4], [hz(note) * 3, 0.08, 0.2]]), i * 0.16, 1])) },
  build: { about: 'Something is built', loudness: -21, make: () => { const hit = (seed: number, f: number) => knock(seed, [[f, 1, 0.07], [f * 2.4, 0.5, 0.04]], 0.7, 2400); return mix([hit(12, 520), 0, 0.8], [hit(13, 560), 0.13], [kalimba(hz('D5'), 0.3, 14), 0.26, 0.55]); } },
  plate: { about: 'A plate turns over: mortgaged or redeemed', loudness: -23, make: () => mix([ring(0.42, [[1140, 0.8, 0.36], [2470, 1, 0.28], [3930, 0.6, 0.18], [5210, 0.4, 0.12]])], [ring(0.2, [[1160, 0.5, 0.14], [2510, 0.6, 0.1]]), 0.09, 0.7], [ring(0.12, [[1150, 0.4, 0.08], [2490, 0.4, 0.06]]), 0.15, 0.5]) },
  offer: { about: 'Someone offers a trade', loudness: -20, make: () => mix([kalimba(hz('E5'), 0.28, 15)], [kalimba(hz('A5'), 0.42, 16), 0.12]) },
  deal: { about: 'The trade is done', loudness: -19, make: () => mix(...['G4', 'B4', 'D5', 'G5'].map((note, i): [Wave, number, number] => [cuk(hz(note), 0.55, 17 + i), i * 0.035, 1])) },
  worry: { about: 'A debt that is too high', loudness: -20, make: () => mix([cuk(hz('Eb4'), 0.4, 21)], [cuk(hz('D4'), 0.55, 22), 0.22]) },
  bankrupt: { about: 'Someone is out', loudness: -18, make: () => mix(...['G4', 'Eb4', 'C4'].map((note, i): [Wave, number, number] => [suling(hz(note), i === 2 ? 0.5 : 0.24, 23 + i), i * 0.23, 0.8]), [kendang('dung', 26), 0.46, 0.8]) },
  turn: { about: 'It is your turn', loudness: -17, make: () => mix([kalimba(hz('G5'), 0.5, 27)], [kalimba(hz('D6'), 0.6, 28), 0.11, 0.9]) },
  lamps: { about: 'Night falls and the lanterns come on', loudness: -23, make: () => { const next = noise(29); return mix(...Array.from({ length: 7 }, (_, i): [Wave, number, number] => [mix([knock(30 + i, [[2100, 0.6, 0.02]], 0.5, 3400)], [ring(0.3, [[hz('G5') * (1 + (i % 4) / 4), 0.5, 0.3]]), 0.01, 0.6]), i * 0.095 + next() * 0.012, 0.7 + i * 0.04])); } },
  victory: { about: 'The match is won', loudness: -16, make: () => mix(...['G4', 'B4', 'D5', 'G5', 'B5'].map((note, i): [Wave, number, number] => [angklung(hz(note), i < 4 ? 0.17 : 0.95, 40 + i), i * 0.15, 0.8]), [angklung(hz('G5'), 0.95, 46), 0.6, 0.6], [angklung(hz('D5'), 0.95, 47), 0.6, 0.6], ...[0, 0.15, 0.3, 0.45, 0.6].map((at, i): [Wave, number, number] => [kendang(i === 4 ? 'dung' : 'tak', 48 + i), at, i === 4 ? 0.9 : 0.35])) },
};
