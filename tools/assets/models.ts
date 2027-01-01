// Every model of the game, as code. 1 unit is 1 tile, forward is +z, the origin is the middle of the ground plan.
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  ConeGeometry,
  ExtrudeGeometry,
  IcosahedronGeometry,
  LatheGeometry,
  Shape,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { CART, CRATE, PLATFORM, PLAZA_UNITS, RAMP, TREE } from '../../apps/web/src/scene/square.ts';
import { block, drum, flat, hip, loft, panel, Part, sheet, type Look, type Vec3 } from './shapes.ts';

export type Stage = 'board' | 'buildings' | 'tokens' | 'surroundings' | 'plaza';

/** Angles per clip in radians: [seconds, x, y, z]. */
type Turns = [number, number, number, number][];
export interface Clip {
  body: { move?: [number, number][]; stretch?: [number, number][]; turn?: Turns };
  /** How the other parts turn: wheels, heads. */
  rest?: Turns;
}

export interface Model {
  stage: Stage;
  maxTriangles: number;
  parts: Record<string, Part>;
  clips?: Record<'idle' | 'hop' | 'cheer' | 'slump', Clip>;
  /** Dice turn around their middle, so theirs is not on the ground. */
  centred?: true;
}

const ENAMEL: Look = { color: '#F3F7F5', rough: 0.32 };
const COBALT: Look = { color: '#1D4E9E', rough: 0.32 };
const SAMBAL: Look = { color: '#C4311F', rough: 0.4 };
const PANDAN: Look = { color: '#2F7D4F', rough: 0.45 };
const LAMP: Look = { color: '#F6B73C', rough: 0.45 };
const INK: Look = { color: '#1B2350', rough: 0.5 };
const WALL: Look = { color: '#F4EBD6' };
const STONE: Look = { color: '#B9B2A3', rough: 0.85 };
const TIMBER: Look = { color: '#7A4B2A', rough: 0.7 };
const ROOF: Look = { color: '#A8482E', rough: 0.85 };
const STEEL: Look = { color: '#8C949C', rough: 0.4 };
const TYRE: Look = { color: '#23252B', rough: 0.9 };
const ACCENT: Look = { color: '#ffffff', accent: 1, rough: 0.55 };
const glass = (glow = 1): Look => ({ color: '#86A9BA', rough: 0.25, window: glow });

/** Not every window is lit, and none twice as bright as the next: always the same for the same seat. */
const lit = (seat: number): Look => glass([1, 0.75, 0.15, 0.9, 0.6, 1, 0.1, 0.85][(seat * 5 + (seat >> 2)) % 8]!);

/** A box that stands on the ground, with sharp edges: 12 triangles, for what is thin or many. */
const slat = (w: number, h: number, d: number) => new BoxGeometry(w, h, d).translate(0, h / 2, 0);

// ---------------------------------------------------------------- Board

/** An enamel plate: a rolled edge around a flat face. The face is painted in the shader, from its uv. */
function plate(): Part {
  const part = new Part('enamel');
  const steps = 5;
  const outline = (inset: number, y: number): Vec3[] => {
    const [half, r] = [0.475 - inset, Math.max(0.09 - inset, 0.02)];
    const points: Vec3[] = [];
    for (let corner = 0; corner < 4; corner++)
      for (let i = 0; i <= steps; i++) {
        const a = ((corner + i / steps) * Math.PI) / 2;
        const [cx, cz] = [[1, 1], [-1, 1], [-1, -1], [1, -1]][corner]!;
        points.push([cx! * (half - r) + Math.cos(a) * r, y, cz! * (half - r) + Math.sin(a) * r]);
      }
    return points;
  };
  const band = (profile: [number, number][], look: Look) => {
    const rings = profile.map(([inset, y]) => outline(inset, y));
    const n = rings[0]!.length;
    const index: number[] = [];
    for (let r = 0; r + 1 < rings.length; r++)
      for (let i = 0; i < n; i++) {
        const [a, b] = [r * n + i, r * n + ((i + 1) % n)];
        index.push(a, a + n, b, b, a + n, b + n);
      }
    const shape = new BufferGeometry();
    shape.setAttribute('position', new BufferAttribute(new Float32Array(rings.flat(2)), 3));
    shape.setIndex(index);
    shape.computeVertexNormals();
    part.add(shape, look);
  };
  band([[0.03, 0], [0.004, 0.012], [0, 0.03], [0.004, 0.058]], ENAMEL);
  band([[0.004, 0.058], [0.002, 0.071], [0.01, 0.083], [0.023, 0.086], [0.035, 0.08], [0.041, 0.07]], { ...ACCENT, rough: 0.32 });
  const face = outline(0.041, 0.07);
  const top = sheet(face); // both sides; the lower one is hidden and dropped here
  const index = Array.from(top.index?.array ?? top.attributes.position!.array.keys());
  const uv: number[] = [];
  const position = top.attributes.position!;
  for (let i = 0; i < position.count; i++) uv.push(position.getX(i) / 0.95 + 0.5, position.getZ(i) / 0.95 + 0.5);
  top.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  top.setIndex(index.filter((_, i) => top.attributes.normal!.getY(index[i - (i % 3)]!) > 0));
  part.add(top, { ...ENAMEL, window: 1 }); // window = 1 marks the face for the enamel shader
  const back = sheet(outline(0.03, 0)); // seen while a plate turns over
  const sides = Array.from(back.index?.array ?? back.attributes.position!.array.keys());
  back.setIndex(sides.filter((_, i) => back.attributes.normal!.getY(sides[i - (i % 3)]!) < 0));
  part.add(back, ENAMEL);
  return part;
}

const LAND: [number, number][][] = [
  [[95.3, 5.6], [98, 4.2], [100.5, 2], [103.5, -0.8], [106, -3], [105.8, -5.8], [104, -5.6], [101.5, -3], [99, 0.2], [97, 2.8]],
  [[105.3, -6.6], [108.5, -6.4], [111, -6.2], [114.4, -7.6], [114.4, -8.8], [110, -8.2], [106.5, -7.6]],
  [[109, 1.5], [111.5, 1], [114, 3], [117, 4.2], [118.8, 1], [116.5, -1.5], [116, -4], [113, -3.4], [110.2, -2.8], [109, -0.5]],
  [[119.5, 0.6], [121, 1.4], [125, 1.6], [124.4, 0.4], [121.2, 0.2], [121.3, -1], [123.4, -0.9], [122, -2.2], [123, -4.6], [121.6, -4.6], [120.6, -3], [120.4, -5.6], [119.4, -5.4], [119, -2.8]],
  [[130.8, -0.6], [134, -0.7], [134.8, -2.8], [138, -1.6], [141, -2.6], [141, -9], [138.2, -8.2], [137.6, -5], [133.2, -4], [132, -2.4]],
  [[114.6, -8.2], [115.7, -8.4], [115.2, -9]],
  [[116, -8.4], [119, -8.4], [118.8, -9.1], [116, -9.1]],
  [[119.9, -8.5], [122.8, -8.3], [122.8, -9], [120, -9]],
  [[123.6, -10.2], [125, -9], [127, -8.5], [125.2, -9.9]],
  [[127.5, 1.8], [128.2, 0.8], [128.2, -0.7], [127.6, -0.2]],
  [[128, -3.1], [130.6, -3.2], [130.4, -3.8], [128, -3.6]],
];
const PEAKS: Vec3[] = [
  [98.5, 2.5, 1], [101, -1.2, 1.2], [103, -3.6, 1], [107.5, -7.2, 0.9], [110.5, -7.4, 1.1], [113, -8, 1],
  [113.5, 0.5, 1.2], [115.5, 1.5, 1], [120, -2.6, 1], [136, -3.8, 1.5], [139, -4.6, 1.3], [115.2, -8.5, 0.7],
];
const east = (lon: number) => (lon - 118.2) * 0.142;
const south = (lat: number) => -(lat + 2.3) * 0.25;

function islands(): Part {
  const part = new Part();
  const slab = (points: [number, number][], grow: number, depth: number) => {
    const shape = new Shape(points.map(([lon, lat]) => new Vector2(east(lon), -south(lat))));
    const solid = new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: grow, bevelThickness: 0.03, bevelSegments: 1 });
    return flat(solid.rotateX(-Math.PI / 2));
  };
  for (const points of LAND) {
    part.add(slab(points, 0.1, 0.01), { color: '#E8D3A2', rough: 0.9 }, [0, 0.03, 0]);
    part.add(slab(points, 0.015, 0.06), { color: '#5E9A55', rough: 0.9 }, [0, 0.065, 0]);
  }
  for (const [lon, lat, size] of PEAKS)
    part.add(flat(new ConeGeometry(0.17 * size, 0.26 * size, 6, 1, true)), { color: '#4B7F4B', rough: 0.9 }, [east(lon), 0.15 + 0.13 * size, south(lat)]);
  return part;
}

function palm(): Part {
  const part = new Part();
  part.add(drum(0.008, 0.014, 0.17, 5, true), { color: '#8A6238' }, [0, 0, 0], [0, 0, -0.12]);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const [x, z] = [Math.cos(a), Math.sin(a)];
    const leaf: Vec3[] = [
      [0.02, 0.17, 0],
      [0.02 + x * 0.05 - z * 0.022, 0.19, z * 0.05 + x * 0.022],
      [0.02 + x * 0.115, 0.145, z * 0.115],
      [0.02 + x * 0.05 + z * 0.022, 0.19, z * 0.05 - x * 0.022],
    ];
    part.add(sheet(leaf), { color: i % 2 ? '#3E7B3F' : '#4F9049', rough: 0.8 });
  }
  return part;
}

/** The enamel tray the dice land in. Its floor is at 0.03 and has a radius of 1.1. */
function dish(): Record<string, Part> {
  const turned = (points: [number, number][]) => new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), 48);
  return {
    rim: new Part('gloss').add(turned([[1.14, 0], [1.245, 0.125], [1.25, 0.145], [1.235, 0.155], [1.21, 0.14]]), ENAMEL),
    // Dark and matt, so that white dice stand out on it in any light.
    floor: new Part().add(turned([[1.21, 0.14], [1.14, 0.05], [1.08, 0.03], [0, 0.03]]), { ...COBALT, rough: 0.6 }),
  };
}

function flag(): Part {
  return new Part()
    .add(drum(0.007, 0.007, 0.3, 6), TIMBER)
    .add(new SphereGeometry(0.014, 8, 6), LAMP, [0, 0.305, 0])
    .add(sheet([[0, 0.29, 0], [0.15, 0.245, 0.012], [0, 0.19, 0]]), ACCENT);
}

// ---------------------------------------------------------------- Buildings

