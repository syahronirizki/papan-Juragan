// The renderer, the one clock, the camera and the quality level. What stands on the stage is in world.ts.
import { BloomEffect, EffectComposer, EffectPass, RenderPass, SMAAEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect } from 'postprocessing';
import { HalfFloatType, MathUtils, NeutralToneMapping, NoToneMapping, PCFShadowMap, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { CameraRig, fovFor, tableView } from './camera.ts';
import { Judge, LEVELS, type Level, type LevelName } from './quality.ts';

const LONGEST_STEP = 0.1;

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

export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(40, 1, 0.1, 160);
  readonly rig: CameraRig;
  readonly metrics: Metrics;
  /** Called every frame with the seconds since the last one. While there is none, nothing is drawn either. */
  onFrame: ((delta: number) => void) | null = null;
  onLevel: ((level: Level) => void) | null = null;
  /** A click or tap that was not a drag. From -1 to 1, as three's Raycaster wants it. */
  onTap: ((x: number, y: number) => void) | null = null;

  readonly #canvas: HTMLCanvasElement;
  readonly #calm = matchMedia('(prefers-reduced-motion: reduce)');
  readonly #resizer: ResizeObserver;
  readonly #listeners = new AbortController();
  /** Chooses the quality level; there is none when the page asked for a level by name. */
  readonly #judge: Judge | null;
  readonly #times = new Float32Array(240);
  readonly #pointers = new Map<number, { x: number; y: number }>();
  #tap: { x: number; y: number } | null = null;
  #timesAt = 0;
  #composer: EffectComposer | null = null;
  #bloom: BloomEffect | null = null;
  #glow = 0;
  #level: LevelName;
  #scale = 1;
  #last = 0;
  /** What the picture was made for. It changes without a resize when the window moves to another screen. */
  #devicePixels = 0;
  /** The camera's last order, if that was to show the whole table: then a resize has to fit it again. */
  #tableOrder = -1;

  constructor(canvas: HTMLCanvasElement, level?: LevelName) {
    this.#canvas = canvas;
    this.#judge = level ? null : new Judge();
    this.#level = level ?? 'tinggi';
    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.info.autoReset = false; // counted per frame, shadows and effects included
    this.rig = new CameraRig(this.camera, () => this.#calm.matches);
    const { geometries, textures } = this.renderer.info.memory;
    this.metrics = { level: this.#level, pixelRatio: 1, frame: 0, p95: 0, calls: 0, triangles: 0, geometries, textures, programs: 0, width: 0, height: 0 };
    this.setLevel(this.#level);
    this.#resizer = new ResizeObserver(() => this.#resize());
    this.#resizer.observe(canvas);
    this.#listen();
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
    this.rig.go(tableView(this.camera.aspect), seconds);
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
      if (post === 'full') this.#bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1, luminanceSmoothing: 0.3, radius: 0.7 });
      this.setGlow(this.#glow);
      const effects = this.#bloom
        ? [new SMAAEffect(), this.#bloom, new VignetteEffect({ offset: 0.3, darkness: 0.42 }), tone]
        : [new SMAAEffect(), tone];
      this.#composer = new EffectComposer(this.renderer, { frameBufferType: HalfFloatType });
      this.#composer.addPass(new RenderPass(this.scene, this.camera));
      this.#composer.addPass(new EffectPass(this.camera, ...effects));
    }
    this.onLevel?.(this.level);
    this.touch();
    this.#resize();
  }

  /** Builds every shader before the scene is shown, so the first frames do not stutter. */
  async prepare(): Promise<void> {
    this.renderer.setRenderTarget(this.#composer?.inputBuffer ?? null);
    const ready = this.renderer.compileAsync(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    await ready;
  }

  /** Measures two seconds of real frames and picks the level that this computer can keep up. */
  benchmark(): void {
    this.#judge?.start();
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.#resizer.disconnect();
    this.#listeners.abort();
    this.#composer?.dispose();
    this.renderer.dispose();
  }

  readonly #frame = (now: number): void => {
    const milliseconds = Math.max(now - this.#last, 0);
    this.#last = now;
    if (!this.onFrame) return;
    if (devicePixelRatio !== this.#devicePixels) this.#resize();
    const delta = Math.min(milliseconds / 1000, LONGEST_STEP);
    this.renderer.info.reset();
    this.onFrame(delta);
    this.rig.update(delta);
    if (!this.#judge || this.#judge.drawing) this.#render(delta);
    const next = this.#judge?.add(milliseconds);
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

  #render(delta: number): void {
    if (this.#composer) this.#composer.render(delta);
    else this.renderer.render(this.scene, this.camera);
  }

  #resize(): void {
    const { clientWidth: width, clientHeight: height } = this.#canvas;
    if (!width || !height) return;
    this.#devicePixels = devicePixelRatio;
    this.metrics.pixelRatio = Math.min(devicePixelRatio, this.level.pixelRatio) * this.#scale;
    this.renderer.setPixelRatio(this.metrics.pixelRatio);
    this.renderer.setSize(width, height, false);
    this.#composer?.setSize(width, height, false);
    this.metrics.width = this.renderer.domElement.width;
    this.metrics.height = this.renderer.domElement.height;
    this.camera.aspect = width / height;
    this.camera.fov = fovFor(this.camera.aspect);
    this.camera.updateProjectionMatrix();
    if (this.atTable) this.showTable(this.rig.moving ? 0.5 : 0);
    if (this.onFrame) this.#render(0); // resizing clears the canvas; do not show it empty
  }

  /** Drag to look around, wheel or pinch to come closer. */
  #listen(): void {
    const options = { signal: this.#listeners.signal };
    const canvas = this.#canvas;
    canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      this.#pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      this.#tap = this.#pointers.size === 1 ? { x: event.clientX, y: event.clientY } : null;
      canvas.setPointerCapture(event.pointerId);
    }, options);
    canvas.addEventListener('pointermove', (event) => {
      const pointer = this.#pointers.get(event.pointerId);
      if (!pointer) return;
      if (event.buttons === 0) {
        this.#pointers.delete(event.pointerId); // let go somewhere we could not see
        return;
      }
      // A finger is never quite still, so a few pixels are not a drag yet.
      if (this.#tap && Math.hypot(event.clientX - this.#tap.x, event.clientY - this.#tap.y) < 6) return;
      this.#tap = null;
      const before = this.#spread();
      const [dx, dy] = [event.clientX - pointer.x, event.clientY - pointer.y];
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      if (this.#pointers.size === 1) this.rig.orbit(-dx * 0.006, -dy * 0.005);
      else if (before > 0) this.rig.zoom(MathUtils.clamp(before / this.#spread(), 0.5, 2));
    }, options);
    canvas.addEventListener('pointerup', () => {
      const { left, top, width, height } = canvas.getBoundingClientRect();
      if (this.#tap) this.onTap?.(((this.#tap.x - left) / width) * 2 - 1, 1 - ((this.#tap.y - top) / height) * 2);
      this.#tap = null;
    }, options);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) canvas.addEventListener(type, (event) => this.#pointers.delete(event.pointerId), options);
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.rig.zoom(Math.exp(MathUtils.clamp(event.deltaY, -200, 200) * 0.0012));
    }, { ...options, passive: false });
  }

  /** Distance between two fingers. */
  #spread(): number {
    if (this.#pointers.size !== 2) return 0;
    const [a, b] = this.#pointers.values();
    return Math.hypot(a!.x - b!.x, a!.y - b!.y);
  }
}
