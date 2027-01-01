// Opens and closes the world: takes the assets, builds the scene, and gives everything back.
import { PIECES } from '@juragan/protocol';
import manifest from '../assets/manifest.json';
import { bringPart } from '../patient.ts';
import { createCache, Progress, type Asset, type FileInfo, type StageName } from './assets.ts';
import { gallery, stress, type DebugScene } from './debug.ts';
import { MatchView } from './match.ts';
import type { Plaza, Visit } from './plaza.ts';
import type { Stage } from './stage.ts';
import { World } from './world.ts';

const FILES = manifest as Record<string, FileInfo>;
const ORDER: StageName[] = ['board', 'buildings', 'tokens', 'surroundings'];
/** Only for whoever goes for a walk. The recorded dice are in neither list: they come by themselves, after the board. */
const PLAZA_FILES = Object.keys(FILES).filter((name) => FILES[name]!.stage === 'plaza');
/** The characters, each of which comes when somebody has chosen it. */
const fileOf = (piece: string): string => `${piece}.glb`;
const CHARACTERS = new Set(PIECES.map(fileOf));
/** The last step, building the scene and its shaders, is not a download but it does take time. */
const BUILD = 'build';

export interface Table {
  readonly world: World | null;
  /** Plays a match on the board. There is none in the scenes for looking and measuring. */
  readonly match: MatchView | null;
  /** The Plaza, while it is there instead of the board. */
  readonly plaza: Plaza | null;
  /**
   * Resolves when the scene can be shown: true if every file arrived, false if some were replaced by plain shapes, and
   * null if the table was closed in the meantime. `chosen` are the characters in the room, and is asked when the rest is there.
   */
  open(chosen: () => readonly string[]): Promise<boolean | null>;
  /** Loads characters that were chosen later. Resolves like `open`, and to null as well if there was nothing to load. */
  bring(pieces: readonly string[]): Promise<boolean | null>;
  close(): void;
  /** Shows the Plaza. `visit` is asked once it is there; resolves to null when it was left before that. */
  enter(visit: () => Visit): Promise<Plaza | null>;
  /** Back to the board, at once. */
  leave(): void;
  report(): { textureMB: number; assets: number };
}

export function openTable(stage: Stage, scene: string | null, changed: (percent: number, stage: StageName) => void): Table {
  let progress: Progress | null = null;
  const cache = createCache(stage.renderer, FILES, () => progress);
  const names = Object.keys(FILES).filter((name) => ORDER.includes(FILES[name]!.stage) && !CHARACTERS.has(name)).sort((a, b) => ORDER.indexOf(FILES[a]!.stage) - ORDER.indexOf(FILES[b]!.stage));
  let world: World | null = null;
  let match: MatchView | null = null;
  let plaza: Plaza | null = null;
  let debug: DebugScene | null = null;
  /** What has to be given back, and what of it is there. */
  let held: string[] = [];
  let files = new Map<string, Asset>();
  let visit = 0;
  const acquire = (wanted: readonly string[]) => Promise.all(wanted.map(async (name) => [name, await cache.acquire(name)] as const));
  /** Goes up with every walk, so that one that was called off does not begin after all. Odd while there is one. */
  let walk = 0;
  const leave = () => {
    if (walk % 2 === 0) return;
    walk++;
    plaza?.dispose();
    plaza = null;
    for (const name of PLAZA_FILES) {
      files.delete(name);
      cache.release(name);
    }
  };

  const bring = async (pieces: readonly string[]) => {
    const mine = visit;
    const wanted = pieces.map(fileOf).filter((name) => !held.includes(name));
    held.push(...wanted);
    const loaded = await acquire(wanted);
    if (mine !== visit || loaded.length === 0) return null;
    for (const [name, asset] of loaded) files.set(name, asset);
    return loaded.every(([, { standIn }]) => !standIn);
  };

  const close = () => {
    visit++;
    leave();
    stage.onFrame = stage.onLevel = null;
    match?.dispose();
    match = null;
    debug?.dispose();
    debug = null;
    world?.dispose();
    world = null;
    for (const name of held) cache.release(name);
    held = [];
    files = new Map();
  };

  return {
    get world() {
      return world;
    },
    get match() {
      return match;
    },
    async open(chosen) {
      const mine = ++visit;
      const now = (progress = new Progress(
        [...names.map((name) => ({ name, bytes: FILES[name]!.bytes, stage: FILES[name]!.stage })), { name: BUILD, bytes: 20_000, stage: 'surroundings' }],
        () => mine === visit && changed(now.percent, now.stage),
      ));
      held = [...names];
      const loaded = await acquire(names);
      if (mine !== visit) return null;
      files = new Map(loaded);
      await bring(scene === null ? chosen() : scene === 'gallery' ? PIECES : PIECES.slice(0, 4));
      if (mine !== visit) return null;
      const built = (world = new World(stage, files));
      if (scene === 'gallery') debug = gallery(stage, built, files);
      if (scene === 'stress' || scene === 'houses' || scene === 'landmarks') debug = stress(stage, built, files, scene);
      if (scene === null) match = new MatchView(stage, built, files);
      stage.onLevel = (level) => built.setQuality(level);
      if (scene !== 'gallery') stage.showTable(0);
      built.update();
      await stage.prepare();
      if (mine !== visit) return null;
      stage.onFrame = (delta) => {
        let busy = true;
        if (plaza) plaza.update(delta, performance.now());
        else if (match) busy = match.update(delta);
        debug?.update(delta);
        built.update();
        return busy;
      };
      stage.touch();
      now.done(BUILD);
      progress = null; // what comes later is not part of opening the table
      return [...files.values()].every(({ standIn }) => !standIn);
    },
    close,
    bring,
    get plaza() {
      return plaza;
    },
    async enter(visit) {
      if (!world || walk % 2 === 1) return null;
      const mine = ++walk;
      // The physics engine is as large as the rest of the scene together, so it only comes along for a walk.
      try {
        const [loaded] = await Promise.all([acquire(PLAZA_FILES), bringPart('plaza')]);
        const [{ Plaza }, { default: rapier }] = await Promise.all([import('./plaza.ts'), import('@dimforge/rapier3d-compat')]);
        await rapier.init();
        if (mine !== walk) return null;
        for (const [name, asset] of loaded) files.set(name, asset);
        return (plaza = new Plaza(stage, world, files, rapier, visit()));
      } catch (error) {
        if (mine !== walk) return null; // nobody waits for it any longer
        throw error;
      }
    },
    leave,
    report: () => ({ textureMB: (world?.textureBytes() ?? 0) / 1024 / 1024, assets: cache.size }),
  };
}
