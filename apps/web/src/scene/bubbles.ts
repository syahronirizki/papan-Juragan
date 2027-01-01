// What players say, in a bubble above their token, and a sign that tells where a token has stopped. Drawn once on a small
// canvas, and always the same size on the screen. What somebody says is never out of sight: for a token beside the picture
// it is at the edge, on that side.
import { CanvasTexture, MathUtils, Sprite, SpriteMaterial, SRGBColorSpace, Vector3, type Group, type PerspectiveCamera } from 'three';
import { PLAYER_COLORS, tileColor } from '../colors.ts';
import type { Box } from './area.ts';
import { pop } from './motion.ts';

// In pixels of the canvas.
/** Of a bubble with ready words. Everything else is in proportion to it. */
const HEIGHT = 144;
const EDGE = 5;
/** The point under the bubble. */
const TIP = 26;
const READY = { font: "64px 'Bagel Fat One', sans-serif", line: 77 };
const TITLE = { font: "56px 'Bagel Fat One', sans-serif", line: 64 };
/** Of these a long text gets several lines. */
const OWN = { font: "700 44px 'Plus Jakarta Sans Variable', sans-serif", line: 54 };
const TEXT = { ...OWN, font: "600 40px 'Plus Jakarta Sans Variable', sans-serif", line: 50 };
const WIDEST = 560;
type Part = readonly [text: string, style: typeof OWN];
/** In seconds. */
const SHOWN = 2.6;
const POP = 0.22;

interface Bubble {
  seat: number;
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
  /** The sign comes first, and after it what each seat says. */
  readonly #bubbles: (Bubble | undefined)[] = [];

  constructor(group: Group, calm: () => boolean) {
    this.#group = group;
    this.#calm = calm;
  }

  /** `own` words may be long, and are written smaller. */
  say(seat: number, text: string, own: boolean): void {
    this.#show(seat + 1, seat, [[text, own ? OWN : READY]], PLAYER_COLORS[seat]!);
  }

  /** Where this player's token has stopped, and what that means. */
  sign(seat: number, tile: number, [title, ...texts]: readonly string[]): void {
    this.#show(0, seat, [[title!, TITLE], ...texts.map((text): Part => [text, TEXT])], tileColor(tile));
  }

