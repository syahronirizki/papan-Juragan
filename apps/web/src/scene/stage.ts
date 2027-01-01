// The renderer, the one clock, the camera and the quality level. What stands on the stage is in world.ts.
import { BloomEffect, EffectAttribute, EffectComposer, EffectPass, RenderPass, SMAAEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect } from 'postprocessing';
import { HalfFloatType, MathUtils, NeutralToneMapping, NoToneMapping, PCFShadowMap, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { freeArea, type Box } from './area.ts';
import { CameraRig, fovFor, tableView } from './camera.ts';
import { Judge, LEVELS, type Level, type LevelName } from './quality.ts';

const LONGEST_STEP = 0.1;
/** However much the panels cover, the camera does not go wider than when they left this share of the height. */
const LEAST = 0.35;
/** How fast the picture moves to the part of the screen that is free now. */
const SHIFT_SPEED = 7;
/** So many milliseconds at least between two pictures while the board is at rest. That is 30 a second on displays of 60, 90 and 120, and a few more on others. */
const RESTING = 26;
/** What the camera moves less than this, in tiles, nobody sees. */
const HARDLY = 1e-4;

export interface Metrics {
  level: LevelName;
  pixelRatio: number;
  /** Milliseconds between frames, and the 95th percentile of the last 240. */
  frame: number;
  p95: number;
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  width: number;
  height: number;
}

/**
 * Smooth edges, found by colour. The package says that this needs depth, which only its other ways of finding edges do,
 * and would then copy the depth of the whole screen for every picture: a fifth of what all effects cost.
 */
class Smoothing extends SMAAEffect {
  constructor() {
    super();
    this.setAttributes(EffectAttribute.CONVOLUTION);
  }
}

/**
 * The glow of lamps, from half as many points each way: it is soft, so that hardly shows, and costs about a fifth.
 * From there seven steps reach as far as the usual eight.
 */
class Glow extends BloomEffect {
  constructor() {
    super({ mipmapBlur: true, luminanceThreshold: 1, luminanceSmoothing: 0.3, radius: 0.7, levels: 7 });
  }

  override setSize(width: number, height: number): void {
    super.setSize(width, height);
    for (const pass of [this.luminancePass, this.mipmapBlurPass]) pass.setSize(Math.round(width / 2), Math.round(height / 2));
  }
}

export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(40, 1, 0.1, 160);
  readonly rig: CameraRig;
  readonly metrics: Metrics;
  /** How much of the picture's height no panel covers, in the pixels of the page. */
  free = 0;
  /** Where no panel lies over the picture. */
  area: Box = { left: 0, top: 0, right: 0, bottom: 0 };
  /**
   * Called for every picture with the seconds since the last one. While there is none, nothing is drawn either.
   * Says whether anything is going on; if not, the board is at rest, and drawn less often to spare the battery.
   */
  onFrame: ((delta: number) => boolean) | null = null;
  /** The camera stands where the picture is taken from. For what keeps its place on the screen. */
  onCamera: ((camera: PerspectiveCamera) => void) | null = null;
  onLevel: ((level: Level) => void) | null = null;
  /** A click or tap that was not a drag. From -1 to 1, as three's Raycaster wants it. */
  onTap: ((x: number, y: number) => void) | null = null;

  readonly #canvas: HTMLCanvasElement;
  readonly #calm: () => boolean;
  readonly #resizer: ResizeObserver;
  /** Chooses the quality level; there is none when a level was asked for by name. */
  #judge: Judge | null;
  readonly #times = new Float32Array(240);
  /** What lies over the canvas. */
  #panels: readonly Box[] = [];
  /** Width by height of the part that is free. The camera frames everything for that part, as if it were the whole canvas. */
  #shape = 1;
  /** How far its middle is from the middle of the canvas, and how wide the lens has to be. */
  readonly #lens = { x: 0, y: 0, wide: 0 };
  readonly #goal = { x: 0, y: 0, wide: 0 };
  /** The size of the canvas that everything is set up for. */
  #width = 0;
  #height = 0;
  #timesAt = 0;
  #composer: EffectComposer | null = null;
  #bloom: BloomEffect | null = null;
  #glow = 0;
  #level: LevelName;
  #scale = 1;
  #last = 0;
  #resting = false;
  /** Where the camera was for the last picture. */
  readonly #seenFrom = new Vector3();
  /** What the picture was made for. It changes without a resize when the window moves to another screen. */
  #devicePixels = 0;
  /** The camera's last order, if that was to show the whole table: then a resize has to fit it again. */
  #tableOrder = -1;

  /** `calm` tells whether the player asked for less motion. */
  constructor(canvas: HTMLCanvasElement, calm: () => boolean, level?: LevelName) {
    this.#canvas = canvas;
    this.#calm = calm;
    this.#judge = level ? null : new Judge();
    this.#level = level ?? 'tinggi';
    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.info.autoReset = false; // counted per frame, shadows and effects included
    this.rig = new CameraRig(this.camera, calm);
    const { geometries, textures } = this.renderer.info.memory;
    this.metrics = { level: this.#level, pixelRatio: 1, frame: 0, p95: 0, calls: 0, triangles: 0, geometries, textures, programs: 0, width: 0, height: 0 };
    this.setLevel(this.#level);
    this.#resizer = new ResizeObserver(() => this.#resize());
    this.#resizer.observe(canvas);
    this.renderer.setAnimationLoop(this.#frame);
  }

  get level(): Level {
    return LEVELS[this.#level];
  }

  /** Something that casts a shadow has moved: draw the shadows again in this frame. */
  touch(): void {
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** The camera shows the whole table, or is on its way there. */
  get atTable(): boolean {
    return this.#tableOrder === this.rig.orders;
  }

  showTable(seconds: number): void {
    this.rig.go(tableView(this.#shape), seconds);
    this.#tableOrder = this.rig.orders;
  }

  /** How strongly lamps bloom, 0 to 1. By day it is off, or the sunlit enamel would turn milky. */
  setGlow(glow: number): void {
    this.#glow = glow;
    if (this.#bloom) this.#bloom.intensity = glow * 0.8;
  }

  setLevel(name: LevelName, scale = 1): void {
    this.#level = this.metrics.level = name;
    this.#scale = scale;
    const { post, shadow } = this.level;
    this.renderer.shadowMap.enabled = shadow > 0;
    this.#composer?.dispose();
    this.#composer = this.#bloom = null;
    // With effects the last pass does the tone mapping; doing it here as well would wash out the picture.
    this.renderer.toneMapping = post === 'none' ? NeutralToneMapping : NoToneMapping;
    if (post !== 'none') {
      const tone = new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL });
      if (post === 'full') this.#bloom = new Glow();
      this.setGlow(this.#glow);
      const effects = this.#bloom
        ? [new Smoothing(), this.#bloom, new VignetteEffect({ offset: 0.3, darkness: 0.42 }), tone]
        : [new Smoothing(), tone];
      this.#composer = new EffectComposer(this.renderer, { frameBufferType: HalfFloatType });
      this.#composer.addPass(new RenderPass(this.scene, this.camera));
      this.#composer.addPass(new EffectPass(this.camera, ...effects));
    }
    this.onLevel?.(this.level);
    this.touch();
    this.#resize();
  }

  /** Tells what lies over the canvas, so that the camera can show things beside it. */
  setPanels(panels: readonly Box[]): void {
    this.#panels = panels;
    // The window has another size and we have not heard yet: then everything is framed anew in a moment, at once.
    if (this.#canvas.clientWidth !== this.#width || this.#canvas.clientHeight !== this.#height) return;
    const before = this.#shape;
    this.#frameFree();
    if (this.atTable && Math.abs(this.#shape - before) > 0.01) this.showTable(0.5);
  }

  /** Builds every shader before the scene is shown, so the first frames do not stutter. */
  async prepare(): Promise<void> {
    this.renderer.setRenderTarget(this.#composer?.inputBuffer ?? null);
    const ready = this.renderer.compileAsync(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    await ready;
  }

  /** Goes to a level by name, or finds out with null which one this computer can keep up. */
  choose(level: LevelName | null): void {
    this.#judge = level ? null : new Judge();
    this.setLevel(level ?? 'tinggi');
    this.benchmark();
  }

  /** Measures two seconds of real frames and picks the level that this computer can keep up. */
  benchmark(): void {
    this.#judge?.start();
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.#resizer.disconnect();
    this.#composer?.dispose();
    this.renderer.dispose();
  }

  readonly #frame = (now: number): void => {
    const milliseconds = Math.max(now - this.#last, 0);
    const rested = this.#resting;
    if (rested && milliseconds < RESTING && !this.#moves) return;
    this.#last = now;
    if (!this.onFrame) return;
    if (devicePixelRatio !== this.#devicePixels) this.#resize();
    const delta = Math.min(milliseconds / 1000, LONGEST_STEP);
    this.renderer.info.reset();
    const busy = this.onFrame(delta);
    this.rig.update(delta);
    this.#shift(delta);
    this.onCamera?.(this.camera);
    this.#resting = !busy && !this.#moves && !this.#judge?.measuring;
    this.#seenFrom.copy(this.camera.position);
    if (!this.#judge || this.#judge.drawing) this.#render(delta);
    const next = rested ? null : this.#judge?.add(milliseconds); // at rest the time says nothing about the computer
    if (next) this.setLevel(next.level, next.scale);
    if (this.#judge?.drawing === false) return; // it is timing the empty display

    this.metrics.frame = milliseconds;
    this.#times[this.#timesAt++ % this.#times.length] = milliseconds;
    const { render, memory, programs } = this.renderer.info;
    this.metrics.calls = render.calls;
    this.metrics.triangles = render.triangles;
    this.metrics.geometries = memory.geometries;
    this.metrics.textures = memory.textures;
    this.metrics.programs = programs?.length ?? 0;
  };

  /** Sorting costs a little, so only whoever shows the number asks for it. */
  measure(): Metrics {
    const times = this.#times.slice(0, Math.min(this.#timesAt, this.#times.length)).sort();
    this.metrics.p95 = times[Math.floor(times.length * 0.95)] ?? 0;
    return this.metrics;
  }

  /** The camera has moved since the last picture, by itself or by hand, or the picture still glides to its place. */
  get #moves(): boolean {
    const { x, y, wide } = this.#lens;
    return this.camera.position.distanceTo(this.#seenFrom) > HARDLY || Math.abs(this.#goal.x - x) + Math.abs(this.#goal.y - y) > 0.5 || Math.abs(this.#goal.wide - wide) > 0.001;
  }

  #render(delta: number): void {
    if (this.#composer) this.#composer.render(delta);
    else this.renderer.render(this.scene, this.camera);
  }

  #resize(): void {
    const { clientWidth: width, clientHeight: height } = this.#canvas;
    if (!width || !height) return;
    this.#width = width;
    this.#height = height;
    this.#devicePixels = devicePixelRatio;
    this.metrics.pixelRatio = Math.min(devicePixelRatio, this.level.pixelRatio) * this.#scale;
    this.renderer.setPixelRatio(this.metrics.pixelRatio);
    this.renderer.setSize(width, height, false);
    this.#composer?.setSize(width, height, false);
    this.metrics.width = this.renderer.domElement.width;
    this.metrics.height = this.renderer.domElement.height;
    this.camera.aspect = width / height;
    this.#frameFree();
    Object.assign(this.#lens, this.#goal);
    this.#project();
    if (this.atTable) this.showTable(this.rig.moving ? 0.5 : 0);
    if (this.onFrame) this.#render(0); // resizing clears the canvas; do not show it empty
  }

  #frameFree(): void {
    const { clientWidth: width, clientHeight: height } = this.#canvas;
    if (!width || !height) return;
    const { left, top, right, bottom } = (this.area = freeArea(width, height, this.#panels));
    const down = Math.max(bottom - top, height * LEAST);
    this.free = bottom - top;
    this.#shape = (right - left) / down;
    this.#goal.x = (left + right - width) / 2;
    this.#goal.y = (top + bottom - height) / 2;
    this.#goal.wide = Math.tan(MathUtils.degToRad(fovFor(this.#shape)) / 2) * (height / down);
  }

  /** Panels come and go all the time, so the picture glides instead of jumping. */
  #shift(delta: number): void {
    const [lens, goal] = [this.#lens, this.#goal];
    if (lens.x === goal.x && lens.y === goal.y && lens.wide === goal.wide) return;
    const near = Math.abs(lens.x - goal.x) + Math.abs(lens.y - goal.y) < 0.5 && Math.abs(lens.wide - goal.wide) < 0.001;
    if (near || this.#calm()) Object.assign(lens, goal);
    else {
      lens.x = MathUtils.damp(lens.x, goal.x, SHIFT_SPEED, delta);
      lens.y = MathUtils.damp(lens.y, goal.y, SHIFT_SPEED, delta);
      lens.wide = MathUtils.damp(lens.wide, goal.wide, SHIFT_SPEED, delta);
    }
    this.#project();
  }

  #project(): void {
    const { clientWidth: width, clientHeight: height } = this.#canvas;
    this.camera.fov = MathUtils.radToDeg(Math.atan(this.#lens.wide)) * 2;
    this.camera.setViewOffset(width, height, -this.#lens.x, -this.#lens.y, width, height); // updates the projection too
  }
}
