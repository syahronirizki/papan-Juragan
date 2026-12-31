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
import { bring } from '../patient.ts';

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
  /** The largest file comes in this many pieces, so that a line that breaks costs only one of them. */
  pieces?: number;
}

const URLS = import.meta.glob<string>('../assets/*.{glb,bin,webp}', { query: '?url', import: 'default', eager: true });

export async function fetchAsset(name: string, { bytes, pieces }: FileInfo, received?: (bytes: number) => void): Promise<ArrayBuffer> {
  if (!pieces) return bring(URLS[`../assets/${name}`]!, bytes, received);
  const here = new Array<number>(pieces).fill(0);
  const cut = (i: number) => Math.ceil((bytes * i) / pieces); // as tools/assets/build.ts did
  const parts = here.map((_, i) =>
    bring(URLS[`../assets/${name}.${i}.bin`]!, cut(i + 1) - cut(i), (some) => {
      here[i] = some;
      received?.(here.reduce((sum, one) => sum + one, 0));
    }),
  );
  return new Blob(await Promise.all(parts)).arrayBuffer();
}

export const unzip = (data: BlobPart): Promise<ArrayBuffer> => new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();

/**
 * The four layers of the lettering lie one after the other in the file, because that packs to less than half the size.
 * Here they are mixed again, point by point, as KTX2 wants them.
 */
export function mix(layers: ArrayBuffer): ArrayBuffer {
  const from = new Uint8Array(layers);
  const mixed = from.slice();
  const start = Number(new DataView(layers).getBigUint64(80, true)); // where the header says that the picture begins
  const points = (from.length - start) / 4;
  for (let layer = 0; layer < 4; layer++) for (let i = 0; i < points; i++) mixed[start + i * 4 + layer] = from[start + layer * points + i]!;
  return mixed.buffer;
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
  if (name.endsWith('.ktx2')) {
    const { KTX2Loader } = await import('three/examples/jsm/loaders/KTX2Loader.js');
    const pixels = mix(await unzip(data));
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
      const loaded = await fetchAsset(name, files[name]!, (bytes) => progress()?.received(name, bytes))
        .then((data) => decode(name, data, renderer))
        .catch((error: unknown) => {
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