function warung(): Part {
  // A counter, a shelf of snacks, and an awning bigger than the shop.
  const part = new Part().add(block(0.44, 0.02, 0.32), STONE).add(block(0.4, 0.2, 0.02), TIMBER, [0, 0.02, -0.13]);
  for (const x of [-0.19, 0.19]) {
    part.add(block(0.02, 0.2, 0.24), TIMBER, [x, 0.02, -0.02]).add(block(0.014, 0.21, 0.014), TIMBER, [x, 0.02, 0.14]);
  }
  part.add(block(0.36, 0.085, 0.07), ACCENT, [0, 0.02, 0.07]).add(block(0.38, 0.012, 0.1), WALL, [0, 0.105, 0.075]);
  part.add(panel(0.32, 0.075, 0.006), glass(), [0, 0.138, -0.12]);
  [SAMBAL, LAMP, PANDAN, { color: '#E8743B' }, COBALT].forEach((look, i) => part.add(drum(0.014, 0.014, 0.034, 8), look, [-0.12 + i * 0.06, 0.117, 0.08]));
  for (let i = 0; i < 8; i++) part.add(block(0.0605, 0.012, 0.36, 0.004), i % 2 ? WALL : ACCENT, [-0.212 + i * 0.0605, 0.222, 0.02], [0.24, 0, 0]);
  return part;
}

function ruko(): Part {
  // Three narrow shop-houses, each owner with their own paint.
  const part = new Part();
  ['#F4EBD6', '#8FC4B7', '#F2C57C'].forEach((color, i) => {
    const x = -0.17 + i * 0.17;
    const h = [0.4, 0.45, 0.38][i]!;
    part.add(block(0.165, h, 0.27), { color }, [x, 0, -0.02]);
    part.add(panel(0.13, 0.1), i === 1 ? glass() : STEEL, [x, 0.012, 0.115]);
    part.add(block(0.165, 0.045, 0.03), i === 0 ? ACCENT : [COBALT, SAMBAL, PANDAN][i]!, [x, 0.125, 0.125]);
    for (const [floor, y] of [0.2, 0.3].entries())
      for (const [side, dx] of [-0.036, 0.036].entries()) part.add(panel(0.044, 0.064), lit(i * 4 + floor * 2 + side), [x + dx, y, 0.115]);
    for (const z of [-0.09, 0.03]) if (i !== 1) part.add(panel(0.04, 0.06), lit(i * 3 + 20), [x + (i - 1) * 0.0825, 0.24, z], [0, ((i - 1) * Math.PI) / 2, 0]);
    part.add(hip(0.18, 0.29, 0.07, 0.35), ROOF, [x, h, -0.02]);
  });
  return part;
}

function pasar(): Part {
  // An open hall under a stacked limasan roof.
  const part = new Part().add(block(0.6, 0.03, 0.4), STONE);
  for (let i = 0; i < 6; i++) for (const z of [-0.17, 0.17]) part.add(block(0.022, 0.2, 0.022, 0.004), WALL, [-0.27 + i * 0.108, 0.03, z]);
  const goods = [{ color: '#E8743B' }, PANDAN, SAMBAL, LAMP, { color: '#7A4FBF' }];
  for (let i = 0; i < 5; i++) {
    part.add(block(0.088, 0.055, 0.08), i % 2 ? TIMBER : ACCENT, [-0.216 + i * 0.108, 0.03, 0.12]);
    part.add(block(0.076, 0.018, 0.066), goods[i]!, [-0.216 + i * 0.108, 0.085, 0.12]);
  }
  part.add(block(0.5, 0.15, 0.2), glass(0.8), [0, 0.03, -0.05]);
  part.add(hip(0.68, 0.48, 0.12, 0.62), ROOF, [0, 0.23, 0]);
  part.add(block(0.38, 0.055, 0.25), glass(), [0, 0.345, 0]);
  part.add(hip(0.47, 0.34, 0.15, 0.3), ROOF, [0, 0.4, 0]);
  return part.add(block(0.2, 0.055, 0.02), ACCENT, [0, 0.225, 0.235]);
}

function mal(): Part {
  // A wide podium, a tower, and the tall sign that can be read across the board.
  const facade: Look = { color: '#E9EDEE', rough: 0.4 };
  const part = new Part()
    .add(block(0.68, 0.24, 0.42, 0.02), facade)
    .add(block(0.34, 0.5, 0.28, 0.02), { color: '#DCE4E8', rough: 0.35 }, [-0.12, 0.24, -0.04]);
  for (let row = 0; row < 6; row++) {
    const y = 0.275 + row * 0.074;
    for (let col = 0; col < 5; col++) {
      part.add(panel(0.046, 0.05, 0.005), lit(row * 5 + col), [-0.236 + col * 0.058, y, 0.1]);
      part.add(panel(0.046, 0.05, 0.005), lit(row * 7 + col + 3), [-0.236 + col * 0.058, y, -0.18], [0, Math.PI, 0]);
    }
    for (let col = 0; col < 4; col++) {
      part.add(panel(0.046, 0.05, 0.005), lit(row * 3 + col + 11), [0.05, y, -0.13 + col * 0.058], [0, Math.PI / 2, 0]);
      part.add(panel(0.046, 0.05, 0.005), lit(row * 6 + col + 5), [-0.29, y, -0.13 + col * 0.058], [0, -Math.PI / 2, 0]);
    }
  }
  for (const i of [0, 1, 2, 6, 7, 8]) part.add(panel(0.055, 0.12, 0.005), glass(), [-0.276 + i * 0.069, 0.06, 0.21]);
  // The glass entrance: half a drum between white ribs.
  part.add(drum(1, 1, 0.215, 16, true).scale(0.132, 1, 0.058), glass(), [0, 0, 0.205]);
  for (let i = -2; i <= 2; i++) part.add(block(0.008, 0.216, 0.008, 0.002), facade, [Math.sin(i * 0.62) * 0.134, 0, 0.205 + Math.cos(i * 0.62) * 0.059]);
  part.add(block(0.32, 0.022, 0.11), ACCENT, [0, 0.216, 0.235]).add(block(0.085, 0.6, 0.075), ACCENT, [0.24, 0.1, 0.1]);
  for (let i = 0; i < 4; i++) part.add(panel(0.045, 0.07), glass(), [0.24, 0.3 + i * 0.095, 0.1375]);
  return part.add(block(0.09, 0.045, 0.09), { color: '#9AA5AB' }, [-0.18, 0.74, -0.05]);
}

/** One to four houses in a row along the tile, each wide enough to be counted from the table view. */
function rumah(count: number): Part {
  const part = new Part();
  for (let i = 0; i < count; i++) {
    const x = (i - (count - 1) / 2) * 0.2;
    part.add(block(0.15, 0.13, 0.17), WALL, [x, 0, 0]).add(hip(0.19, 0.21, 0.11, 0.05), ACCENT, [x, 0.13, 0]);
    part.add(panel(0.045, 0.085), TIMBER, [x - 0.03, 0.002, 0.086]).add(panel(0.035, 0.04), glass(), [x + 0.038, 0.055, 0.086]);
  }
  return part;
}

function hotel(): Part {
  // As wide as four houses and three times as high, with rows of lit windows and a sign on the roof.
  const part = new Part().add(block(0.66, 0.05, 0.4), STONE).add(block(0.6, 0.46, 0.3, 0.012), WALL, [0, 0.05, -0.02]);
  for (let row = 0; row < 4; row++)
    for (let col = 0; col < 7; col++)
      for (const [z, turn] of [[0.131, 0], [-0.171, Math.PI]] as const) part.add(panel(0.05, 0.062), lit(row * 7 + col), [-0.24 + col * 0.08, 0.15 + row * 0.088, z], [0, turn, 0]);
  part.add(block(0.66, 0.035, 0.36), ACCENT, [0, 0.51, -0.02]).add(block(0.24, 0.02, 0.12), ACCENT, [0, 0.13, 0.17]);
  return part.add(block(0.42, 0.12, 0.05), ACCENT, [0, 0.545, 0.04]).add(panel(0.13, 0.075), glass(), [0, 0.052, 0.132]);
}

// ---------------------------------------------------------------- Around the board

/** A tower like a tumpeng, the cone of yellow rice for a feast: on a tray, in tiers of lit windows, with a cap of banana leaf and a chilli on top. */
function landmark(): Part {
  const rice: Look = { color: '#EDBE45', rough: 0.55 };
  const part = new Part()
    .add(drum(0.25, 0.235, 0.05, 24), ACCENT)
    .add(drum(0.232, 0.232, 0.012, 24), ENAMEL, [0, 0.05, 0]);
  const radius = (y: number) => 0.19 - (y - 0.06) * 0.2;
  for (let tier = 0; tier < 4; tier++) {
    const [low, high] = [0.06 + tier * 0.16, 0.06 + tier * 0.16 + 0.135];
    part.add(drum(radius(high), radius(low), 0.135, 16, true), rice, [0, low, 0]);
    part.add(drum(radius(high) + 0.022, radius(high) + 0.022, 0.025, 16), ACCENT, [0, high, 0]);
    const windows = 10 - tier * 2;
    for (let i = 0; i < windows; i++) {
      const a = ((i + (tier % 2) / 2) / windows) * Math.PI * 2;
      const r = radius(low + 0.06);
      part.add(panel(0.036, 0.072, 0.006), lit(tier * 11 + i), [Math.sin(a) * r, low + 0.032, Math.cos(a) * r], [0, a, 0]);
    }
  }
  // The side dishes: little domes around the foot.
  for (let i = 0; i < 9; i++) {
    const a = ((i + 0.5) / 9) * Math.PI * 2;
    part.add(new SphereGeometry(0.026, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2), [PANDAN, SAMBAL, WALL][i % 3]!, [Math.sin(a) * 0.208, 0.06, Math.cos(a) * 0.208]);
  }
  return part
    .add(drum(0.006, radius(0.7) + 0.012, 0.2, 10), PANDAN, [0, 0.7, 0])
    .add(ball(0.02, 0.05, 0.02, 7), SAMBAL, [0, 0.925, 0]);
}

function market(): Part {
  const part = new Part();
  for (const [x, z] of [[-0.4, -0.4], [0.4, -0.4], [0.4, 0.4], [-0.4, 0.4]]) part.add(block(0.022, 0.62, 0.022, 0.004), TIMBER, [x!, 0, z!]);
  for (const [x, look] of [[-0.19, SAMBAL], [0.19, COBALT]] as const) {
    part.add(block(0.24, 0.1, 0.16), TIMBER, [x, 0, -0.2]).add(panel(0.2, 0.05), glass(0.7), [x, 0.03, -0.12]);
    for (const dx of [-0.1, 0.1]) part.add(block(0.012, 0.2, 0.012, 0.003), TIMBER, [x + dx, 0, -0.13]);
    part.add(hip(0.3, 0.24, 0.09, 0.1), look, [x, 0.2, -0.2]);
  }
  return part;
}

const lantern = () =>
  new Part()
    .add(new SphereGeometry(0.038, 10, 8).scale(1, 1.2, 1), { color: '#E9573A', rough: 0.6, lamp: 1 }, [0, 0.0456, 0])
    .add(drum(0.014, 0.014, 0.012, 8), LAMP, [0, 0.086, 0]);

