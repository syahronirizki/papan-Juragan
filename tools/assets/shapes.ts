// Building blocks for the models: shapes with an origin on the ground, painted per vertex so that one material serves all.
import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, Euler, Matrix4, Quaternion, Vector3 } from 'three';

export type Vec3 = [number, number, number];

/** Which shared material the game uses: see apps/web/src/scene/materials.ts. */
export type Kind = 'paint' | 'gloss' | 'glass' | 'water' | 'enamel';

export interface Look {
  color: string;
  rough?: number;
  /** 1 takes the colour of the instance (region or owner) instead of `color`. */
  accent?: number;
  /** How strongly it glows, more and more as the evening goes on. */
  window?: number;
  /** The same for the lanterns of the night market, which come on all at once. */
  lamp?: number;
}

/** One mesh under construction. */
export class Part {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly color: number[] = [];
  readonly surface: number[] = [];
  readonly uv: number[] = [];
  readonly index: number[] = [];
  readonly kind: Kind;
  /** Where the part turns, measured from the model's origin. */
  readonly pivot: Vec3;

  constructor(kind: Kind = 'paint', pivot: Vec3 = [0, 0, 0]) {
    this.kind = kind;
    this.pivot = pivot;
  }

  add(shape: BufferGeometry, look: Look, at: Vec3 = [0, 0, 0], turn: Vec3 = [0, 0, 0]): this {
    const place = new Matrix4().compose(
      new Vector3(...at).sub(new Vector3(...this.pivot)),
      new Quaternion().setFromEuler(new Euler(...turn)),
      new Vector3(1, 1, 1),
    );
    const { position, normal, uv } = shape.clone().applyMatrix4(place).attributes;
    const first = this.position.length / 3;
    const { r, g, b } = new Color(look.color); // linear, as glTF wants it
    for (let i = 0; i < position!.count; i++) {
      this.position.push(position!.getX(i), position!.getY(i), position!.getZ(i));
      this.normal.push(normal!.getX(i), normal!.getY(i), normal!.getZ(i));
      this.color.push(r, g, b);
      this.surface.push(look.rough ?? 0.75, look.accent ?? 0, look.window ?? 0, look.lamp ?? 0);
      this.uv.push(uv?.getX(i) ?? 0, uv?.getY(i) ?? 0);
    }
    const order = shape.index ? Array.from(shape.index.array) : Array.from({ length: position!.count }, (_, i) => i);
    for (const i of order) this.index.push(first + i);
    return this;
  }
}

function geometry(position: number[], normal: number[] | null, index: number[]): BufferGeometry {
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  shape.setIndex(index);
  if (normal) {
    shape.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
    return shape;
  }
  return flat(shape);
}

/** Hard edges everywhere. */
export function flat(shape: BufferGeometry): BufferGeometry {
  const loose = shape.index ? shape.toNonIndexed() : shape;
  loose.computeVertexNormals();
  return loose;
}

/** A box with softened edges in 44 triangles. */
export function block(w: number, h: number, d: number, bevel = 0.008): BufferGeometry {
  const half = [w / 2, h / 2, d / 2];
  const b = Math.min(bevel, w / 2.1, h / 2.1, d / 2.1);
  const position: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  const sign = (corner: number, axis: number) => (corner & (1 << axis) ? 1 : -1);
  for (let corner = 0; corner < 8; corner++)
    for (let face = 0; face < 3; face++)
      for (let axis = 0; axis < 3; axis++) {
        position.push(sign(corner, axis) * (half[axis]! - (axis === face ? 0 : b)));
        normal.push(axis === face ? sign(corner, axis) : 0);
      }
  const at = (i: number) => new Vector3().fromArray(position, i * 3);
  const triangle = (a: number, c: number, e: number) => {
    const [p, q, r] = [at(a), at(c), at(e)];
    const outward = q.clone().sub(p).cross(r.clone().sub(p)).dot(p) > 0;
    index.push(a, ...(outward ? [c, e] : [e, c]));
  };
  const quad = (a: number, c: number, e: number, g: number) => (triangle(a, c, e), triangle(c, e, g));
  for (let corner = 0; corner < 8; corner++) triangle(corner * 3, corner * 3 + 1, corner * 3 + 2);
  for (let axis = 0; axis < 3; axis++) {
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
    for (const side of [0, 1 << axis]) {
      const corners = [side, side | (1 << u), side | (1 << v), side | (1 << u) | (1 << v)].map((c) => c * 3 + axis);
      quad(corners[0]!, corners[1]!, corners[2]!, corners[3]!);
    }
    // The four edges that run along this axis.
    for (const around of [0, 1 << u, 1 << v, (1 << u) | (1 << v)]) {
      const [low, high] = [around * 3, (around | (1 << axis)) * 3];
      quad(low + u, low + v, high + u, high + v);
    }
  }
  return geometry(position, normal, index).translate(0, h / 2, 0);
}

/** A window or panel that stands `depth` off the wall at z = 0: front and four sides, no back. */
export function panel(w: number, h: number, depth = 0.008): BufferGeometry {
  const [x, y] = [w / 2, h];
  const i = Math.min(depth, w / 4, h / 4);
  const p = [-x, 0, 0, x, 0, 0, x, y, 0, -x, y, 0, i - x, i, depth, x - i, i, depth, x - i, y - i, depth, i - x, y - i, depth];
  return geometry(p, null, [4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
}

/** A four-sided roof; `top` is how much of the width is left at the ridge. */
export function hip(w: number, d: number, h: number, top = 0.25): BufferGeometry {
  const roof = new CylinderGeometry(top * Math.SQRT1_2, Math.SQRT1_2, h, 4, 1).rotateY(Math.PI / 4);
  return flat(roof.scale(w, 1, d).translate(0, h / 2, 0));
}

/** A round post or drum standing on the ground. */
export const drum = (top: number, bottom: number, h: number, sides = 12, open = false): BufferGeometry =>
  new CylinderGeometry(top, bottom, h, sides, 1, open).translate(0, h / 2, 0);

/** Skin over rings with the same number of points, closed at both ends. */
export function loft(rings: Vec3[][]): BufferGeometry {
  const n = rings[0]!.length;
  const index: number[] = [];
  for (let r = 0; r + 1 < rings.length; r++)
    for (let i = 0; i < n; i++) {
      const [a, b] = [r * n + i, r * n + ((i + 1) % n)];
      index.push(a, b, a + n, b, b + n, a + n);
    }
  const last = (rings.length - 1) * n;
  for (let i = 1; i + 1 < n; i++) index.push(0, i + 1, i, last, last + i, last + i + 1);
  // Turn the skin inside out if the rings ran the other way round: a closed shape has a positive volume.
  const at = (i: number) => new Vector3(...(rings.flat()[i]!));
  let volume = 0;
  for (let i = 0; i < index.length; i += 3) volume += at(index[i]!).dot(at(index[i + 1]!).cross(at(index[i + 2]!)));
  if (volume < 0) index.reverse();
  return geometry(rings.flat(2), null, index);
}

/** A thin sheet seen from both sides. */
export function sheet(points: Vec3[]): BufferGeometry {
  const index: number[] = [];
  const n = points.length;
  for (let i = 1; i + 1 < n; i++) index.push(0, i, i + 1, 0, i + 1, i);
  return geometry(points.flat(), null, index);
}
