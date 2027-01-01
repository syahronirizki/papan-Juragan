// The 3D table behind the interface: loading, trouble, and the link between the page and the scene.
import { computed, effect, signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { t, type TextKey } from './i18n';
import { listenPointers } from './input';
import { onPanels } from './panels';
import { bringPart } from './patient';
import { attach, chosen, recast, room, shown } from './room';
import type { StageName } from './scene/assets';
import type { MatchView } from './scene/match';
import type { LevelName } from './scene/quality';
import type { Stage } from './scene/stage';
import { calm, settings } from './settings';
import { loadSounds } from './speaker';

const params = new URLSearchParams(location.search);
/** Measures the stress scene for so many seconds, see scene/bench.ts. */
const bench = params.has('bench') ? Number(params.get('bench')) || 60 : 0;
export const debugScene = bench ? 'stress' : params.get('scene');
const debug = params.has('debug') || (debugScene !== null && !bench);
const wanted = params.get('quality');
const quality = computed(() => settings.value.quality);

const loading = signal<{ percent: number; stage: StageName } | null>({ percent: 0, stage: 'board' });
/** `missing`: some files, and plain shapes stand in for them. `failed`: the whole scene, so there is nothing to see. */
const trouble = signal<'noWebgl' | 'missing' | 'failed' | null>(null);
const STAGES: Record<StageName, TextKey> = { board: 'loadingBoard', buildings: 'loadingBuildings', tokens: 'loadingTokens', surroundings: 'loadingSurroundings', plaza: 'loadingPlaza' };

/** Whether there is a table to show things on: not yet, or never. */
export const sight = computed(() => (trouble.value === 'noWebgl' || trouble.value === 'failed' ? 'none' : loading.value ? 'soon' : 'here'));

/** WebGL 2 is checked before anything of the scene is downloaded. */
function hasWebgl(): boolean {
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    return context !== null;
  } catch {
    return false;
  }
}

// Sound comes after the board, or after it is known that there will be none.
effect(() => {
  if (loading.value === null && debugScene === null) void loadSounds();
});

let retry = () => {};
let stage: Stage | null = null;
let match: MatchView | null = null;

/** The camera goes to the whole board, or from there to whoever is playing. */
export function lookAround(): void {
  if (stage?.atTable) match?.lookAtTurn();
  else if (match) match.lookAtAll();
  else stage?.showTable(0.6);
}

/** The tile below the mouse, and where on the page that is. */
export const pointed = signal<{ tile: number; x: number; y: number } | null>(null);
function point(at: { x: number; y: number } | null): void {
  const tile = at && shown.value ? (match?.point(at.x, at.y) ?? null) : null;
  pointed.value = tile === null ? null : { tile, x: ((at!.x + 1) / 2) * innerWidth, y: ((1 - at!.y) / 2) * innerHeight };
}

let reading = -1;
/** Close to one tile. */
export function lookAt(tile: number): void {
  match?.lookAtTile(tile);
  reading = stage?.rig.orders ?? -1;
}

/** After reading: to where the camera would be by itself, unless somebody moved it since or it never came closer. */
export function lookBack(): void {
  if (stage?.rig.orders === reading) match?.lookBack();
}