function coffee(): Record<string, Part> {
  const turned = (points: [number, number][]) => new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), 40);
  return {
    saucer: new Part('gloss')
      .add(turned([[0.45, 0], [0.78, 0.12], [0.8, 0.15], [0.76, 0.15], [0.45, 0.05], [0, 0.05]]), ENAMEL)
      .add(new TorusGeometry(0.785, 0.022, 8, 40).rotateX(Math.PI / 2), COBALT, [0, 0.14, 0])
      .add(drum(0.326, 0.322, 0.1, 40), { color: '#D9B48A', rough: 0.4 }, [0, 0.07, 0])
      .add(drum(0.392, 0.327, 0.72, 40), { color: '#2A1206', rough: 0.1 }, [0, 0.17, 0]),
    glass: new Part('glass').add(drum(0.42, 0.335, 1.05, 40, true), { color: '#ffffff', rough: 0.04 }, [0, 0.07, 0]),
  };
}

function jar(): Record<string, Part> {
  const body = new Part('gloss').add(drum(0.65, 0.65, 0.12, 40), SAMBAL).add(drum(0.66, 0.66, 0.2, 40), SAMBAL, [0, 1.52, 0]);
  // Kerupuk: a wavy ring with a wavy ring inside.
  const cracker = (size: number) => {
    const ring = new TorusGeometry(size, 0.045, 4, 13);
    const position = ring.attributes.position!;
    for (let i = 0; i < position.count; i++) position.setZ(i, position.getZ(i) + Math.sin(Math.atan2(position.getY(i), position.getX(i)) * 5) * 0.045);
    ring.computeVertexNormals();
    return ring;
  };
  for (let i = 0; i < 19; i++) {
    const a = i * 2.4;
    const look = { color: i % 4 ? '#F2DDB0' : '#EBC98C', rough: 0.9 };
    const at: Vec3 = [Math.cos(a) * 0.34, 0.3 + (i / 19) * 1.02, Math.sin(a) * 0.34];
    const turn: Vec3 = [i, i * 2, i * 3];
    body.add(cracker(0.17), look, at, turn).add(cracker(0.08), look, at, turn);
  }
  return { body, glass: new Part('glass').add(drum(0.62, 0.62, 1.42, 40, true), { color: '#ffffff', rough: 0.04 }, [0, 0.11, 0]) };
}

const coin = () =>
  new Part('gloss')
    .add(drum(0.075, 0.075, 0.018, 20), { color: '#E0A02C', rough: 0.3 })
    .add(new TorusGeometry(0.058, 0.006, 5, 20).rotateX(Math.PI / 2), { color: '#F6CF6B', rough: 0.3 }, [0, 0.018, 0]);

/** Faces: 1 up, 6 down, 2 right, 5 left, 3 front, 4 back. As on dice sold here, 1 and 4 are red. */
function die(): Part {
  const part = new Part('gloss').add(block(0.3, 0.3, 0.3, 0.04), { color: '#FBFCFA', rough: 0.25 }, [0, -0.15, 0]);
  const spots: Record<number, [number, number][]> = {
    1: [[0, 0]],
    2: [[-1, -1], [1, 1]],
    3: [[-1, -1], [0, 0], [1, 1]],
    4: [[-1, -1], [1, 1], [-1, 1], [1, -1]],
    5: [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]],
    6: [[-1, -1], [1, 1], [-1, 1], [1, -1], [-1, 0], [1, 0]],
  };
  const turns: Record<number, Vec3> = { 1: [-Math.PI / 2, 0, 0], 6: [Math.PI / 2, 0, 0], 2: [0, Math.PI / 2, 0], 5: [0, -Math.PI / 2, 0], 3: [0, 0, 0], 4: [0, Math.PI, 0] };
  for (const [face, places] of Object.entries(spots))
    for (const [x, y] of places)
      part.add(new CircleGeometry(face === '1' ? 0.045 : 0.028, 12).translate(x * 0.072, y * 0.072, 0.1512), face === '1' || face === '4' ? SAMBAL : INK, [0, 0, 0], turns[Number(face)]);
  return part;
}

// ---------------------------------------------------------------- Tokens

function wheels(pivot: Vec3, r: number, tracks: number[], spokes = true): Part {
  const part = new Part('paint', pivot);
  for (const x of tracks) {
    const at: Vec3 = [x, pivot[1], pivot[2]];
    if (spokes) {
      part.add(new TorusGeometry(r - 0.009, 0.009, 5, 16).rotateY(Math.PI / 2), TYRE, at);
      for (let i = 0; i < 3; i++) part.add(block(0.006, (r - 0.01) * 2, 0.006, 0.001).translate(0, 0.01 - r, 0), STEEL, at, [(i * Math.PI) / 3, 0, 0]);
    } else {
      part.add(drum(r, r, 0.035, 14).translate(0, -0.0175, 0).rotateZ(Math.PI / 2), TYRE, at);
      part.add(block(0.04, r, r, 0.004).translate(0, -r / 2, 0), STEEL, at);
    }
  }
  return part;
}

function becak(): Record<string, Part> {
  const body = new Part()
    .add(block(0.2, 0.07, 0.13, 0.015), SAMBAL, [0, 0.07, 0.07])
    .add(block(0.2, 0.13, 0.025, 0.01), SAMBAL, [0, 0.12, 0.005], [-0.12, 0, 0])
    .add(block(0.17, 0.02, 0.1), LAMP, [0, 0.135, 0.07])
    .add(block(0.21, 0.02, 0.06), COBALT, [0, 0.05, 0.15]);
  for (const x of [-0.1, 0.1]) {
    body.add(block(0.012, 0.21, 0.012, 0.003), STEEL, [x, 0.1, 0]).add(block(0.012, 0.19, 0.012, 0.003), STEEL, [x, 0.1, 0.13]);
    body.add(block(0.014, 0.07, 0.14, 0.004), COBALT, [x, 0.09, 0.07]);
  }
  for (let i = 0; i < 5; i++) body.add(block(0.0465, 0.016, 0.19, 0.004), i % 2 ? ENAMEL : LAMP, [-0.093 + i * 0.0465, 0.3, 0.065], [0.1, 0, 0]);
  body
    .add(block(0.018, 0.018, 0.22, 0.004), COBALT, [0, 0.1, -0.1])
    .add(block(0.014, 0.12, 0.014, 0.003), COBALT, [0, 0.1, -0.12])
    .add(block(0.045, 0.02, 0.075), TIMBER, [0, 0.215, -0.125])
    .add(block(0.13, 0.012, 0.012, 0.003), STEEL, [0, 0.21, -0.03]);
  return { body, front: wheels([0, 0.07, 0.06], 0.07, [-0.125, 0.125]), rear: wheels([0, 0.07, -0.19], 0.07, [0]) };
}

function pinisi(): Record<string, Part> {
  // Hull sections from stern to bow: [z, half width, deck, keel].
  const hull = (grow: number, drop: number) =>
    loft(
      [[-0.21, 0.05, 0.15, 0.07], [-0.15, 0.075, 0.13, 0.035], [-0.02, 0.085, 0.115, 0.03], [0.1, 0.065, 0.125, 0.035], [0.19, 0.025, 0.155, 0.075], [0.23, 0.004, 0.18, 0.15]].map(
        ([z, w, top, keel]) => [
          [-(w! + grow), top! - drop, z!],
          [-w! * 0.7, (top! + keel!) / 2 - drop, z!],
          [0, keel!, z!],
          [w! * 0.7, (top! + keel!) / 2 - drop, z!],
          [w! + grow, top! - drop, z!],
        ],
      ),
    );
  const sail = (z: number, back: number, foot: number, head: number, look: Look) =>
    body.add(sheet([[0, foot, z], [0.03, foot + 0.01, z - back], [0, head, z - 0.012]]), look);
  const body = new Part()
    .add(drum(0.15, 0.165, 0.035, 14), { color: '#2B8296', rough: 0.3 })
    .add(hull(0, 0), ENAMEL)
    .add(hull(0.004, 0.018), COBALT)
    .add(block(0.09, 0.045, 0.08), TIMBER, [0, 0.12, -0.12])
    .add(drum(0.006, 0.008, 0.3, 6), TIMBER, [0, 0.11, 0.07])
    .add(drum(0.006, 0.008, 0.25, 6), TIMBER, [0, 0.11, -0.07])
    .add(drum(0.003, 0.006, 0.13, 5), TIMBER, [0, 0.165, 0.2], [1.25, 0, 0]);
  sail(0.066, 0.125, 0.17, 0.4, WALL);
  sail(-0.074, 0.12, 0.18, 0.35, WALL);
  body.add(sheet([[0, 0.205, 0.31], [0.02, 0.2, 0.1], [0, 0.38, 0.075]]), { color: '#EFE2C4' });
  return { body: body.add(sheet([[0, 0.425, 0.07], [0, 0.405, 0.02], [0, 0.385, 0.07]]), SAMBAL) };
}

function angkot(): Record<string, Part> {
  const paint: Look = { color: '#2E9E8F', rough: 0.35 };
  const body = new Part()
    .add(block(0.18, 0.1, 0.36, 0.02), paint, [0, 0.04, 0])
    .add(block(0.17, 0.1, 0.28, 0.025), paint, [0, 0.13, -0.03])
    .add(block(0.184, 0.018, 0.364, 0.005), LAMP, [0, 0.095, 0])
    .add(block(0.13, 0.014, 0.2), ENAMEL, [0, 0.228, -0.04])
    .add(block(0.186, 0.025, 0.02), STEEL, [0, 0.035, 0.18])
    .add(panel(0.14, 0.065), glass(0.5), [0, 0.142, 0.108], [-0.1, 0, 0])
    .add(panel(0.11, 0.05), glass(0.5), [0, 0.15, -0.168], [0, Math.PI, 0]);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) body.add(panel(0.07, 0.055), glass(0.5), [side * 0.083, 0.148, 0.055 - i * 0.082], [0, (side * Math.PI) / 2, 0]);
    body.add(drum(0.016, 0.016, 0.01, 10).rotateX(Math.PI / 2), { color: '#FFF3D0', window: 0.6 }, [side * 0.06, 0.072, 0.178]);
  }
  return { body, front: wheels([0, 0.04, 0.11], 0.04, [-0.085, 0.085], false), rear: wheels([0, 0.04, -0.11], 0.04, [-0.085, 0.085], false) };
}