  #show(place: number, seat: number, parts: readonly Part[], color: string): void {
    let bubble = this.#bubbles[place];
    if (!bubble) {
      const canvas = document.createElement('canvas');
      const texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      const sprite = new Sprite(new SpriteMaterial({ map: texture, depthTest: false, depthWrite: false, sizeAttenuation: false, fog: false, toneMapped: false }));
      sprite.center.set(0.5, 0);
      sprite.renderOrder = 10;
      sprite.visible = false; // until it has a place
      sprite.name = place === 0 ? 'sign' : 'bubble';
      this.#group.add(sprite);
      this.#bubbles[place] = bubble = { seat, sprite, canvas, texture, time: 0, left: 0, place: null, spot: new Vector3() };
    }
    bubble.seat = seat;
    draw(bubble.canvas, parts, color);
    bubble.texture.dispose(); // the next one has another size
    bubble.texture.needsUpdate = true;
    bubble.time = bubble.left = Math.max(SHOWN, 1.5 + parts.reduce((sum, [text]) => sum + text.length, 0) * 0.08);
  }

  /** Says whether a bubble is opening or closing. While it only stands there, the board may be drawn less often. */
  update(delta: number, places: (seat: number) => Vector3 | null): boolean {
    let busy = false;
    for (let i = 0; i < this.#bubbles.length; i++) {
      const bubble = this.#bubbles[i];
      if (!bubble) continue;
      bubble.left -= delta;
      bubble.place = bubble.left > 0 ? places(bubble.seat) : null;
      bubble.sprite.visible = bubble.place !== null;
      if (bubble.place && (bubble.left < POP || bubble.left > bubble.time - POP)) busy = true;
    }
    return busy;
  }

  /** Once the camera stands where the picture is taken from. `area` is where no panel lies over it. All in the pixels of the page. */
  stay(camera: PerspectiveCamera, width: number, height: number, area: Box): void {
    for (let i = 0; i < this.#bubbles.length; i++) {
      const bubble = this.#bubbles[i];
      if (!bubble?.place) continue;
      camera.updateMatrixWorld();
      /** One pixel of the canvas on the page, and twice that in a picture from -1 to 1. */
      const unit = (2 * MathUtils.clamp(height * 0.085, 46, 68)) / HEIGHT;
      const wide = (bubble.canvas.width * unit) / width;
      const tall = (bubble.canvas.height * unit) / height;
      const { spot, sprite } = bubble;
      spot.copy(bubble.place).y += 0.55;
      spot.project(camera);
      // A sign says nothing without its token.
      if (i === 0) sprite.visible = spot.z < 1 && Math.abs(spot.x) < 1 && Math.abs(spot.y) < 1;
      if (spot.z > 1) spot.multiplyScalar(-1); // behind the camera, where everything is the wrong way round
      spot.x = MathUtils.clamp(spot.x, (2 * area.left) / width - 1 + wide / 2, (2 * area.right) / width - 1 - wide / 2);
      const highest = 1 - (2 * area.top) / height - tall;
      spot.y = MathUtils.clamp(spot.y, 1 - (2 * area.bottom) / height, highest);
      spot.z = 0.5;
      this.#stack(i, wide, unit / height, highest);
      sprite.position.copy(spot).unproject(camera);
      const grown = this.#calm() ? 1 : bubble.left > bubble.time - POP ? pop((bubble.time - bubble.left) / POP) : Math.min(bubble.left / POP, 1);
      const { elements } = camera.projectionMatrix;
      sprite.scale.set((wide * grown) / elements[0]!, (tall * grown) / elements[5]!, 1);
    }
  }

  /**
   * Tokens often share a tile, so a bubble stands on top of those it would cover. Where there is no room for that the sign
   * gives way, because the panel says the same, and without a sign the bubble hangs below the others.
   */
  #stack(last: number, wide: number, unit: number, highest: number): void {
    const { spot, canvas } = this.#bubbles[last]!;
    const sign = this.#bubbles[0];
    const from = spot.y;
    let up = true;
    for (let other; (other = this.#covered(last, wide, unit)); ) {
      spot.y = up ? other.spot.y + other.canvas.height * unit : other.spot.y - canvas.height * unit;
      if (!up || spot.y <= highest) continue;
      spot.y = from;
      if (sign?.sprite.visible) {
        sign.left = 0;
        sign.sprite.visible = false;
      } else up = false;
    }
  }

  /** The first of the bubbles before this one that it would cover. */
  #covered(last: number, wide: number, unit: number): Bubble | null {
    const { spot, canvas } = this.#bubbles[last]!;
    for (let i = 0; i < last; i++) {
      const other = this.#bubbles[i];
      if (!other?.sprite.visible || Math.abs(other.spot.x - spot.x) >= (wide * (1 + other.canvas.width / canvas.width)) / 2) continue;
      if (spot.y < other.spot.y + other.canvas.height * unit && spot.y + canvas.height * unit > other.spot.y + 1e-6) return other;
    }
    return null;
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

function draw(canvas: HTMLCanvasElement, parts: readonly Part[], color: string): void {
  const pen = canvas.getContext('2d')!;
  let widest = 0;
  const lines = parts.flatMap(([text, style]) => {
    pen.font = style.font;
    const wide = (line: string) => pen.measureText(line).width;
    const wrapped = style === OWN || style === TEXT ? wrap(text, (line) => wide(line) <= WIDEST) : [text];
    widest = Math.max(widest, ...wrapped.map(wide));
    return wrapped.map((line): Part => [line, style]);
  });
  const width = Math.ceil(widest) + 64;
  const bottom = EDGE + lines.reduce((sum, [, { line }]) => sum + line, 0) + 36;
  const middle = EDGE + width / 2;
  // Another size empties the canvas, and the pen forgets everything.
  canvas.width = width + EDGE * 2;
  canvas.height = bottom + TIP;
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
  let y = EDGE + 18;
  for (const [text, { font, line }] of lines) {
    pen.font = font;
    pen.fillText(text, middle, y + line / 2 + 3);
    y += line;
  }
}