/** Loads the scene into this canvas. Returns the function that frees all of it. */
function mount(canvas: HTMLCanvasElement): () => void {
  let gone = false;
  let free = () => {};
  const fail = (error: unknown) => {
    if (gone) return;
    console.error(error);
    loading.value = null;
    trouble.value = 'failed';
    retry = () => location.reload(); // a browser does not ask twice for a script that did not load
  };
  const start = async () => {
    if (!hasWebgl()) {
      trouble.value = 'noWebgl';
      loading.value = null;
      return;
    }
    // Downloaded after the page works, so three.js never delays the menu.
    await bringPart('scene');
    const [{ Stage }, { openTable }, { LEVELS }] = await Promise.all([import('./scene/stage'), import('./scene/open'), import('./scene/quality')]);
    if (gone) return;
    const level = wanted ?? quality.value;
    const own = (stage = new Stage(canvas, () => calm.value, level in LEVELS ? (level as LevelName) : undefined));
    const table = openTable(own, debugScene, (percent, name) => (loading.value = { percent, stage: name }));
    /** Characters come when somebody chooses them, so the match hardly ever begins without one. */
    const bring = async () => {
      const complete = await table.bring(chosen());
      if (gone || complete === null) return;
      recast();
      if (!complete) trouble.value = 'missing';
    };
    const open = async () => {
      trouble.value = null;
      loading.value = { percent: 0, stage: 'board' };
      const complete = await table.open(chosen);
      if (gone || complete === null) return;
      match = table.match;
      if (match) match.onAway = () => (pointed.value = null);
      attach(table);
      loading.value = null;
      if (!complete) trouble.value = 'missing';
      await bring();
    };
    const reopen = () => {
      attach((match = null));
      table.close();
      open().catch(fail);
    };
    retry = reopen;
    // The card forgets what was drawn on it once, such as the reflections, so everything is built again.
    const listening = new AbortController();
    canvas.addEventListener('webglcontextrestored', reopen, listening);
    listenPointers(
      canvas,
      { orbit: (sideways, upwards) => (table.plaza ?? own.rig).orbit(sideways, upwards), zoom: (factor) => (table.plaza ?? own.rig).zoom(factor), tap: (x, y) => own.onTap?.(x, y), point },
      listening.signal,
    );
    onPanels((boxes) => own.setPanels(boxes));
    let first = true; // told at once how it is, which is how the stage was made
    const forget = quality.subscribe((level) => {
      if (!first) own.choose(level === 'auto' ? null : level);
      first = false;
    });
    const rest = effect(() => {
      if (chosen().length > 0 && match) bring().catch(fail);
    });
    free = () => {
      listening.abort();
      rest();
      onPanels(null);
      forget();
      attach((match = null));
      table.close();
      own.dispose();
      stage = null;
    };
    if (debug) Object.assign(window, { __juragan: { stage: own, table, open, room, shown, metrics: () => ({ ...own.measure(), ...table.report() }) } });
    await open();
    if (gone) return;
    own.benchmark();
    if (bench) await (await import('./bench')).start(own, table, bench);
  };
  start().catch(fail);
  return () => {
    gone = true;
    free();
  };
}

function DebugPanel() {
  const panel = useRef<HTMLPreElement>(null);
  useEffect(() => {
    const timer = setInterval(() => {
      const { __juragan } = window as unknown as { __juragan?: { metrics(): Record<string, unknown> } };
      if (!__juragan || !panel.current) return;
      panel.current.textContent = Object.entries(__juragan.metrics())
        .map(([name, value]) => `${name} ${typeof value === 'number' ? Number(value.toFixed(1)) : String(value)}`)
        .join('\n');
    }, 500);
    return () => clearInterval(timer);
  }, []);
  return <pre class="debug" ref={panel} />;
}

/** What went wrong with the board. Part of the page, so that it never covers a button. */
export function Trouble() {
  const what = trouble.value;
  if (!what) return null;
  return (
    <section class="trouble" role="alert">
      {what === 'noWebgl' ? (
        <>
          <h2>{t('noWebglTitle')}</h2>
          <p>{t('noWebglHelp')}</p>
        </>
      ) : (
        <>
          <p>{t(what)}</p>
          <button type="button" onClick={() => retry()}>
            {t('retry')}
          </button>
        </>
      )}
    </section>
  );
}

export function Table3D() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => mount(canvas.current!), []);
  return (
    <>
      <canvas ref={canvas} class={`scene ${loading.value || trouble.value === 'noWebgl' || trouble.value === 'failed' ? '' : 'ready'}`} aria-hidden="true" />
      {loading.value && (
        <div class="loading">
          <label for="loading">
            {t(STAGES[loading.value.stage])} {loading.value.percent}%
          </label>
          <progress id="loading" max={100} value={loading.value.percent} />
        </div>
      )}
      {debug && <DebugPanel />}
    </>
  );
}