function gerobak(): Record<string, Part> {
  const body = new Part()
    .add(block(0.16, 0.1, 0.3, 0.012), PANDAN, [0, 0.08, 0])
    .add(block(0.165, 0.03, 0.305, 0.005), ENAMEL, [0, 0.115, 0])
    .add(block(0.15, 0.1, 0.13), glass(0.9), [0, 0.18, 0.075])
    .add(block(0.21, 0.02, 0.36, 0.008), SAMBAL, [0, 0.31, 0])
    .add(block(0.17, 0.025, 0.3, 0.008), ENAMEL, [0, 0.33, 0])
    .add(drum(0.052, 0.048, 0.06, 14), STEEL, [0, 0.18, -0.07])
    .add(new SphereGeometry(0.05, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.4, 1), STEEL, [0, 0.24, -0.07])
    .add(block(0.016, 0.075, 0.016, 0.003), TIMBER, [0, 0, 0.13]);
  for (const x of [-0.07, 0.07]) {
    for (const z of [-0.14, 0.14]) body.add(block(0.012, 0.135, 0.012, 0.003), TIMBER, [x, 0.18, z]);
    body.add(block(0.014, 0.014, 0.1, 0.004), TIMBER, [x, 0.15, -0.195]);
  }
  return { body, rear: wheels([0, 0.075, -0.03], 0.075, [-0.095, 0.095]) };
}

const ball = (x: number, y: number, z: number, detail = 12) => new SphereGeometry(1, detail, Math.ceil(detail * 0.66)).scale(x, y, z);

function ayam(): Record<string, Part> {
  const feather: Look = { color: '#C4501F', rough: 0.6 };
  const gold: Look = { color: '#E8A03A', rough: 0.6 };
  const shin: Look = { color: '#E8C04A', rough: 0.6 };
  const body = new Part().add(ball(0.075, 0.075, 0.105), feather, [0, 0.16, 0], [-0.35, 0, 0]).add(ball(0.055, 0.06, 0.05), INK, [0, 0.15, 0.055]);
  for (const side of [-1, 1]) {
    body.add(ball(0.018, 0.048, 0.075, 10), gold, [side * 0.068, 0.17, -0.01], [-0.35, 0, 0]);
    body.add(drum(0.008, 0.008, 0.1, 6), shin, [side * 0.035, 0, 0]).add(block(0.04, 0.01, 0.065, 0.003), shin, [side * 0.035, 0, 0.018]);
  }
  // The tail: tall sickle feathers, dark green like the real thing.
  for (let i = 0; i < 5; i++) {
    const lean = (i - 2) * 0.16;
    const [y, z] = [0.19 + i * 0.012, -0.075];
    const blade: Vec3[] = [[lean * 0.05, y, z], [lean * 0.35 - 0.012, y + 0.12, z - 0.06], [lean * 0.7, y + 0.1 - Math.abs(lean) * 0.1, z - 0.15], [lean * 0.35 + 0.012, y + 0.075, z - 0.055]];
    body.add(sheet(blade), i % 2 ? PANDAN : { color: '#1F5B4A', rough: 0.5 });
  }
  const head = new Part('paint', [0, 0.2, 0.06])
    .add(drum(0.032, 0.056, 0.115, 10), gold, [0, 0.185, 0.05], [0.18, 0, 0])
    .add(ball(0.035, 0.035, 0.038), gold, [0, 0.31, 0.078])
    .add(new ConeGeometry(0.014, 0.04, 6).rotateX(Math.PI / 2), shin, [0, 0.305, 0.128])
    .add(ball(0.009, 0.022, 0.013, 8), SAMBAL, [0, 0.275, 0.112]);
  for (let i = 0; i < 4; i++) head.add(ball(0.007, 0.02 - Math.abs(i - 1.5) * 0.003, 0.012, 8), SAMBAL, [0, 0.35 - Math.abs(i - 1.2) * 0.004, 0.105 - i * 0.02]);
  for (const side of [-1, 1]) head.add(ball(0.006, 0.006, 0.006, 6), INK, [side * 0.031, 0.318, 0.092]);
  return { body, head };
}

function kancil(): Record<string, Part> {
  const fur: Look = { color: '#A8642F', rough: 0.8 };
  const pale: Look = { color: '#F1E1C6', rough: 0.8 };
  const body = new Part()
    .add(ball(0.07, 0.068, 0.12), fur, [0, 0.18, -0.02])
    .add(ball(0.055, 0.05, 0.095), pale, [0, 0.158, -0.01])
    .add(ball(0.015, 0.025, 0.012, 8), pale, [0, 0.205, -0.14], [0.5, 0, 0]);
  for (const x of [-0.035, 0.035])
    for (const z of [-0.09, 0.06]) body.add(drum(0.016, 0.009, 0.15, 7), fur, [x, 0, z]).add(drum(0.01, 0.012, 0.02, 7), INK, [x, 0, z]);
  const head = new Part('paint', [0, 0.21, 0.07])
    .add(drum(0.026, 0.04, 0.11, 9), fur, [0, 0.19, 0.065], [0.45, 0, 0])
    .add(ball(0.04, 0.038, 0.055), fur, [0, 0.31, 0.13])
    .add(ball(0.022, 0.02, 0.035), pale, [0, 0.297, 0.175])
    .add(ball(0.01, 0.008, 0.007, 8), INK, [0, 0.305, 0.208]);
  for (const side of [-1, 1]) {
    head.add(ball(0.018, 0.034, 0.008, 8), fur, [side * 0.042, 0.352, 0.105], [0, 0, -side * 0.6]);
    head.add(ball(0.011, 0.022, 0.006, 8), { color: '#E6A98C' }, [side * 0.042, 0.351, 0.1105], [0, 0, -side * 0.6]);
    head.add(ball(0.0115, 0.013, 0.012, 8), INK, [side * 0.034, 0.32, 0.15]);
  }
  return { body, head };
}

/** A body along a bent spine, `[x, y, z, thickness]`. The ends have to be thin or inside something else, because they stay open. */
function along(spine: [number, number, number, number][], steps = 16, sides = 9): BufferGeometry {
  const path = new CatmullRomCurve3(spine.map(([x, y, z]) => new Vector3(x, y, z)));
  const thickness = new CatmullRomCurve3(spine.map(([, , , r]) => new Vector3(r, 0, 0)));
  const tube = new TubeGeometry(path, steps, 1, sides);
  const { position, normal } = tube.attributes as { position: BufferAttribute; normal: BufferAttribute };
  for (let ring = 0; ring <= steps; ring++) {
    const t = path.getUtoTmapping(ring / steps, 0);
    const middle = path.getPoint(t);
    const r = Math.max(thickness.getPoint(t).x, 0.001);
    for (let i = ring * (sides + 1); i < (ring + 1) * (sides + 1); i++)
      position.setXYZ(i, middle.x + normal.getX(i) * r, middle.y + normal.getY(i) * r, middle.z + normal.getZ(i) * r);
  }
  return tube;
}

/** The giant figure of a Betawi feast: a red mask, a crown of paper flowers on sticks, and somebody inside who dances. */
function ondel(): Record<string, Part> {
  const mask: Look = { color: '#C8321F', rough: 0.4 };
  const cloth: Look = { color: '#2F7D4F', rough: 0.8 };
  const gold: Look = { color: '#E8B23A', rough: 0.45 };
  const body = new Part()
    .add(drum(0.088, 0.115, 0.13), { color: '#7A2E5D', rough: 0.85 })
    .add(drum(0.1165, 0.1175, 0.018), gold, [0, 0.012, 0])
    .add(drum(0.06, 0.09, 0.118), cloth, [0, 0.13, 0])
    .add(drum(0.092, 0.092, 0.02), gold, [0, 0.128, 0])
    .add(drum(0.028, 0.028, 0.03, 8), gold, [0, 0.21, 0.052], [1.2, 0, 0]);
  for (const side of [-1, 1])
    body.add(ball(0.022, 0.066, 0.024, 7), cloth, [side * 0.09, 0.185, 0.005], [0, 0, side * 0.3]).add(ball(0.017, 0.019, 0.017, 7), mask, [side * 0.111, 0.12, 0.008]);
  const head = new Part('paint', [0, 0.245, 0])
    .add(ball(0.07, 0.078, 0.066), mask, [0, 0.305, 0])
    .add(ball(0.073, 0.056, 0.067, 10), INK, [0, 0.333, -0.014])
    .add(drum(0.077, 0.074, 0.026), gold, [0, 0.35, 0])
    .add(ball(0.074, 0.022, 0.074, 10), SAMBAL, [0, 0.374, 0])
    .add(ball(0.011, 0.017, 0.016, 6), mask, [0, 0.302, 0.068])
    .add(ball(0.027, 0.0075, 0.009, 7), ENAMEL, [0, 0.271, 0.059])
    .add(ball(0.031, 0.007, 0.009, 7), INK, [0, 0.283, 0.062]);
  for (const side of [-1, 1]) {
    head.add(ball(0.017, 0.015, 0.009, 7), ENAMEL, [side * 0.028, 0.32, 0.057]).add(ball(0.0075, 0.0085, 0.006, 6), INK, [side * 0.027, 0.319, 0.065]);
    head.add(block(0.034, 0.008, 0.008, 0.003), INK, [side * 0.029, 0.337, 0.06], [0, 0, side * 0.22]);
    head.add(ball(0.01, 0.022, 0.014, 6), gold, [side * 0.073, 0.3, 0]);
  }
  // Kembang kelapa: paper flowers on thin sticks, all round the crown.
  const petals = [SAMBAL, LAMP, { color: '#D8528C', rough: 0.6 }, ENAMEL, { color: '#3E8FC4', rough: 0.6 }];
  for (let i = 0; i < 13; i++) {
    const a = (i / 13) * Math.PI * 2;
    const [lean, long] = [i % 2 ? 0.66 : 0.3, i % 2 ? 0.1 : 0.13];
    const [x, z] = [Math.cos(a), Math.sin(a)];
    const far = 0.045 + Math.sin(lean) * long;
    head.add(drum(0.003, 0.003, long, 3, true), gold, [x * 0.045, 0.375, z * 0.045], [z * lean, 0, -x * lean]);
    head.add(new IcosahedronGeometry(0.0185), petals[i % petals.length]!, [x * far, 0.375 + Math.cos(lean) * long, z * far]);
  }
  return { body, head };
}

