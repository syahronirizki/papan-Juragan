// Loading, counting and freeing models and textures.
import {
  BoxGeometry,
  BufferAttribute,
  DataTexture,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  type AnimationClip,
  type BufferGeometry,
  type WebGLRenderer,
} from 'three';

/** Shares one copy of an asset between everyone who asked for it, and frees it when the last one lets go. */
export class AssetCache<T> {
  readonly #entries = new Map<string, { count: number; value: Promise<T> }>();
  readonly #load: (name: string) => Promise<T>;
  readonly #free: (value: T) => void;

  constructor(load: (name: string) => Promise<T>, free: (value: T) => void) {
    this.#load = load;
    this.#free = free;
  }

  get size(): number {
    return this.#entries.size;
  }

  acquire(name: string): Promise<T> {
    const known = this.#entries.get(name);
    if (known) {
      known.count++;
      return known.value;
    }
    const entry = { count: 1, value: this.#load(name) };
    this.#entries.set(name, entry);
    // A failed load is forgotten, so the next request tries again.
    entry.value.catch(() => this.#entries.get(name) === entry && this.#entries.delete(name));
    return entry.value;
  }

  release(name: string): void {
    const entry = this.#entries.get(name);
    if (!entry || --entry.count > 0) return;
    this.#entries.delete(name);
    entry.value.then(this.#free, () => undefined);
  }
}

const TRIES = 3;
const pause = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

export async function withRetries<T>(attempt: () => Promise<T>, wait: (milliseconds: number) => Promise<void> = pause): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await attempt();
    } catch (error) {
      if (tries === TRIES) throw error;
      await wait(300 * 3 ** (tries - 1));
    }
  }
}

export type StageName = 'board' | 'buildings' | 'tokens' | 'surroundings' | 'plaza';

/** How much has arrived, by bytes. It never goes back, and says 100 only when everything is ready for use. */
export class Progress {
  readonly #files: { name: string; bytes: number; stage: StageName; received: number; done: boolean }[];
  readonly #total: number;
  readonly #changed: () => void;
  #shown = 0;

  constructor(files: { name: string; bytes: number; stage: StageName }[], changed: () => void = () => undefined) {
    this.#files = files.map((file) => ({ ...file, received: 0, done: false }));
    this.#total = files.reduce((sum, { bytes }) => sum + bytes, 0);
    this.#changed = changed;
  }

  get percent(): number {
    const received = this.#files.reduce((sum, file) => sum + (file.done ? file.bytes : Math.min(file.received, file.bytes)), 0);
    const cap = this.#files.every(({ done }) => done) ? 100 : 99;
    this.#shown = Math.max(this.#shown, Math.min(cap, Math.floor((received / this.#total) * 100)));
    return this.#shown;
  }

  /** What is being loaded: the first stage with something missing. */
  get stage(): StageName {
    return (this.#files.find(({ done }) => !done) ?? this.#files.at(-1)!).stage;
  }

  received(name: string, bytes: number): void {
    const file = this.#files.find((candidate) => candidate.name === name);
    if (file) file.received = bytes;
    this.#changed();
  }

  done(name: string): void {
    const file = this.#files.find((candidate) => candidate.name === name);
    if (file) file.done = true;
    this.#changed();
  }
}

// ---------------------------------------------------------------- The files of this game

export interface Asset {
  /** The model, or the texture. */
  scene: Group;
  clips: AnimationClip[];
  texture: Texture | null;
  /** True when this is a plain shape because the file did not load. */
  standIn: boolean;
}

export interface FileInfo {
  bytes: number;
  stage: StageName;
  size?: number[];
}

const URLS = import.meta.glob<string>('../assets/*.{glb,ktx2.gz,webp}', { query: '?url', import: 'default', eager: true });

const SILENCE = 15_000;
/** When something last arrived for any file: on a slow line one file may well wait for the others. */
let heard = 0;

export async function download(name: string, received: (bytes: number) => void): Promise<ArrayBuffer> {
  const stop = new AbortController();
  heard = performance.now();
  const watch = setInterval(() => performance.now() - heard > SILENCE && stop.abort(new Error(`${name}: the connection hangs`)), 1000);
  try {
    const response = await fetch(URLS[`../assets/${name}`]!, { signal: stop.signal });
    // Pages answers unknown paths with a page: a 200 that is HTML is still a missing file.
    if (!response.ok || !response.body || response.headers.get('content-type')?.includes('text/html')) throw new Error(`${name}: ${response.status}`);
    const chunks: BlobPart[] = [];
    let bytes = 0;
    const reader = response.body.getReader();
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      heard = performance.now();
      chunks.push(part.value);
      received((bytes += part.value.length));
    }
    return await new Blob(chunks).arrayBuffer();
  } finally {
    clearInterval(watch);
  }
}

