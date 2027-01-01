// What players say, in a bubble above their token. Drawn once on a small canvas, always the same size on the screen, and
// never out of sight: for a token beside the picture it is at the edge, on that side.
import { CanvasTexture, MathUtils, Sprite, SpriteMaterial, SRGBColorSpace, Vector3, type Group, type PerspectiveCamera } from 'three';
import { PLAYER_COLORS } from '../colors.ts';
import type { Box } from './area.ts';
import { pop } from './motion.ts';

// In pixels of the canvas.
/** Of a bubble with ready words. Everything else is in proportion to it. */
const HEIGHT = 144;
const EDGE = 5;
/** The point under the bubble. */
const TIP = 26;
const READY = { font: "64px 'Bagel Fat One', sans-serif", line: 77 };
const OWN = { font: "700 44px 'Plus Jakarta Sans Variable', sans-serif", line: 54 };
/** Of a line of own words. */
const WIDEST = 560;
/** In seconds. */
const SHOWN = 2.6;
const POP = 0.22;

interface Bubble {
  sprite: Sprite;
  canvas: HTMLCanvasElement;
  texture: CanvasTexture;
  /** How long it is shown, and how much of that is left. */
  time: number;
  left: number;
  /** Where the token is. */
  place: Vector3 | null;
  /** Where the point of the bubble is, from -1 to 1 across the screen. */
  spot: Vector3;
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

  /** `own` words may be long, and are written smaller. */
  say(seat: number, text: string, own: boolean): void {
    let bubble = this.#bubbles[seat];
    if (!bubble) {
      const canvas = document.createElement('canvas');
      const texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      const sprite = new Sprite(new SpriteMaterial({ map: texture, depthTest: false, depthWrite: false, sizeAttenuation: false, fog: false, toneMapped: false }));
      sprite.center.set(0.5, 0);
      sprite.renderOrder = 10;
      this.#group.add(sprite);
      this.#bubbles[seat] = bubble = { sprite, canvas, texture, time: 0, left: 0, place: null, spot: new Vector3() };
    }
    draw(bubble.canvas, text, PLAYER_COLORS[seat]!, own);
    bubble.texture.dispose(); // the next one has another size
    bubble.texture.needsUpdate = true;
    bubble.time = bubble.left = Math.max(SHOWN, 1.5 + text.length * 0.08);
  }

  /** Says whether there is anything to see. */
  update(delta: number, places: (seat: number) => Vector3 | null): boolean {
    let busy = false;
    for (let seat = 0; seat < this.#bubbles.length; seat++) {
      const bubble = this.#bubbles[seat];
      if (!bubble) continue;
      bubble.left -= delta;
      bubble.place = bubble.left > 0 ? places(seat) : null;
      bubble.sprite.visible = bubble.place !== null;
      if (bubble.place) busy = true;
    }
    return busy;
  }

  /** Once the camera stands where the picture is taken from. `area` is where no panel lies over it. All in the pixels of the page. */
  stay(camera: PerspectiveCamera, width: number, height: number, area: Box): void {
    for (let seat = 0; seat < this.#bubbles.length; seat++) {
      const bubble = this.#bubbles[seat];
      if (!bubble?.place) continue;
      camera.updateMatrixWorld();
      /** One pixel of the canvas on the page, and twice that in a picture from -1 to 1. */
      const unit = (2 * MathUtils.clamp(height * 0.085, 46, 68)) / HEIGHT;
      const wide = (bubble.canvas.width * unit) / width;
      const tall = (bubble.canvas.height * unit) / height;
      const { spot, sprite } = bubble;
      spot.copy(bubble.place).y += 0.55;
      spot.project(camera);
      if (spot.z > 1) spot.multiplyScalar(-1); // behind the camera, where everything is the wrong way round
      spot.x = MathUtils.clamp(spot.x, (2 * area.left) / width - 1 + wide / 2, (2 * area.right) / width - 1 - wide / 2);
      const highest = 1 - (2 * area.top) / height - tall;
      spot.y = MathUtils.clamp(spot.y, 1 - (2 * area.bottom) / height, highest);
      spot.z = 0.5;
      this.#stack(seat, wide, unit / height, highest);
      sprite.position.copy(spot).unproject(camera);
      const grown = this.#calm() ? 1 : bubble.left > bubble.time - POP ? pop((bubble.time - bubble.left) / POP) : Math.min(bubble.left / POP, 1);
      const { elements } = camera.projectionMatrix;
      sprite.scale.set((wide * grown) / elements[0]!, (tall * grown) / elements[5]!, 1);
    }
  }

  /** Tokens often share a tile, so a bubble stands on top of those it would cover, or hangs below where there is no room. */
  #stack(seat: number, wide: number, unit: number, highest: number): void {
    const { spot, canvas } = this.#bubbles[seat]!;
    for (let i = 0; i < seat; i++) {
      const other = this.#bubbles[i];
      if (!other?.sprite.visible || Math.abs(other.spot.x - spot.x) >= (wide * (1 + other.canvas.width / canvas.width)) / 2) continue;
      const top = other.spot.y + other.canvas.height * unit;
      const tall = canvas.height * unit;
      if (spot.y < top && spot.y + tall > other.spot.y) spot.y = top <= highest ? top : other.spot.y - tall;
    }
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

/** In lines that fit. A word that is too long for one goes on in the next. */
export function wrap(text: string, fits: (line: string) => boolean): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && fits(`${line} ${word}`)) line += ` ${word}`;
    else {
      if (line) lines.push(line);
      line = '';
      for (const letter of word) {
        if (line && !fits(line + letter)) {
          lines.push(line);
          line = '';
        }
        line += letter;
      }
    }
  }
  return [...lines, line];
}

function draw(canvas: HTMLCanvasElement, text: string, color: string, own: boolean): void {
  const pen = canvas.getContext('2d')!;
  const { font, line } = own ? OWN : READY;
  pen.font = font;
  const wide = (part: string) => pen.measureText(part).width;
  const lines = own ? wrap(text, (part) => wide(part) <= WIDEST) : [text];
  const width = Math.ceil(Math.max(...lines.map(wide))) + 64;
  const bottom = EDGE + lines.length * line + 36;
  const middle = EDGE + width / 2;
  // Another size empties the canvas, and the pen forgets everything.
  canvas.width = width + EDGE * 2;
  canvas.height = bottom + TIP;
  pen.font = font;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.beginPath();
  pen.roundRect(EDGE, EDGE, width, bottom - EDGE, 34);
  pen.moveTo(middle - 18, bottom);
  pen.lineTo(middle, bottom + TIP - EDGE);
  pen.lineTo(middle + 18, bottom);
  pen.lineWidth = EDGE * 2;
  pen.lineJoin = 'round';
  pen.strokeStyle = color;
  pen.stroke();
  pen.fillStyle = '#F3F7F5';
  pen.fill();
  pen.fillStyle = '#1B2350';
  lines.forEach((part, i) => pen.fillText(part, middle, EDGE + 18 + (i + 0.5) * line + 3));
}