/** Low and long, with its elbows out, and a tail in one piece that swings to one side. */
function komodo(): Record<string, Part> {
  const hide: Look = { color: '#77794F', rough: 0.9 };
  const dark: Look = { color: '#4C5238', rough: 0.9 };
  const pale: Look = { color: '#C9B88A', rough: 0.85 };
  const spine: [number, number, number, number][] = [
    [0, 0.128, 0.16, 0.03], [0, 0.112, 0.115, 0.044], [0, 0.1, 0.055, 0.062], [0, 0.097, -0.01, 0.07], [0, 0.09, -0.075, 0.057], [-0.006, 0.074, -0.13, 0.039],
    [-0.035, 0.054, -0.18, 0.029], [-0.083, 0.036, -0.212, 0.021], [-0.135, 0.023, -0.208, 0.013], [-0.172, 0.014, -0.172, 0.004],
  ];
  const body = new Part().add(along(spine), hide).add(ball(0.054, 0.042, 0.12, 10), pale, [0, 0.067, 0.012]);
  for (let i = 0; i < 8; i++) {
    const [x, y, z, r] = spine[Math.min(i, 7)]!;
    body.add(new ConeGeometry(0.4 * r, 0.7 * r + 0.008, 5), dark, [x, y + r + 0.2 * r, z]);
  }
  for (const side of [-1, 1])
    for (const [z, out] of [[0.075, 0.098], [-0.08, 0.092]] as const) {
      body.add(along([[side * 0.03, 0.095, z - 0.008, 0.03], [side * out * 0.82, 0.088, z - 0.004, 0.028], [side * out, 0.055, z, 0.02], [side * (out + 0.004), 0.008, z + 0.01, 0.018]], 5, 7), hide);
      body.add(block(0.046, 0.014, 0.046, 0.005), hide, [side * (out + 0.006), 0, z + 0.018]);
      for (const claw of [-1, 0, 1]) body.add(new ConeGeometry(0.006, 0.02, 4).rotateX(Math.PI / 2), dark, [side * (out + 0.006) + claw * 0.015, 0.006, z + 0.047]);
    }
  const head = new Part('paint', [0, 0.13, 0.135])
    .add(ball(0.05, 0.037, 0.054, 10), hide, [0, 0.15, 0.178])
    .add(ball(0.038, 0.023, 0.055, 10), hide, [0, 0.144, 0.222])
    .add(ball(0.035, 0.014, 0.052, 8), pale, [0, 0.126, 0.215])
    .add(sheet([[-0.005, 0.131, 0.262], [0.005, 0.131, 0.262], [0.014, 0.123, 0.312], [0, 0.128, 0.294], [-0.014, 0.123, 0.312]]), SAMBAL);
  for (const side of [-1, 1])
    head
      .add(ball(0.0145, 0.0145, 0.0145, 7), LAMP, [side * 0.034, 0.173, 0.19])
      .add(ball(0.007, 0.0095, 0.008, 6), INK, [side * 0.041, 0.174, 0.198])
      .add(ball(0.017, 0.007, 0.017, 6), dark, [side * 0.034, 0.185, 0.186], [0, 0, -side * 0.25])
      .add(ball(0.004, 0.004, 0.004, 5), INK, [side * 0.014, 0.156, 0.268]);
  return { body, head };
}

/** Calm whatever happens, with an orange on its head. */
function kapibara(): Record<string, Part> {
  const fur: Look = { color: '#A0714A', rough: 0.9 };
  const dark: Look = { color: '#6E4729', rough: 0.9 };
  const body = new Part()
    .add(ball(0.09, 0.083, 0.135, 14), fur, [0, 0.112, -0.035])
    .add(ball(0.072, 0.07, 0.07, 10), fur, [0, 0.135, 0.06]);
  for (const x of [-0.048, 0.048]) for (const z of [-0.105, 0.055]) body.add(drum(0.026, 0.021, 0.06, 7), dark, [x, 0, z]).add(ball(0.025, 0.012, 0.032, 7), dark, [x, 0.011, z + 0.008]);
  const head = new Part('paint', [0, 0.16, 0.085])
    .add(ball(0.06, 0.058, 0.066, 12), fur, [0, 0.2, 0.105])
    // The long square muzzle, nearly as high as the forehead.
    .add(block(0.092, 0.1, 0.12, 0.022), fur, [0, 0.145, 0.157])
    .add(block(0.066, 0.03, 0.05, 0.012), { color: '#84583A', rough: 0.9 }, [0, 0.2185, 0.1955])
    .add(block(0.05, 0.004, 0.004, 0.001), dark, [0, 0.178, 0.2155])
    .add(block(0.004, 0.036, 0.004, 0.001), dark, [0, 0.18, 0.2155])
    .add(ball(0.034, 0.031, 0.034, 12), { color: '#F08A1D', rough: 0.55 }, [0, 0.284, 0.1])
    .add(drum(0.003, 0.004, 0.014, 5), TIMBER, [0, 0.312, 0.1])
    .add(ball(0.02, 0.004, 0.01, 6), PANDAN, [0.018, 0.322, 0.1], [0, 0.4, 0.35]);
  for (const side of [-1, 1]) {
    head.add(ball(0.013, 0.014, 0.009, 7), dark, [side * 0.047, 0.248, 0.07], [0, 0, -side * 0.5]);
    // Eyes half shut, high up and far back.
    head.add(ball(0.006, 0.008, 0.011, 7), INK, [side * 0.0535, 0.228, 0.126]).add(ball(0.008, 0.006, 0.014, 6), dark, [side * 0.0525, 0.236, 0.125]);
    head.add(ball(0.006, 0.0035, 0.003, 5), INK, [side * 0.02, 0.2335, 0.2205], [0, 0, side * 0.5]);
  }
  return { body, head };
}

