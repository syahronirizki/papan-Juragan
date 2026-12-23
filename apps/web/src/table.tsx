// The 3D table behind the interface: loading, trouble, and the link between the page and the scene.
import { signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { t, type TextKey } from './i18n';
import { attach, room, shown } from './room';
import type { StageName } from './scene/assets';
import type { LevelName } from './scene/quality';

const params = new URLSearchParams(location.search);
export const debugScene = params.get('scene');
const debug = params.has('debug') || debugScene !== null;
const wanted = params.get('quality');

const loading = signal<{ percent: number; stage: StageName } | null>({ percent: 0, stage: 'board' });
/** `missing`: some files, and plain shapes stand in for them. `failed`: the whole scene, so there is nothing to see. */
const trouble = signal<'noWebgl' | 'missing' | 'failed' | null>(null);
const STAGES: Record<StageName, TextKey> = { board: 'loadingBoard', buildings: 'loadingBuildings', tokens: 'loadingTokens', surroundings: 'loadingSurroundings' };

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

let retry = () => {};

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
    const [{ Stage }, { openTable }, { LEVELS }] = await Promise.all([import('./scene/stage'), import('./scene/open'), import('./scene/quality')]);
    if (gone) return;
    const stage = new Stage(canvas, wanted && wanted in LEVELS ? (wanted as LevelName) : undefined);
    const table = openTable(stage, debugScene, (percent, name) => (loading.value = { percent, stage: name }));
    const open = async () => {
      trouble.value = null;
      loading.value = { percent: 0, stage: 'board' };
      const complete = await table.open();
      if (gone || complete === null) return;
      attach(table.match);
      loading.value = null;
      if (!complete) trouble.value = 'missing';
    };
    const reopen = () => {
      attach(null);
      table.close();
      open().catch(fail);
    };
    retry = reopen;
    // The card forgets what was drawn on it once, such as the reflections, so everything is built again.
    canvas.addEventListener('webglcontextrestored', reopen);
    free = () => {
      canvas.removeEventListener('webglcontextrestored', reopen);
      attach(null);
      table.close();
      stage.dispose();
    };
    if (debug) Object.assign(window, { __juragan: { stage, table, open, room, shown, metrics: () => ({ ...stage.measure(), ...table.report() }) } });
    await open();
    if (!gone) stage.benchmark();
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
      <canvas ref={canvas} class={`scene ${shown.value ? 'beside' : ''} ${loading.value || trouble.value === 'noWebgl' || trouble.value === 'failed' ? '' : 'ready'}`} aria-hidden="true" />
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