/** Some servers label a .gz file as compressed, and then the browser has unpacked it already. */
export async function unzip(data: ArrayBuffer): Promise<ArrayBuffer> {
  const [first, second] = new Uint8Array(data);
  if (first !== 0x1f || second !== 0x8b) return data;
  return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

const asset = (content: Partial<Asset>): Asset => ({ scene: new Group(), clips: [], texture: null, standIn: false, ...content });

/** The decoders are loaded with the first file that needs them, never with the menu. */
async function decode(name: string, data: ArrayBuffer, renderer: WebGLRenderer): Promise<Asset> {
  if (name.endsWith('.glb')) {
    const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
      import('three/examples/jsm/loaders/GLTFLoader.js'),
      import('three/examples/jsm/libs/meshopt_decoder.module.js'),
    ]);
    const { scene, animations } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data, '');
    return asset({ scene, clips: animations });
  }
  if (name.endsWith('.ktx2.gz')) {
    const { KTX2Loader } = await import('three/examples/jsm/loaders/KTX2Loader.js');
    const pixels = await unzip(data);
    // Plain pixels, so the loader never starts its transcoder, which our Content-Security-Policy would refuse.
    const texture = await new Promise<Texture>((resolve, reject) => new KTX2Loader().detectSupport(renderer).parse(pixels, resolve, reject));
    texture.mipmaps = []; // with even one level listed here, three would not make the others
    texture.generateMipmaps = true;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    texture.anisotropy = 8;
    return asset({ texture });
  }
  const texture = new Texture(await createImageBitmap(new Blob([data])));
  texture.flipY = false;
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return asset({ texture });
}

/** A plain grey box of the right size, so that the match can go on without the file. */
function standIn(name: string, { size = [0.4, 0.4, 0.4] }: FileInfo): Asset {
  if (!name.endsWith('.glb')) {
    const texture = new DataTexture(new Uint8Array(name.endsWith('.webp') ? [105, 68, 44, 255] : [0, 0, 0, 255]), 1, 1);
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.needsUpdate = true;
    return asset({ texture, standIn: true });
  }
  const box = new BoxGeometry(...size).translate(0, size[1]! / 2, 0);
  const count = box.attributes.position!.count;
  box.setAttribute('color', new BufferAttribute(new Float32Array(count * 3).fill(0.5), 3));
  box.setAttribute('_surface', new BufferAttribute(new Float32Array(count * 4).map((_, i) => (i % 4 === 0 ? 0.8 : 0)), 4));
  const mesh = new Mesh(box);
  mesh.name = 'body';
  return asset({ scene: new Group().add(mesh), standIn: true });
}

export function createCache(renderer: WebGLRenderer, files: Record<string, FileInfo>, progress: () => Progress | null): AssetCache<Asset> {
  return new AssetCache<Asset>(
    async (name) => {
      const loaded = await withRetries(async () => decode(name, await download(name, (bytes) => progress()?.received(name, bytes)), renderer)).catch((error: unknown) => {
        console.warn(`Using a plain shape for ${name}.`, error);
        return standIn(name, files[name]!);
      });
      progress()?.done(name);
      return loaded;
    },
    ({ scene, texture }) => {
      scene.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        (object.geometry as BufferGeometry).dispose();
        for (const material of [object.material].flat()) material.dispose();
      });
      texture?.dispose();
      if (texture?.image instanceof ImageBitmap) texture.image.close();
    },
  );
}

/** The geometry of one part of a model; a stand-in has only one part. */
export function partOf(model: Asset, name?: string): BufferGeometry {
  let found: BufferGeometry | undefined;
  model.scene.traverse((object) => {
    if (object instanceof Mesh && (!found || object.name === name)) found = object.geometry as BufferGeometry;
  });
  return found!;
}