/** A child put together from toy blocks: an arch for legs, a painted block in a batik pattern, a wooden ball and a roof for a hat. */
function balok(): Record<string, Part> {
  const beech: Look = { color: '#E2B87C', rough: 0.6 };
  const indigo: Look = { color: '#2C4A86', rough: 0.55 };
  const gold: Look = { color: '#E8B23A', rough: 0.5 };
  // The arch, as it is in every box of blocks.
  const outline = new Shape();
  outline.moveTo(-0.085, 0).lineTo(-0.085, 0.1).lineTo(0.085, 0.1).lineTo(0.085, 0).lineTo(0.036, 0);
  outline.absarc(0, 0, 0.036, 0, Math.PI, false);
  const arch = flat(new ExtrudeGeometry(outline, { depth: 0.1, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -0.05));
  const body = new Part()
    .add(arch, PANDAN)
    .add(block(0.155, 0.13, 0.1, 0.012), indigo, [0, 0.1, 0])
    .add(block(0.16, 0.018, 0.105, 0.004), gold, [0, 0.1, 0]);
  // Kawung: four petals around a point, on both sides.
  for (const side of [0, Math.PI])
    for (const [x, y] of [[-0.045, 0.172], [0, 0.172], [0.045, 0.172], [-0.0225, 0.142], [0.0225, 0.142], [-0.0225, 0.205], [0.0225, 0.205]] as const)
      for (let i = 0; i < 4; i++)
        body.add(new CircleGeometry(0.0075, 5).scale(1.35, 0.7, 1).translate(0.0095, 0, 0).rotateZ(Math.PI / 4 + (i * Math.PI) / 2).translate(x, y, 0.0512), gold, [0, 0, 0], [0, side, 0]);
  for (const side of [-1, 1]) {
    body.add(drum(0.017, 0.017, 0.085, 9).translate(0, -0.085, 0), beech, [side * 0.09, 0.215, 0], [0, 0, side * 0.42]);
    body.add(ball(0.023, 0.023, 0.023, 8), SAMBAL, [side * 0.128, 0.13, 0]);
  }
  const head = new Part('paint', [0, 0.235, 0])
    .add(drum(0.022, 0.022, 0.02, 9), beech, [0, 0.228, 0])
    .add(ball(0.066, 0.062, 0.062, 14), beech, [0, 0.302, 0])
    .add(hip(0.18, 0.15, 0.085, 0.04), SAMBAL, [0, 0.344, 0])
    .add(block(0.184, 0.012, 0.154, 0.004), gold, [0, 0.337, 0])
    .add(ball(0.0075, 0.007, 0.006, 6), SAMBAL, [0, 0.294, 0.063])
    .add(new TorusGeometry(0.02, 0.0028, 4, 8, Math.PI * 0.8).rotateZ(Math.PI * 1.1), INK, [0, 0.289, 0.0575], [0.2, 0, 0]);
  for (const side of [-1, 1]) head.add(ball(0.0085, 0.011, 0.005, 7), INK, [side * 0.024, 0.308, 0.0575]).add(ball(0.011, 0.007, 0.004, 6), { color: '#E58A6A' }, [side * 0.039, 0.288, 0.0495]);
  return { body, head };
}

/** A tin for kerupuk that learned to walk: the window shows what is left, the lid is its head, and bottle caps are its feet. */
function robot(): Record<string, Part> {
  const tin: Look = { color: '#C9402B', rough: 0.35 };
  const cracker: Look = { color: '#F2DDB0', rough: 0.9 };
  const body = new Part()
    .add(drum(0.088, 0.088, 0.16, 18), tin, [0, 0.07, 0])
    .add(drum(0.093, 0.093, 0.016, 18), LAMP, [0, 0.066, 0])
    .add(drum(0.093, 0.093, 0.016, 18), LAMP, [0, 0.218, 0])
    .add(drum(0.05, 0.05, 0.02, 16).rotateX(Math.PI / 2), STEEL, [0, 0.15, 0.072])
    .add(drum(0.041, 0.041, 0.012, 16).rotateX(Math.PI / 2), glass(0.45), [0, 0.15, 0.085]);
  for (const [x, y] of [[-0.016, 0.135], [0.017, 0.14], [0.001, 0.164]] as const) body.add(new TorusGeometry(0.012, 0.0055, 4, 8), cracker, [x, y, 0.099]);
  for (const side of [-1, 1]) {
    body.add(drum(0.011, 0.011, 0.055, 7), STEEL, [side * 0.04, 0.018, 0]).add(drum(0.03, 0.036, 0.02, 10), COBALT, [side * 0.04, 0, 0.012]);
    body.add(along([[side * 0.082, 0.19, 0, 0.011], [side * 0.125, 0.185, 0.004, 0.011], [side * 0.138, 0.14, 0.02, 0.011], [side * 0.128, 0.11, 0.045, 0.011]], 8, 6), STEEL);
    body.add(new TorusGeometry(0.018, 0.007, 5, 9, Math.PI * 1.45).rotateZ(Math.PI * 0.78), LAMP, [side * 0.126, 0.096, 0.056]);
  }
  const head = new Part('paint', [0, 0.235, 0])
    .add(drum(0.03, 0.03, 0.022, 10), STEEL, [0, 0.232, 0])
    .add(drum(0.07, 0.08, 0.075, 16), ENAMEL, [0, 0.252, 0])
    .add(new SphereGeometry(0.07, 16, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 1), tin, [0, 0.327, 0])
    .add(drum(0.004, 0.004, 0.045, 5), STEEL, [0, 0.362, 0])
    .add(ball(0.013, 0.013, 0.013, 8), { ...LAMP, window: 1 }, [0, 0.412, 0])
    .add(block(0.05, 0.008, 0.01, 0.003), INK, [0, 0.265, 0.075]);
  for (const side of [-1, 1]) {
    head.add(drum(0.021, 0.021, 0.014, 12).rotateX(Math.PI / 2), STEEL, [side * 0.028, 0.3, 0.064]).add(drum(0.015, 0.015, 0.006, 10).rotateX(Math.PI / 2), { color: '#FFE6A3', window: 0.9 }, [side * 0.028, 0.3, 0.077]);
    head.add(ball(0.0065, 0.0065, 0.004, 6), INK, [side * 0.026, 0.3, 0.084]);
    head.add(drum(0.014, 0.014, 0.014, 8).rotateZ(Math.PI / 2), LAMP, [side * 0.085 + 0.007, 0.29, 0]);
  }
  return { body, head };
}

/** The orange cat of every warung, who owns the place. */
function kucing(): Record<string, Part> {
  const fur: Look = { color: '#E88B2E', rough: 0.85 };
  const stripe: Look = { color: '#B95F16', rough: 0.85 };
  const white: Look = { color: '#FBF3E4', rough: 0.85 };
  const body = new Part()
    .add(ball(0.078, 0.095, 0.083, 11), fur, [0, 0.095, -0.025])
    .add(ball(0.05, 0.07, 0.036, 8), white, [0, 0.108, 0.036])
    .add(along([[0.03, 0.03, -0.09, 0.014], [0.1, 0.022, -0.085, 0.017], [0.128, 0.022, -0.01, 0.017], [0.095, 0.022, 0.06, 0.016]], 9, 6), fur)
    .add(ball(0.019, 0.018, 0.024, 7), white, [0.09, 0.022, 0.068]);
  for (const side of [-1, 1]) {
    body.add(drum(0.018, 0.02, 0.1, 8), fur, [side * 0.03, 0, 0.046]).add(ball(0.022, 0.014, 0.028, 7), white, [side * 0.03, 0.013, 0.058]);
    body.add(ball(0.03, 0.045, 0.05, 7), fur, [side * 0.062, 0.045, -0.01]);
    for (const y of [0.1, 0.135]) body.add(ball(0.006, 0.008, 0.045, 6), stripe, [side * 0.0745, y, -0.035]);
  }
  const head = new Part('paint', [0, 0.19, 0])
    .add(ball(0.074, 0.062, 0.062, 12), fur, [0, 0.24, 0.018])
    .add(ball(0.032, 0.021, 0.02, 9), white, [0, 0.221, 0.07])
    .add(ball(0.0075, 0.005, 0.005, 6), { color: '#D8617A' }, [0, 0.233, 0.0885]);
  for (const x of [-0.019, 0, 0.019]) head.add(ball(0.0055, 0.007, 0.028, 6), stripe, [x, 0.295 - Math.abs(x) * 0.12, 0.022]);
  for (const side of [-1, 1]) {
    head.add(new ConeGeometry(0.027, 0.05, 4), fur, [side * 0.045, 0.304, 0.01], [0, Math.PI / 4, -side * 0.25]).add(new ConeGeometry(0.015, 0.032, 4), { color: '#E9A08F' }, [side * 0.044, 0.301, 0.0215], [0.1, Math.PI / 4, -side * 0.25]);
    // Looks as if you owed rent.
    head.add(ball(0.0145, 0.013, 0.007, 8), { color: '#BFD45A', rough: 0.3 }, [side * 0.03, 0.25, 0.071]).add(ball(0.005, 0.011, 0.004, 6), INK, [side * 0.029, 0.25, 0.0775]);
    head.add(ball(0.0175, 0.0065, 0.009, 7), fur, [side * 0.03, 0.2615, 0.0715], [0, 0, side * 0.22]);
    for (const y of [0.217, 0.227]) head.add(slat(0.045, 0.0018, 0.0018), white, [side * 0.052, y, 0.075], [0, side * 0.35, side * (y - 0.222) * 20]);
  }
  return { body, head };
}

/** Long arms, a fringe of red hair, and the wide cheeks of a grown male. */
function orangutan(): Record<string, Part> {
  const hair: Look = { color: '#B4521C', rough: 0.95 };
  const light: Look = { color: '#D0702E', rough: 0.95 };
  const skin: Look = { color: '#5B4138', rough: 0.8 };
  const body = new Part().add(ball(0.09, 0.1, 0.078, 12), hair, [0, 0.1, -0.015]).add(ball(0.058, 0.065, 0.035, 9), light, [0, 0.108, 0.04]);
  for (const side of [-1, 1]) {
    body.add(along([[side * 0.065, 0.185, 0, 0.03], [side * 0.13, 0.155, 0.01, 0.031], [side * 0.145, 0.08, 0.035, 0.028], [side * 0.125, 0.025, 0.06, 0.02]], 8, 7), hair);
    body.add(ball(0.023, 0.016, 0.03, 7), skin, [side * 0.122, 0.015, 0.072]);
    body.add(ball(0.036, 0.035, 0.052, 8), hair, [side * 0.05, 0.035, 0.035]).add(ball(0.022, 0.014, 0.034, 7), skin, [side * 0.054, 0.014, 0.08]);
  }
  const head = new Part('paint', [0, 0.205, 0.01])
    .add(ball(0.062, 0.062, 0.056, 12), hair, [0, 0.262, 0.01])
    .add(ball(0.07, 0.05, 0.016, 12), skin, [0, 0.253, 0.051])
    .add(ball(0.036, 0.028, 0.026, 10), { color: '#8A675A', rough: 0.8 }, [0, 0.232, 0.071])
    .add(ball(0.02, 0.003, 0.004, 6), INK, [0, 0.226, 0.0965])
    .add(ball(0.03, 0.03, 0.02, 8), light, [0, 0.196, 0.05]);
  for (let i = 0; i < 5; i++) head.add(new ConeGeometry(0.013, 0.045, 5), i % 2 ? light : hair, [(i - 2) * 0.017, 0.326 - Math.abs(i - 2) * 0.006, 0.014], [0.25, 0, -(i - 2) * 0.28]);
  for (const side of [-1, 1]) {
    head.add(ball(0.011, 0.01, 0.006, 7), ENAMEL, [side * 0.021, 0.269, 0.0655]).add(ball(0.0065, 0.0075, 0.005, 6), INK, [side * 0.02, 0.269, 0.07]);
    head.add(ball(0.003, 0.004, 0.003, 5), INK, [side * 0.007, 0.245, 0.0945]);
  }
  return { body, head };
}

/** The rhino of Java, with one horn and a hide that looks like armour. */
function badak(): Record<string, Part> {
  const hide: Look = { color: '#8B9199', rough: 0.9 };
  const fold: Look = { color: '#717780', rough: 0.9 };
  const horn: Look = { color: '#EFE6D2', rough: 0.5 };
  const body = new Part()
    .add(ball(0.095, 0.085, 0.145, 12), hide, [0, 0.155, -0.035])
    .add(ball(0.1, 0.09, 0.05, 11), fold, [0, 0.16, 0.035])
    .add(ball(0.099, 0.089, 0.05, 11), fold, [0, 0.157, -0.105])
    .add(ball(0.101, 0.086, 0.062, 11), hide, [0, 0.16, -0.035])
    .add(drum(0.004, 0.007, 0.06, 5).translate(0, -0.06, 0), fold, [0, 0.17, -0.178], [0.35, 0, 0]);
  for (const x of [-0.055, 0.055])
    for (const z of [-0.115, 0.045]) {
      body.add(drum(0.032, 0.028, 0.1, 7), hide, [x, 0, z]);
      for (const toe of [-1, 0, 1]) body.add(ball(0.009, 0.009, 0.007, 5), horn, [x + toe * 0.015, 0.009, z + 0.027 - Math.abs(toe) * 0.004]);
    }
  const head = new Part('paint', [0, 0.17, 0.07])
    .add(ball(0.06, 0.06, 0.06, 11), hide, [0, 0.172, 0.088])
    .add(ball(0.045, 0.042, 0.072, 11), hide, [0, 0.148, 0.15], [0.3, 0, 0])
    .add(ball(0.036, 0.026, 0.026, 9), fold, [0, 0.13, 0.2])
    .add(new ConeGeometry(0.019, 0.085, 8), horn, [0, 0.212, 0.196], [-0.3, 0, 0]);
  for (const side of [-1, 1]) {
    head.add(ball(0.016, 0.03, 0.009, 7), fold, [side * 0.045, 0.236, 0.075], [0, 0, -side * 0.35]);
    head.add(ball(0.007, 0.009, 0.009, 6), INK, [side * 0.043, 0.177, 0.145]).add(ball(0.005, 0.005, 0.003, 5), INK, [side * 0.017, 0.138, 0.2235]);
  }
  return { body, head };
}

/** A sea turtle on its way to the beach. */
function penyu(): Record<string, Part> {
  const skin: Look = { color: '#7FB77A', rough: 0.7 };
  const spot: Look = { color: '#4E8A57', rough: 0.7 };
  const shell: Look = { color: '#8A5A2E', rough: 0.5 };
  const plate: Look = { color: '#B98240', rough: 0.45 };
  const body = new Part()
    .add(new SphereGeometry(1, 16, 7, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.13, 0.105, 0.155), shell, [0, 0.07, -0.01])
    .add(drum(1, 0.9, 0.022, 18).scale(0.138, 1, 0.163), plate, [0, 0.055, -0.01])
    .add(drum(0.85, 0.6, 0.058, 14).scale(0.13, 1, 0.155), { color: '#EBD9A4', rough: 0.7 }, [0, 0, -0.01])
    .add(new ConeGeometry(0.014, 0.05, 5).rotateX(-Math.PI / 2), skin, [0, 0.05, -0.185]);
  // Six-sided plates on the shell: one on top, six around it.
  const scute = (around: number, down: number, size: number) => {
    const [x, y, z] = [Math.sin(down) * Math.sin(around) * 0.13, Math.cos(down) * 0.105, Math.sin(down) * Math.cos(around) * 0.155];
    body.add(drum(size * 0.72, size, 0.008, 6), plate, [x, 0.066 + y, z - 0.01], [Math.cos(around) * down * 0.85, 0, -Math.sin(around) * down * 0.85]);
  };
  scute(0, 0, 0.042);
  for (let i = 0; i < 6; i++) scute((i / 6) * Math.PI * 2, 0.86, 0.036);
  for (const side of [-1, 1]) {
    body.add(ball(0.082, 0.012, 0.034, 9), skin, [side * 0.165, 0.04, 0.068], [0, side * 0.55, side * -0.2]).add(ball(0.045, 0.006, 0.016, 7), spot, [side * 0.17, 0.05, 0.068], [0, side * 0.55, side * -0.2]);
    body.add(ball(0.045, 0.011, 0.026, 8), skin, [side * 0.105, 0.032, -0.135], [0, side * -0.7, side * -0.15]);
  }
  const head = new Part('paint', [0, 0.085, 0.13])
    .add(along([[0, 0.07, 0.11, 0.02], [0, 0.088, 0.145, 0.029], [0, 0.118, 0.18, 0.029], [0, 0.13, 0.2, 0.02]], 6, 8), skin)
    .add(ball(0.045, 0.042, 0.05, 12), skin, [0, 0.142, 0.205])
    .add(ball(0.022, 0.006, 0.02, 7), spot, [0, 0.182, 0.2])
    .add(ball(0.023, 0.003, 0.005, 6), INK, [0, 0.129, 0.25]);
  for (const side of [-1, 1]) head.add(ball(0.012, 0.014, 0.01, 8), ENAMEL, [side * 0.031, 0.154, 0.2335]).add(ball(0.007, 0.0095, 0.006, 6), INK, [side * 0.033, 0.154, 0.2415]);
  return { body, head };
}

/** The ghost from the graveyard, wrapped in white and tied at both ends. It has always hopped. */
function pocong(): Record<string, Part> {
  const sheetWhite: Look = { color: '#F4F1E8', rough: 0.9 };
  const shade: Look = { color: '#D9D4C6', rough: 0.9 };
  const rope: Look = { color: '#B99A63', rough: 0.9 };
  const turned = (points: [number, number][]) => new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), 14);
  const body = new Part()
    .add(turned([[0, 0], [0.062, 0], [0.07, 0.014], [0.05, 0.036], [0.066, 0.06], [0.086, 0.12], [0.092, 0.18], [0.08, 0.235], [0, 0.24]]), sheetWhite)
    .add(new TorusGeometry(0.052, 0.008, 4, 12).rotateX(Math.PI / 2), rope, [0, 0.037, 0])
    .add(new TorusGeometry(0.088, 0.007, 4, 14).rotateX(Math.PI / 2), rope, [0, 0.14, 0]);
  // Folds of the cloth, wound upwards.
  for (let i = 0; i < 4; i++) body.add(new TorusGeometry(0.086 - Math.abs(i - 2) * 0.004, 0.004, 3, 10, Math.PI * 1.1).rotateX(Math.PI / 2), shade, [0, 0.108 + i * 0.03, 0], [0.16, i * 1.9, 0.1]);
  const head = new Part('paint', [0, 0.235, 0])
    .add(turned([[0, 0.222], [0.07, 0.226], [0.082, 0.262], [0.08, 0.305], [0.056, 0.345], [0.021, 0.368], [0.024, 0.385], [0.045, 0.418], [0.03, 0.424], [0, 0.404]]), sheetWhite)
    .add(new TorusGeometry(0.023, 0.0075, 5, 12).rotateX(Math.PI / 2), rope, [0, 0.371, 0])
    .add(ball(0.056, 0.05, 0.02, 12), { color: '#B9C7A2', rough: 0.8 }, [0, 0.288, 0.066])
    .add(ball(0.0125, 0.014, 0.005, 8), INK, [0, 0.262, 0.0835]);
  for (const side of [-1, 1]) {
    head.add(ball(0.0155, 0.018, 0.007, 8), INK, [side * 0.022, 0.296, 0.0815]).add(ball(0.0045, 0.005, 0.003, 5), ENAMEL, [side * 0.022 + 0.004, 0.302, 0.0885]);
    head.add(ball(0.009, 0.006, 0.004, 6), { color: '#DE8F86' }, [side * 0.038, 0.273, 0.079]);
  }
  return { body, head };
}

