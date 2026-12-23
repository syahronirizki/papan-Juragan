// Opens and closes the world: takes the assets, builds the scene, and gives everything back.
import manifest from '../assets/manifest.json';
import { createCache, Progress, type Asset, type FileInfo, type StageName } from './assets.ts';
import { gallery, stress, type DebugScene } from './debug.ts';
import { MatchView } from './match.ts';
import type { Stage } from './stage.ts';
import { World } from './world.ts';

const FILES = manifest as Record<string, FileInfo>;
const ORDER: StageName[] = ['board', 'buildings', 'tokens', 'surroundings'];
/** The last step, building the scene and its shaders, is not a download but it does take time. */
const BUILD = 'build';

export interface Table {
  readonly world: World | null;
  /** Plays a match on the board. There is none in the scenes for looking and measuring. */
  readonly match: MatchView | null;
  /**
   * Resolves when the scene can be shown: true if every file arrived, false if some were replaced by plain shapes, and
   * null if the table was closed in the meantime.
   */
  open(): Promise<boolean | null>;
  close(): void;
  report(): { textureMB: number; assets: number };
}

export function openTable(stage: Stage, scene: string | null, changed: (percent: number, stage: StageName) => void): Table {
  let progress: Progress | null = null;
  const cache = createCache(stage.renderer, FILES, () => progress);
  const names = Object.keys(FILES).sort((a, b) => ORDER.indexOf(FILES[a]!.stage) - ORDER.indexOf(FILES[b]!.stage));
  let world: World | null = null;
  let match: MatchView | null = null;
  let debug: DebugScene | null = null;
  let held = false;
  let visit = 0;

  const close = () => {
    visit++;
    stage.onFrame = stage.onLevel = null;
    match?.dispose();
    match = null;
    debug?.dispose();
    debug = null;
    world?.dispose();
    world = null;
    if (held) for (const name of names) cache.release(name);
    held = false;
  };

  return {
    get world() {
      return world;
    },
    get match() {
      return match;
    },
    async open() {
      const mine = ++visit;
      const now = (progress = new Progress(
        [...names.map((name) => ({ name, bytes: FILES[name]!.bytes, stage: FILES[name]!.stage })), { name: BUILD, bytes: 20_000, stage: 'surroundings' }],
        () => mine === visit && changed(now.percent, now.stage),
      ));
      held = true;
      const files = new Map<string, Asset>(await Promise.all(names.map(async (name) => [name, await cache.acquire(name)] as const)));
      if (mine !== visit) return null;
      const built = (world = new World(stage, files));
      if (scene === 'gallery') debug = gallery(stage, built, files);
      if (scene === 'stress') debug = stress(stage, built, files);
      if (scene === null) match = new MatchView(stage, built, files);
      stage.onLevel = (level) => built.setQuality(level);
      if (scene !== 'gallery') stage.showTable(0);
      built.update();
      await stage.prepare();
      if (mine !== visit) return null;
      stage.onFrame = (delta) => {
        match?.update(delta);
        debug?.update(delta);
        built.update();
      };
      stage.touch();
      now.done(BUILD);
      return [...files.values()].every(({ standIn }) => !standIn);
    },
    close,
    report: () => ({ textureMB: (world?.textureBytes() ?? 0) / 1024 / 1024, assets: cache.size }),
  };
}
