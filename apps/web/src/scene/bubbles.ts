// What players say, in a bubble above their token. Drawn once on a small canvas, and always the same size on the screen.
import { CanvasTexture, MathUtils, Sprite, SpriteMaterial, SRGBColorSpace, Vector3, type Group, type PerspectiveCamera } from 'three';
import { PLAYER_COLORS } from '../colors.ts';
import { pop } from './motion.ts';

const [WIDTH, HEIGHT] = [448, 144];
/** The point under the bubble, in pixels of the canvas. */
const TIP = 26;
/** In seconds. */
const SHOWN = 2.6;
const POP = 0.22;

interface Bubble {
  sprite: Sprite;
  canvas: HTMLCanvasElement;
  texture: CanvasTexture;
  left: number;
  /** Where it points to, from -1 to 1 across the screen. */
  spot: Vector3;
  /** How many bubbles it stands on. */
  floor: number;
}

export class Bubbles {
  readonly #group: Group;
  readonly #calm: () => boolean;
  /** By seat. */
  readonly #bubbles: (Bubble | undefined)[] = [];

  constructor(group: Group, calm: () => boolean) {
    this.#group = group;
    this.#calm = calm;
  }

  say(seat: number, text: string): void {
    let bubble = this.#bubbles[seat];
    if (!bubble) {
      const canvas = Object.assign(document.createElement('canvas'), { width: WIDTH, height: HEIGHT });
      const texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      const sprite = new Sprite(new SpriteMaterial({ map: texture, depthTest: false, depthWrite: false, sizeAttenuation: false, fog: false, toneMapped: false }));
      sprite.center.set(0.5, 0);
      sprite.renderOrder = 10;
      this.#group.add(sprite);
      this.#bubbles[seat] = bubble = { sprite, canvas, texture, left: 0, spot: new Vector3(), floor: 0 };
    }
    draw(bubble.canvas, text, PLAYER_COLORS[seat]!);
    bubble.texture.needsUpdate = true;
    bubble.left = SHOWN;
  }

  /** `height` is that of the picture, in the pixels of the page. Says whether there is anything to see. */
  update(delta: number, places: (seat: number) => Vector3 | null, camera: PerspectiveCamera, height: number): boolean {
    let busy = false;
    for (let seat = 0; seat < this.#bubbles.length; seat++) {
      const bubble = this.#bubbles[seat];
      if (!bubble) continue;
      const { sprite } = bubble;
      bubble.left -= delta;
      const place = bubble.left > 0 ? places(seat) : null;
      sprite.visible = place !== null;
      if (!place) continue;
      busy = true;
      sprite.position.copy(place).y += 0.55;
      const wanted = MathUtils.clamp(height * 0.085, 46, 68);
      bubble.spot.copy(sprite.position).project(camera);
      bubble.floor = this.#floorOf(seat, (2 * wanted) / height, camera.aspect);
      sprite.center.y = -bubble.floor;
      const size = (2 * wanted) / (camera.projectionMatrix.elements[5]! * height);
      const grown = this.#calm() ? 1 : bubble.left > SHOWN - POP ? pop((SHOWN - bubble.left) / POP) : Math.min(bubble.left / POP, 1);
      sprite.scale.set((size * grown * WIDTH) / HEIGHT, size * grown, 1);
    }
    return busy;
  }

  /** Tokens often share a tile, so a bubble stands on top of those it would cover. */
  #floorOf(seat: number, tall: number, aspect: number): number {
    const { spot } = this.#bubbles[seat]!;
    const wide = ((tall * WIDTH) / HEIGHT / aspect) * 0.8; // few words fill the whole bubble
    let floor = 0;
    for (let i = 0; i < seat; i++) {
      const other = this.#bubbles[i];
      if (!other?.sprite.visible || Math.abs(other.spot.x - spot.x) >= wide) continue;
      if (Math.abs(other.spot.y + other.floor * tall - spot.y - floor * tall) < tall) floor = other.floor + 1;
    }
    return floor;
  }

  clear(): void {
    for (const bubble of this.#bubbles) if (bubble) bubble.left = 0;
  }

  dispose(): void {
    for (const bubble of this.#bubbles) {
      if (!bubble) continue;
      this.#group.remove(bubble.sprite);
      bubble.sprite.material.dispose();
      bubble.texture.dispose();
    }
    this.#bubbles.length = 0;
  }
}

function draw(canvas: HTMLCanvasElement, text: string, color: string): void {
  const pen = canvas.getContext('2d')!;
  pen.clearRect(0, 0, WIDTH, HEIGHT);
  pen.font = "64px 'Bagel Fat One', sans-serif";
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  const edge = 5;
  const width = Math.min(pen.measureText(text).width + 64, WIDTH - edge * 2);
  const [left, bottom, middle] = [(WIDTH - width) / 2, HEIGHT - TIP, WIDTH / 2];
  pen.beginPath();
  pen.roundRect(left, edge, width, bottom - edge, 34);
  pen.moveTo(middle - 18, bottom);
  pen.lineTo(middle, HEIGHT - edge);
  pen.lineTo(middle + 18, bottom);
  pen.lineWidth = edge * 2;
  pen.lineJoin = 'round';
  pen.strokeStyle = color;
  pen.stroke();
  pen.fillStyle = '#F3F7F5';
  pen.fill();
  pen.fillStyle = '#1B2350';
  pen.fillText(text, middle, edge + (bottom - edge) / 2 + 3, width - 32);
}