/** `sway`: boats and carts rock while waiting. `spin`: wheels roll in a hop; heads nod instead. */
function clips({ sway = 0, spin = false }): NonNullable<Model['clips']> {
  const nod = (angle: number, seconds: number): Turns => [[0, 0, 0, 0], [seconds / 2, angle, 0, 0], [seconds, 0, 0, 0]];
  const lap = Math.PI * 2;
  const roll: Turns = [[0, 0, 0, 0], [0.1, lap / 3, 0, 0], [0.2, (lap * 2) / 3, 0, 0], [0.3, lap, 0, 0]];
  return {
    idle: {
      body: { stretch: [[0, 1], [1.2, 1.025], [2.4, 1]], turn: [[0, 0, 0, 0], [0.6, 0, 0, sway], [1.8, 0, 0, -sway], [2.4, 0, 0, 0]] },
      rest: spin ? undefined : [[0, 0, 0, 0], [0.8, 0.08, 0.25, 0], [1.6, 0, -0.2, 0], [2.4, 0, 0, 0]],
    },
    hop: {
      body: {
        move: [[0, 0], [0.06, 0.09], [0.15, 0.17], [0.24, 0.09], [0.3, 0]],
        stretch: [[0, 0.86], [0.06, 1.1], [0.15, 1], [0.24, 1.08], [0.3, 0.86]],
        turn: [[0, 0, 0, 0], [0.08, -0.16, 0, 0], [0.22, 0.12, 0, 0], [0.3, 0, 0, 0]],
      },
      rest: spin ? roll : nod(0.3, 0.3),
    },
    cheer: {
      body: {
        move: [[0, 0], [0.2, 0.2], [0.4, 0], [0.6, 0.28], [0.95, 0], [1.4, 0]],
        stretch: [[0, 0.88], [0.15, 1.1], [0.4, 0.86], [0.55, 1.12], [0.95, 0.84], [1.15, 1.04], [1.4, 1]],
        turn: [[0, 0, 0, 0], [0.4, 0, 0, 0], [0.55, 0, lap / 4, 0], [0.68, 0, lap / 2, 0], [0.82, 0, (lap * 3) / 4, 0], [0.95, 0, lap, 0], [1.4, 0, lap, 0]],
      },
      rest: spin ? roll : nod(-0.35, 1.4),
    },
    slump: {
      body: { stretch: [[0, 1], [0.35, 1.05], [0.9, 0.84], [1.2, 0.88]], turn: [[0, 0, 0, 0], [0.35, -0.08, 0, 0], [0.9, 0.1, 0, spin ? 0.16 : 0.05], [1.2, 0.08, 0, spin ? 0.13 : 0.04]] },
      rest: spin ? undefined : [[0, 0, 0, 0], [0.4, -0.15, 0, 0], [1.2, 0.75, 0, 0]],
    },
  };
}

const token = (parts: Record<string, Part>, moves: Parameters<typeof clips>[0]): Model => ({ stage: 'tokens', maxTriangles: 1800, parts, clips: clips(moves) });

// ---------------------------------------------------------------- Plaza

/** The Plaza has units of its own, in which the physics works. Here everything is in tiles. */
const u = (units: number) => units / PLAZA_UNITS;

/** The square itself: grass with paved paths, a ring around the tree. The top of the paving is at 0.06. */
function alun(): Part {
  const [paving, seam]: [Look, Look] = [{ color: '#D8CBB0', rough: 0.9 }, { color: '#B5694A', rough: 0.9 }];
  const part = new Part().add(block(8.5, 0.06, 8.5, 0.02), paving);
  const [inner, outer] = [0.42, 3.62];
  const lawn = outer - inner;
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      const middle: Vec3 = [(x * (inner + outer)) / 2, 0.058, (z * (inner + outer)) / 2];
      part.add(slat(lawn + 0.07, 0.004, lawn + 0.07), STONE, middle);
      part.add(slat(lawn, 0.007, lawn), { color: '#6C9A4E', rough: 0.95 }, middle);
      // Mown in stripes.
      for (let i = 0; i < 4; i++) part.add(slat(lawn / 8, 0.0085, lawn), { color: '#7BA858', rough: 0.95 }, [middle[0] + (i - 1.5) * (lawn / 4), 0.058, middle[2]]);
      // Flowers in the outer corners, too low to be in anyone's way.
      for (let i = 0; i < 7; i++) {
        const [a, r] = [i * 2.4, 0.05 + i * 0.03];
        const at: Vec3 = [x * (3.3 + Math.cos(a) * r), 0.062, z * (3.3 + Math.sin(a) * r)];
        part.add(new ConeGeometry(0.035, 0.03, 5).translate(0, 0.015, 0), PANDAN, at).add(new SphereGeometry(0.014, 5, 3), [LAMP, SAMBAL, ENAMEL][i % 3]!, [at[0], 0.098, at[2]]);
      }
    }
  const tree: Vec3 = [u(TREE.x), 0.058, u(TREE.z)];
  part.add(drum(1.08, 1.08, 0.0115, 40), seam, tree).add(drum(1.03, 1.03, 0.013, 40), paving, tree);
  // Red tiles, corner to corner, along both paths.
  for (let i = -9; i <= 9; i++) {
    const at = i * 0.4;
    const tile = () => slat(0.17, 0.004, 0.17);
    if (Math.abs(at - tree[2]) > 1.2) part.add(tile(), seam, [0, 0.058, at], [0, Math.PI / 4, 0]);
    if (Math.abs(at) > 0.95) part.add(tile(), seam, [at, 0.058, 0], [0, Math.PI / 4, 0]);
  }
  return part;
}

/** One of twelve pieces of a side, with the post at its left end. The inside of the fence is at z = 0. */
function fence(): Part {
  const long = u(2);
  const part = new Part()
    .add(slat(long, 0.09, 0.07), WALL)
    .add(slat(long, 0.02, 0.09), STONE, [0, 0.09, 0])
    .add(slat(long, 0.022, 0.018), ENAMEL, [0, 0.29, 0])
    .add(block(0.09, 0.4, 0.09, 0.01), ENAMEL, [-long / 2, 0, 0])
    .add(hip(0.12, 0.12, 0.06, 0.1), SAMBAL, [-long / 2, 0.4, 0]);
  for (let i = 1; i <= 6; i++) part.add(slat(0.03, 0.23, 0.014), i % 2 ? ENAMEL : PANDAN, [-long / 2 + (i * long) / 7, 0.11, 0]);
  return part;
}

/** A banyan: a trunk of many strands, roots that hang from the branches, a wide crown, and a wall to sit on around it. */
function banyan(): Part {
  const bark: Look = { color: '#7C6248', rough: 0.95 };
  const root: Look = { color: '#9A7F60', rough: 0.95 };
  const part = new Part()
    .add(drum(u(TREE.planter), u(TREE.planter), u(TREE.wall) - 0.02, 28), WALL)
    .add(drum(u(TREE.planter) + 0.02, u(TREE.planter) + 0.02, 0.025, 28), STONE, [0, u(TREE.wall) - 0.025, 0])
    .add(drum(u(TREE.planter) - 0.09, u(TREE.planter) - 0.09, 0.006, 24), { color: '#5C4632', rough: 1 }, [0, u(TREE.wall), 0])
    .add(drum(0.13, 0.2, 1.25, 9), bark, [0, 0.12, 0]);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + (i % 2) * 0.2;
    const [x, z] = [Math.cos(a), Math.sin(a)];
    // Strands grown together around the trunk, wider at the foot.
    part.add(drum(0.035, 0.06 + (i % 3) * 0.012, 1.2, 6), i % 3 ? bark : root, [x * 0.19, 0.12, z * 0.19], [z * -0.09, 0, x * 0.09]);
    // Branches up into the crown.
    part.add(drum(0.025, 0.05, 0.75, 5), bark, [x * 0.1, 1.05, z * 0.1], [z * 0.75, 0, -x * 0.75]);
  }
  for (let i = 0; i < 14; i++) {
    const [a, r] = [i * 2.4, 0.3 + (i % 5) * 0.09];
    const long = 0.3 + ((i * 7) % 5) * 0.09;
    part.add(drum(0.011, 0.005, long, 4, true), root, [Math.cos(a) * r, 1.42 - long, Math.sin(a) * r]);
  }
  const greens: [Look, Look, Look] = [{ color: '#2F6B3A', rough: 0.95 }, { color: '#3F8145', rough: 0.95 }, { color: '#559A4E', rough: 0.95 }];
  const leaves = (x: number, y: number, z: number, size: number, tone: number) => part.add(flat(ball(size, size * 0.78, size, 9)), greens[tone as 0 | 1 | 2], [x, y, z], [0, x * 5 + z * 3, 0]);
  leaves(0, 1.85, 0, 0.62, 1);
  leaves(0.1, 2.2, -0.05, 0.45, 2);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    leaves(Math.cos(a) * 0.52, 1.5 + (i % 3) * 0.1, Math.sin(a) * 0.52, 0.4 - (i % 2) * 0.05, i % 2);
    if (i % 2) leaves(Math.cos(a + 0.4) * 0.36, 2.02, Math.sin(a + 0.4) * 0.36, 0.33, 2);
  }
  return part;
}

