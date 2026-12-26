// The total of a throw. It jumps out of the dish in a puff of smoke, and is always the same size on the screen.
import { CanvasTexture, Group, MathUtils, Sprite, SpriteMaterial, SRGBColorSpace, Vector3, type PerspectiveCamera } from 'three';
import { LAMP } from '../colors.ts';
import { DISH } from './layout.ts';
import { pop, smooth } from './motion.ts';

const [WIDTH, HEIGHT] = [512, 320];
const CLOUD = 128;
const CLOUDS = 9;
/** Parts of the time: to jump out, to shrink at the end, and until the smoke is gone. */
const JUMP = 0.28;
const LEAVE = 0.12;
const SMOKE = 0.75;

/** Over everything, and the same size however far away it is. */
function flat(canvas: HTMLCanvasElement): SpriteMaterial {
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  return new SpriteMaterial({ map, depthTest: false, depthWrite: false, sizeAttenuation: false, fog: false, toneMapped: false });
}

export class Total {
  readonly #group: Group;
  readonly #calm: () => boolean;
  readonly #canvas = Object.assign(document.createElement('canvas'), { width: WIDTH, height: HEIGHT });
  readonly #number = new Sprite(flat(this.#canvas));
  readonly #smoke = new Group();
  readonly #cloud = flat(cloud());
  /** Where on the screen it jumped out. It stays there when the camera leaves with a token. */
  readonly #spot = new Vector3();
  #jumped = false;

  constructor(group: Group, calm: () => boolean) {
    this.#group = group;
    this.#calm = calm;
    this.#number.name = 'total';
    this.#number.renderOrder = 9;
    this.#smoke.name = 'smoke';
    for (let i = 0; i < CLOUDS; i++) this.#smoke.add(Object.assign(new Sprite(this.#cloud), { renderOrder: 8 }));
    group.add(this.#number, this.#smoke);
    this.hide();
  }

  /** `word` stands below the number. */
  write(total: number, word: string): void {
    const pen = this.#canvas.getContext('2d')!;
    pen.clearRect(0, 0, WIDTH, HEIGHT);
    pen.textAlign = 'center';
    pen.lineJoin = 'round';
    pen.strokeStyle = '#1B2350';
    const line = (text: string, size: number, bottom: number, edge: number, color: string) => {
      pen.font = `${size}px 'Bagel Fat One', sans-serif`;
      pen.lineWidth = edge;
      pen.strokeText(text, WIDTH / 2, bottom);
      pen.fillStyle = color;
      pen.fillText(text, WIDTH / 2, bottom);
    };
    line(String(total), 220, 200, 34, LAMP);
    if (word) line(word, 76, 292, 22, '#F3F7F5');
    this.#number.material.map!.needsUpdate = true;
    this.#jumped = false;
  }

  /** `t` runs from 0 to 1. `height` is that of the picture, in the pixels of the page, and `free` the part that no panel covers. */
  show(t: number, camera: PerspectiveCamera, height: number, free: number): void {
    if (!this.#jumped) this.#spot.set(DISH.x, DISH.y, DISH.z).project(camera); // what the camera looks at during a throw
    this.#jumped = true;
    const calm = this.#calm();
    const out = calm ? 1 : Math.min(t / JUMP, 1);
    const tall = MathUtils.clamp(free * 0.3, 84, 180);
    const full = (2 * tall) / (camera.projectionMatrix.elements[5]! * height);
    const grown = calm ? 1 : Math.max(pop(out) * Math.min((1 - t) / LEAVE, 1), 0.01);
    // As far above the dish as there is room, to leave the dice in sight. In its own height.
    const lift = (Math.max(Math.min(height * 0.19, free / 2 - 8 - tall * 0.9), 0) / tall) * smooth(out);
    this.#number.center.set(0.5, 0.2 - lift / grown);
    this.#number.scale.set((full * grown * WIDTH) / HEIGHT, full * grown, 1);
    this.#number.visible = true;
    const age = t / SMOKE;
    this.#smoke.visible = !calm && age < 1;
    if (!this.#smoke.visible) return;
    this.#cloud.opacity = 1 - age * age;
    // Outwards at once and then ever slower, and growing while they fade.
    const far = 1 - (1 - age) ** 4;
    for (let i = 0; i < CLOUDS; i++) {
      const turn = i * 2.39996;
      const big = (0.55 + 0.4 * ((i * 0.37) % 1)) * (0.45 + 0.55 * far);
      const cloud = this.#smoke.children[i] as Sprite;
      cloud.scale.setScalar(full * big);
      cloud.center.set(0.5 - (Math.cos(turn) * 0.75 * far) / big, 0.5 - (Math.sin(turn) * 0.38 * far + 0.12 * age + 0.7 * lift) / big);
    }
  }

  /** For when the camera has moved in a frame: placed any earlier, it would always be one picture late. */
  stay(camera: PerspectiveCamera): void {
    if (!this.#number.visible) return;
    camera.updateMatrixWorld();
    this.#number.position.copy(this.#spot).unproject(camera);
    this.#smoke.position.copy(this.#number.position);
  }

  hide(): void {
    this.#number.visible = this.#smoke.visible = false;
  }

  dispose(): void {
    this.#group.remove(this.#number, this.#smoke);
    for (const material of [this.#number.material, this.#cloud]) {
      material.map!.dispose();
      material.dispose();
    }
  }
}

/** A ball of smoke: solid in the middle, soft at the edge, and a little darker below. */
function cloud(): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement('canvas'), { width: CLOUD, height: CLOUD });
  const pen = canvas.getContext('2d')!;
  const half = CLOUD / 2;
  const edge = pen.createRadialGradient(half, half, 0, half, half, half);
  edge.addColorStop(0.6, '#000');
  edge.addColorStop(1, 'transparent');
  pen.fillStyle = edge;
  pen.fillRect(0, 0, CLOUD, CLOUD);
  const light = pen.createLinearGradient(0, 0, 0, CLOUD);
  light.addColorStop(0.3, '#F3F7F5');
  light.addColorStop(1, '#A9B8C9');
  pen.globalCompositeOperation = 'source-in';
  pen.fillStyle = light;
  pen.fillRect(0, 0, CLOUD, CLOUD);
  return canvas;
}