/** A food cart: a painted cabinet with a glass case, a pot, a striped awning and a lamp for the evening. */
function stall(): Part {
  const [w, h, d] = [u(CART.width), u(CART.height), u(CART.depth)];
  const part = new Part()
    .add(block(w * 0.92, 0.25, d * 0.8, 0.015), ACCENT, [0, 0.1, 0])
    .add(block(w, 0.025, d * 0.94, 0.008), ENAMEL, [0, 0.35, 0])
    .add(block(w * 0.42, 0.2, d * 0.62, 0.008), glass(0.9), [-w * 0.2, 0.375, 0])
    .add(block(w * 0.44, 0.018, d * 0.66, 0.005), TIMBER, [-w * 0.2, 0.575, 0])
    .add(drum(0.085, 0.075, 0.09, 14), STEEL, [w * 0.2, 0.375, 0])
    .add(ball(0.085, 0.03, 0.085, 12), STEEL, [w * 0.2, 0.465, 0])
    .add(ball(0.014, 0.014, 0.014, 6), INK, [w * 0.2, 0.5, 0])
    .add(ball(0.03, 0.03, 0.03, 8), { ...LAMP, window: 1 }, [w * 0.04, h - 0.13, d * 0.3])
    .add(block(w, 0.03, d, 0.01), ENAMEL, [0, h - 0.03, 0]);
  for (const side of [-1, 1]) {
    // The name board: a stroke of paint for a word, because nobody could read it.
    part.add(panel(w * 0.56, 0.11), ENAMEL, [w * 0.12, 0.17, side * d * 0.4], [0, side > 0 ? 0 : Math.PI, 0]);
    for (let i = 0; i < 3; i++) part.add(panel(w * 0.12, 0.03, 0.004), INK, [w * (0.12 + side * (i - 1) * 0.15), 0.21, side * (d * 0.4 + 0.008)], [0, side > 0 ? 0 : Math.PI, 0]);
    for (const end of [-1, 1]) part.add(slat(0.018, h - 0.4, 0.018), TIMBER, [end * w * 0.45, 0.375, side * d * 0.4]);
    for (let i = 0; i < 8; i++) part.add(slat(w / 8, 0.07, 0.01), i % 2 ? ACCENT : ENAMEL, [(i - 3.5) * (w / 8), h - 0.09, side * (d / 2 - 0.005)]);
    part.add(new TorusGeometry(0.105, 0.013, 5, 18), TYRE, [w * 0.22, 0.118, side * d * 0.43]);
    for (let i = 0; i < 3; i++) part.add(slat(0.01, 0.2, 0.008).translate(0, -0.1, 0), STEEL, [w * 0.22, 0.118, side * d * 0.43], [0, 0, (i * Math.PI) / 3]);
    part.add(slat(0.03, 0.1, 0.03), TIMBER, [-w * 0.36, 0, side * d * 0.32]);
  }
  return part;
}

/** Boards in a frame, the same from every side, because it turns over. */
function crate(): Part {
  const side = u(CRATE);
  const beam = 0.045;
  const [board, frame]: [Look, Look] = [{ color: '#B98A56', rough: 0.85 }, { color: '#8E6237', rough: 0.85 }];
  const part = new Part().add(slat(side - 0.03, side - 0.03, side - 0.03), board, [0, 0.015 - side / 2, 0]);
  const edge = (side - beam) / 2;
  for (const axis of [0, 1, 2] as const) {
    const turn: Vec3 = axis === 0 ? [0, 0, Math.PI / 2] : axis === 1 ? [0, 0, 0] : [Math.PI / 2, 0, 0];
    for (const a of [-edge, edge]) for (const b of [-edge, edge]) part.add(slat(beam, side, beam).translate(0, -side / 2, 0), frame, axis === 0 ? [0, a, b] : axis === 1 ? [a, 0, b] : [a, b, 0], turn);
  }
  const brace = () => slat(0.035, side * 1.2, 0.012).translate(0, -side * 0.6, 0).rotateZ(Math.PI / 4).translate(0, 0, side / 2 - 0.012);
  for (let i = 0; i < 4; i++) part.add(brace(), frame, [0, 0, 0], [0, (i * Math.PI) / 2, 0]);
  for (const up of [-1, 1]) part.add(brace(), frame, [0, 0, 0], [(up * Math.PI) / 2, 0, 0]);
  return part;
}

/** A small stage with a ramp up from the left. */
function ramp(): Part {
  const [from, to, end] = [RAMP.from, RAMP.to, PLATFORM.x + PLATFORM.width / 2].map(u) as Vec3;
  const middle = (from + end) / 2;
  const [high, deep] = [u(PLATFORM.height), u(PLATFORM.depth)];
  const outline = new Shape([[from, 0], [end, 0], [end, high], [to, high]].map(([x, y]) => new Vector2(x! - middle, y!)));
  const lean = Math.atan2(high, to - from);
  const part = new Part().add(flat(new ExtrudeGeometry(outline, { depth: deep, bevelEnabled: false }).translate(0, 0, -deep / 2)), WALL);
  part.add(slat(end - to - 0.05, 0.008, deep - 0.05), { color: '#B5694A', rough: 0.85 }, [(to + end) / 2 - middle, high, 0]);
  // Strips to keep a foothold, and a red and white edge like that of a pavement.
  for (let i = 1; i <= 9; i++) {
    const share = i / 10;
    part.add(slat(0.03, 0.007, deep - 0.12), TIMBER, [from + (to - from) * share - middle, high * share, 0], [0, 0, lean]);
  }
  for (const side of [-1, 1]) for (let i = 0; i < 6; i++) part.add(slat((end - to) / 6, 0.06, 0.012), i % 2 ? SAMBAL : ENAMEL, [to + ((i + 0.5) * (end - to)) / 6 - middle, high - 0.07, side * (deep / 2)]);
  for (let i = 0; i < 6; i++) part.add(slat(0.012, 0.06, deep / 6), i % 2 ? SAMBAL : ENAMEL, [end - middle, high - 0.07, (i - 2.5) * (deep / 6)]);
  return part;
}

export const MODELS: Record<string, Model> = {
  plate: { stage: 'board', maxTriangles: 450, parts: { plate: plate() } },
  board: {
    stage: 'board',
    maxTriangles: 100,
    parts: {
      tray: new Part().add(block(10.3, 0.16, 10.3, 0.05), { color: '#5A3420', rough: 0.5 }),
      sea: new Part('water').add(block(7.85, 0.09, 7.85, 0.03), { color: '#2B8296', rough: 0.4 }, [0, 0.145, 0]),
    },
  },
  islands: { stage: 'board', maxTriangles: 1500, parts: { islands: islands() } },
  palm: { stage: 'board', maxTriangles: 60, parts: { palm: palm() } },
  dish: { stage: 'board', maxTriangles: 800, parts: dish() },
  flag: { stage: 'board', maxTriangles: 120, parts: { flag: flag() } },
  warung: { stage: 'buildings', maxTriangles: 1500, parts: { warung: warung() } },
  ruko: { stage: 'buildings', maxTriangles: 1500, parts: { ruko: ruko() } },
  pasar: { stage: 'buildings', maxTriangles: 1500, parts: { pasar: pasar() } },
  mal: { stage: 'buildings', maxTriangles: 1800, parts: { mal: mal() } },
  rumah1: { stage: 'buildings', maxTriangles: 300, parts: { rumah1: rumah(1) } },
  rumah2: { stage: 'buildings', maxTriangles: 600, parts: { rumah2: rumah(2) } },
  rumah3: { stage: 'buildings', maxTriangles: 900, parts: { rumah3: rumah(3) } },
  rumah4: { stage: 'buildings', maxTriangles: 1200, parts: { rumah4: rumah(4) } },
  hotel: { stage: 'buildings', maxTriangles: 1500, parts: { hotel: hotel() } },
  landmark: { stage: 'buildings', maxTriangles: 1800, parts: { landmark: landmark() } },
  die: { stage: 'tokens', maxTriangles: 320, parts: { die: die() }, centred: true },
  coin: { stage: 'tokens', maxTriangles: 300, parts: { coin: coin() } },
  becak: token(becak(), { sway: 0.015, spin: true }),
  pinisi: token(pinisi(), { sway: 0.05, spin: true }),
  angkot: token(angkot(), { sway: 0.012, spin: true }),
  gerobak: token(gerobak(), { sway: 0.012, spin: true }),
  ayam: token(ayam(), {}),
  kancil: token(kancil(), {}),
  ondel: token(ondel(), {}),
  komodo: token(komodo(), {}),
  kapibara: token(kapibara(), {}),
  balok: token(balok(), {}),
  robot: token(robot(), {}),
  kucing: token(kucing(), {}),
  orangutan: token(orangutan(), {}),
  badak: token(badak(), {}),
  penyu: token(penyu(), {}),
  pocong: token(pocong(), {}),
  market: { stage: 'surroundings', maxTriangles: 700, parts: { market: market() } },
  lantern: { stage: 'surroundings', maxTriangles: 200, parts: { lantern: lantern() } },
  coffee: { stage: 'surroundings', maxTriangles: 2000, parts: coffee() },
  jar: { stage: 'surroundings', maxTriangles: 4500, parts: jar() },
  alun: { stage: 'plaza', maxTriangles: 2200, parts: { alun: alun() } },
  fence: { stage: 'plaza', maxTriangles: 200, parts: { fence: fence() } },
  banyan: { stage: 'plaza', maxTriangles: 3000, parts: { banyan: banyan() } },
  stall: { stage: 'plaza', maxTriangles: 1500, parts: { stall: stall() } },
  crate: { stage: 'plaza', maxTriangles: 300, parts: { crate: crate() }, centred: true },
  ramp: { stage: 'plaza', maxTriangles: 500, parts: { ramp: ramp() } },
};
