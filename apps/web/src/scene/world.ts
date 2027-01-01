// Everything on the table: board, buildings, surroundings and light. It owns what it creates and frees it in dispose().
import {
  BufferGeometry,
  Color,
  DirectionalLight,
  DynamicDrawUsage,
  Fog,
  Group,
  HemisphereLight,
  InstancedBufferAttribute,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Quaternion,
  Vector3,
  type Material,
  type Object3D,
  type WebGLRenderTarget,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import board from '../../../../spec/board.json';
import { PLAYER_COLORS, tileColor } from '../colors.ts';
import { partOf, type Asset } from './assets.ts';
import { BUILDING_BACK, DISH, edge, ICONS, ISLANDS, layOut, lettered, OBSTACLES, PLATE_TOP, REGIONS, ring, spotOf, TABLE_Y, TILES, type Region } from './layout.ts';
import { lightAt } from './light.ts';
import { Materials, type MaterialKind } from './materials.ts';
import type { Level } from './quality.ts';
import type { Stage } from './stage.ts';

const SIGNS: Record<string, (typeof ICONS)[number]> = {
  kabar: 'kabar',
  rezeki: 'rezeki',
  pajak: 'pajak',
  terminal: 'bus',
  pelabuhan: 'kapal',
  stasiun: 'kereta',
  dermaga: 'feri',
  gajian: 'gajian',
  macet: 'macet',
  bandara: 'bandara',
  pltb: 'listrik',
  waduk: 'air',
};
const LETTERED = lettered(board.tiles);
/** The tray and the sea in their file are made for the board of 36 tiles. */
const TRAY = 10.3;
const SEA = 7.85;
/**
 * What stands on a tile, by level: shops and in Normal a Landmark above them, or in Klasik one to four houses and a hotel. `feet` is how high the foot of a
 * flag is in each. The pole goes through the roof, so that the cloth is just above it.
 */
const BUILDINGS = {
  shops: { names: ['warung', 'ruko', 'pasar', 'mal', 'landmark'], feet: [0, 0.17, 0.22, 0.42, 0.62] },
  houses: { names: ['rumah1', 'rumah2', 'rumah3', 'rumah4', 'hotel'], feet: [0.1, 0.1, 0.1, 0.1, 0.3] },
} as const;
type Style = keyof typeof BUILDINGS;
const UP = new Vector3(0, 1, 0);

/** The same vertices with room for per-instance attributes, so that the shared asset stays as it was. */
export function shallow(source: BufferGeometry): BufferGeometry {
  const copy = new BufferGeometry().setIndex(source.index);
  for (const [name, attribute] of Object.entries(source.attributes)) copy.setAttribute(name, attribute);
  return copy;
}

interface Placing {
  /** Whether it casts a shadow. */
  cast?: boolean;
  to?: Group;
}

export class World {
  readonly group = new Group();
  readonly #board = new Group();
  /** What stands beside the board. */
  readonly #beside = new Group();
  readonly #tray: Mesh;
  readonly #sea: Mesh;
  readonly #stalls: Mesh;
  readonly materials: Materials;
  readonly #stage: Stage;
  readonly #files: ReadonlyMap<string, Asset>;
  readonly #levels = new Uint8Array(TILES);
  readonly #owners: (number | null)[] = Array.from({ length: TILES }, () => null);
  readonly #mortgaged = new Uint8Array(TILES);
  readonly #plates: InstancedMesh;
  readonly #rows: Record<Style, readonly InstancedMesh[]>;
  readonly #flags: InstancedMesh;
  readonly #blobs: InstancedMesh;
  readonly #sun = new DirectionalLight();
  readonly #sky = new HemisphereLight();
  readonly #fog = new Fog(0, 1, 100);
  readonly #back = new Color();
  readonly #lanterns: InstancedMesh;
  readonly #lamps: PointLight[] = [];
  readonly #room: WebGLRenderTarget;

  constructor(stage: Stage, files: ReadonlyMap<string, Asset>) {
    this.#stage = stage;
    this.#files = files;
    this.materials = new Materials(files.get('atlas.ktx2')!.texture!, files.get('wood.webp')!.texture!);

    // ---- Light
    Object.assign(this.#sun.shadow.camera, { left: -8.2, right: 8.2, top: 8.2, bottom: -8.2, near: 1, far: 26 });
    this.#sun.shadow.bias = -0.0004;
    this.#sun.shadow.normalBias = 0.025;
    this.group.add(this.#sun, this.#sun.target, this.#sky);
    const generator = new PMREMGenerator(stage.renderer);
    const room = new RoomEnvironment();
    this.#room = generator.fromScene(room, 0.04);
    room.dispose();
    generator.dispose();
    stage.scene.environment = this.#room.texture;
    stage.scene.background = this.#back;
    stage.scene.fog = this.#fog;

    // ---- Table and board
    const table = new Mesh(new PlaneGeometry(160, 160).rotateX(-Math.PI / 2));
    const uv = table.geometry.attributes.uv!;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 20, uv.getY(i) * 20);
    table.position.y = TABLE_Y;
    this.#add(table, 'wood', { cast: false, to: this.group });
    this.#tray = this.#put('board.glb', 'tray', 'paint', [0, TABLE_Y, 0]);
    this.#sea = this.#put('board.glb', 'sea', 'water', [0, TABLE_Y, 0], { cast: false });
    this.#put('islands.glb', 'islands', 'paint', [ISLANDS.x, ISLANDS.y, ISLANDS.z]);
    this.#put('dish.glb', 'rim', 'gloss', [DISH.x, DISH.y, DISH.z]);
    this.#put('dish.glb', 'floor', 'paint', [DISH.x, DISH.y, DISH.z], { cast: false });
    this.#plates = this.#makePlates();
    this.#palms();

    // ---- Buildings and owner flags
    const cities = board.tiles.filter(({ type }) => type === 'city').length;
    const row = (style: Style) => BUILDINGS[style].names.map((name) => this.many(`${name}.glb`, 'paint', cities));
    this.#rows = { shops: row('shops'), houses: row('houses') };
    this.#flags = this.many('flag.glb', 'paint', TILES);

    // ---- Around the board
    OBSTACLES.forEach((_, i) => {
      const [file, body] = [['coffee.glb', 'saucer'], ['jar.glb', 'body']][i] as [string, string];
      const thing = new Group();
      this.#put(file, body, 'gloss', [0, TABLE_Y, 0], { to: thing });
      this.#put(file, 'glass', 'glass', [0, TABLE_Y, 0], { cast: false, to: thing });
      this.#beside.add(thing);
    });
    [this.#stalls, this.#lanterns] = this.#market();

    this.#blobs = this.#makeBlobs();
    this.#arrange();
    this.group.add(this.#board, this.#beside);
    stage.scene.add(this.group);
    this.setQuality(stage.level);
    this.setTime(0);
    this.setLanterns(0);
  }

  /** Takes the board off the table, so that something else can stand there under the same light, or puts it back. */
  clear(away: boolean): void {
    this.#board.visible = !away;
    // Meanwhile nobody sees what the cup and the jar throw on the wood, and each of them costs a draw call.
    for (const { children: [body] } of this.#beside.children) body!.castShadow = !away;
  }

  /** Puts this board on the table, with nobody owning anything. The islands and the dish in the middle stay. */
  layOut(route: readonly number[]): void {
    if (route.length === ring.length) return;
    layOut(route);
    this.#owners.fill(null);
    this.#levels.fill(0);
    this.#mortgaged.fill(0);
    for (const mesh of [this.#flags, ...this.#rows.shops, ...this.#rows.houses]) this.#show(mesh, 0);
    for (let tile = 0; tile < TILES; tile++) this.setBlob(tile, 0, 0, 0, 0);
    this.#arrange();
    if (this.#stage.atTable) this.#stage.showTable(0.8); // now that it is larger or smaller
  }

  /** Everything whose place depends on how many tiles there are. */
  #arrange(): void {
    this.#tray.scale.set((edge * 2 + 1.3) / TRAY, 1, (edge * 2 + 1.3) / TRAY);
    this.#sea.scale.set((edge * 2 - 1.15) / SEA, 1, (edge * 2 - 1.15) / SEA);
    OBSTACLES.forEach(({ x, z }, i) => this.#beside.children[i]!.position.set(x, 0, z));
    this.#layPlates();
    this.#placeMarket();
  }

  /** How far the match is, from 0 to 1. */
  setTime(progress: number): void {
    const light = lightAt(progress);
    this.#sun.color.copy(light.sunColor);
    this.#sun.intensity = light.sun;
    this.#sun.position.set(light.x, light.height, light.z).setLength(13);
    this.#sky.color.copy(light.sky);
    this.#sky.groundColor.copy(light.ground);
    this.#sky.intensity = light.fill;
    this.#back.copy(light.back);
    this.#fog.color.copy(light.back);
    this.#stage.scene.environmentIntensity = light.reflections;
    this.#stage.renderer.toneMappingExposure = light.exposure;
    this.materials.windows.set('#FFAE35').multiplyScalar(light.windows);
    this.#stage.setGlow(Math.min(light.windows, 1));
    this.#stage.touch();
  }

  /** Which part of the lanterns on the night market burns: 0 is none, 1 is all. They come on one after another. */
  setLanterns(part: number): void {
    const tint = this.#lanterns.geometry.getAttribute('tint') as InstancedBufferAttribute;
    const burning = Math.round(part * this.#lanterns.count);
    for (let i = 0; i < this.#lanterns.count; i++) {
      const light = i < burning ? 1 : 0.025;
      tint.setXYZ(i, light, light, light);
    }
    tint.needsUpdate = true;
    for (const lamp of this.#lamps) lamp.intensity = part * 3.4;
    this.#stage.touch();
  }

  /** The seat of the owner, or null for the bank. */
  setOwner(tile: number, seat: number | null): void {
    this.#owners[tile] = seat;
    this.#setField(tile, 1);
    this.#showFlags();
  }

  #showFlags(): void {
    let count = 0;
    const tint = this.#flags.geometry.getAttribute('tint') as InstancedBufferAttribute;
    this.#owners.forEach((owner, index) => {
      if (owner === null) return;
      this.#flags.setMatrixAt(count, this.#flagAt(index));
      this.#paint(tint, count++, PLAYER_COLORS[owner]!);
    });
    this.#show(this.#flags, count);
  }

  /** Klasik has houses and hotels, the other modes shops. */
  setHouses(on: boolean): void {
    const style = on ? 'houses' : 'shops';
    if (style === this.#style) return;
    this.#levels.forEach((level, tile) => level && this.setLevel(tile, 0));
    this.#style = style;
  }
  #style: Style = 'shops';
  get #buildings(): readonly InstancedMesh[] {
    return this.#rows[this.#style];
  }

  /** 0 for none, then what BUILDINGS says. */
  setLevel(tile: number, level: number): void {
    this.#levels[tile] = level;
    this.#setField(tile, 1);
    this.#buildings.forEach((mesh, kind) => {
      let count = 0;
      const tint = mesh.geometry.getAttribute('tint') as InstancedBufferAttribute;
      this.#levels.forEach((built, index) => {
        if (built !== kind + 1) return;
        mesh.setMatrixAt(count, this.onTile(index, 0, PLATE_TOP, BUILDING_BACK));
        this.#paint(tint, count++, tileColor(index));
      });
      this.#show(mesh, count);
    });
    this.#showFlags(); // up to the roof, or down again
    const { x, z } = this.#at.setFromMatrixPosition(this.onTile(tile, 0, 0, BUILDING_BACK));
    this.setBlob(tile, x, PLATE_TOP + 0.004, z, level ? 0.46 : 0);
  }

  ownerOf(tile: number): number | null {
    return this.#owners[tile]!;
  }
  levelOf(tile: number): number {
    return this.#levels[tile]!;
  }
  isMortgaged(tile: number): boolean {
    return this.#mortgaged[tile] === 1;
  }

  /** A mortgaged tile loses the colour of its rim. */
  setMortgaged(tile: number, mortgaged: boolean): void {
    this.#mortgaged[tile] = mortgaged ? 1 : 0;
    const tint = this.#plates.geometry.getAttribute('tint') as InstancedBufferAttribute;
    this.#paint(tint, ring.indexOf(tile), mortgaged ? '#8A8F9C' : tileColor(tile));
    tint.needsUpdate = true;
  }

  /** The part of a plate in the owner's colour, from nothing to its full size. */
  #setField(tile: number, size: number): void {
    const owned = this.#plates.geometry.getAttribute('owned') as InstancedBufferAttribute;
    owned.setXYZ(ring.indexOf(tile), this.#owners[tile] ?? -1, size, this.#levels[tile] ? 1 : 0);
    owned.needsUpdate = true;
  }

  /** The size of a tile's flag, with the colour below it, or of its building, while it comes or goes. Any change of owner or level makes it 1 again. */
  setSize(what: 'flag' | 'building', tile: number, size: number): void {
    const [flag, building] = what === 'flag' ? [size, 1] : [1, size];
    const level = this.#levels[tile]!;
    const mesh = this.#buildings[level - 1];
    let [flags, buildings] = [0, 0];
    for (let index = 0; index < tile; index++) {
      if (this.#owners[index] !== null) flags++;
      if (this.#levels[index] === level) buildings++;
    }
    if (this.#owners[tile] !== null) {
      this.#setField(tile, MathUtils.clamp(flag, 0, 1));
      this.#flags.setMatrixAt(flags, this.#flagAt(tile, flag, building));
      this.#flags.instanceMatrix.needsUpdate = true;
    }
    if (mesh) {
      mesh.setMatrixAt(buildings, this.onTile(tile, 0, PLATE_TOP, BUILDING_BACK).scale(this.#at.setScalar(Math.max(building, 0.001))));
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.#stage.touch();
  }

  /** Turns a plate over, away from the reader. At 0 and after a full turn it lies flat. */
  flip(tile: number, angle: number): void {
    this.#plates.setMatrixAt(ring.indexOf(tile), this.onTile(tile, 0, Math.abs(Math.sin(angle)) * 0.5, 0).multiply(this.#tilt.makeRotationX(angle)));
    this.#plates.instanceMatrix.needsUpdate = true;
  }

  /** What a click on a tile can hit. */
  get tiles(): readonly InstancedMesh[] {
    return (this.#clickable ??= [this.#plates, ...this.#rows.shops, ...this.#rows.houses]);
  }
  #clickable: InstancedMesh[] | null = null;

  /** In the corner of the tile, or on the roof of what stands there: seen from the other side of the board, that hides the tile. */
  #flagAt(tile: number, size = 1, building = 1): Matrix4 {
    const level = this.#levels[tile]!;
    const at = level ? this.onTile(tile, -0.04, PLATE_TOP + BUILDINGS[this.#style].feet[level - 1]! * building, BUILDING_BACK) : this.onTile(tile, -0.385, PLATE_TOP, 0.385);
    return at.scale((level ? this.#at.set(3.9, 3.1, 3.1) : this.#at.setScalar(1)).multiplyScalar(Math.max(size, 0.001)));
  }

  /** A soft shadow for level Rendah. The first slots, up to TILES, belong to the tiles' buildings, the rest to whatever moves. */
  setBlob(slot: number, x: number, y: number, z: number, radius: number): void {
    this.#blobs.setMatrixAt(slot, this.#matrix.makeScale(radius * 2, 1, radius * 2).setPosition(x, y, z));
    this.#blobs.instanceMatrix.needsUpdate = true;
  }
  static readonly FREE_BLOBS = TILES;

  /** A place on a tile: x along its near edge, z towards the reader. Returns a shared matrix. */
  onTile(index: number, x: number, y: number, z: number): Matrix4 {
    const spot = spotOf(index);
    this.#matrix.makeRotationFromQuaternion(this.#turn.setFromAxisAngle(UP, spot.turn));
    const at = this.#at.set(x, y, z).applyQuaternion(this.#turn);
    return this.#matrix.setPosition(spot.x + at.x, at.y, spot.z + at.z);
  }
  readonly #matrix = new Matrix4();
  readonly #tilt = new Matrix4();
  readonly #turn = new Quaternion();
  readonly #at = new Vector3();
  readonly #color = new Color();

  /** Puts a loaded model into the world with the game's own materials. */
  adopt(object: Object3D, parent = this.group): void {
    object.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      const kind = (part.material as Material).name;
      part.userData.kind = kind === 'gloss' || kind === 'glass' ? kind : 'paint';
      part.castShadow = part.receiveShadow = true;
      part.material = this.materials.get(part.userData.kind as MaterialKind, this.#stage.level.clearcoat);
    });
    parent.add(object);
  }

  update(): void {
    // The haze starts behind the board, however far away the camera is.
    this.#fog.near = this.#stage.rig.distance + 6;
    this.#fog.far = this.#stage.rig.distance + 26;
  }

  setQuality(level: Level): void {
    this.group.traverse((object) => {
      if (object instanceof Mesh && object.userData.kind) object.material = this.materials.get(object.userData.kind as MaterialKind, level.clearcoat);
    });
    this.#blobs.visible = level.shadow === 0;
    this.#sun.castShadow = level.shadow > 0;
    this.#sun.shadow.mapSize.setScalar(level.shadow || 512);
    this.#sun.shadow.map?.dispose();
    this.#sun.shadow.map = null;
  }

  /** Bytes on the graphics card for textures the game loads or draws once; frame buffers depend on the screen. */
  textureBytes(): number {
    let bytes = 0;
    for (const { texture } of this.#files.values()) {
      if (texture) bytes += (texture.image as ImageBitmap).width * (texture.image as ImageBitmap).height * 4 * (4 / 3); // with mipmaps
    }
    const { width, height } = this.#sun.shadow.mapSize;
    return bytes + this.#room.width * this.#room.height * 8 + (this.#sun.castShadow ? width * height * 4 : 0);
  }

  dispose(): void {
    const { scene } = this.#stage;
    scene.remove(this.group);
    scene.environment = scene.background = scene.fog = null;
    this.group.traverse((object) => {
      if (object instanceof Mesh) object.geometry.dispose();
      if (object instanceof InstancedMesh) object.dispose();
    });
    (this.#blobs.material as Material).dispose();
    this.materials.dispose();
    this.#sun.dispose(); // with its shadow map
    this.#room.dispose();
  }

  // ---------------------------------------------------------------- Building the scene

  #add(mesh: Mesh, kind: MaterialKind, { cast = true, to = this.#board }: Placing = {}): void {
    mesh.userData.kind = kind;
    mesh.material = this.materials.get(kind, this.#stage.level.clearcoat);
    mesh.castShadow = cast;
    mesh.receiveShadow = kind !== 'glass';
    to.add(mesh);
  }

  #put(file: string, part: string, kind: MaterialKind, [x, y, z]: [number, number, number], options?: Placing): Mesh {
    const mesh = new Mesh(partOf(this.#files.get(file)!, part));
    mesh.position.set(x, y, z);
    this.#add(mesh, kind, options);
    return mesh;
  }

  /** Many copies of one model in one draw call, none of them shown yet. */
  many(file: string, kind: MaterialKind, capacity: number, { files = this.#files, ...options }: Placing & { files?: ReadonlyMap<string, Asset> } = {}): InstancedMesh {
    const geometry = shallow(partOf(files.get(file)!));
    geometry.setAttribute('tint', new InstancedBufferAttribute(new Float32Array(capacity * 3), 3));
    const mesh = new InstancedMesh(geometry, undefined, capacity);
    mesh.name = file.split('.')[0]!;
    mesh.count = 0;
    mesh.visible = false;
    this.#add(mesh, kind, options);
    return mesh;
  }

  #show(mesh: InstancedMesh, count: number): void {
    mesh.count = count;
    mesh.visible = count > 0;
    mesh.instanceMatrix.needsUpdate = true;
    (mesh.geometry.getAttribute('tint') as InstancedBufferAttribute).needsUpdate = true;
    if (count > 0) mesh.computeBoundingSphere(); // or culling would hide what has just moved into view
    this.#stage.touch();
  }

  #paint(attribute: InstancedBufferAttribute, index: number, color: string): void {
    const { r, g, b } = this.#color.set(color);
    attribute.setXYZ(index, r, g, b);
  }

  #makePlates(): InstancedMesh {
    const plates = this.many('plate.glb', 'enamel', TILES, { cast: false });
    for (const name of ['mark', 'owned']) plates.geometry.setAttribute(name, new InstancedBufferAttribute(new Float32Array(TILES * 3), 3));
    return plates;
  }

  /** The first plate is the first on the way around the board, and so on. */
  #layPlates(): void {
    const [mark, owned, tint] = ['mark', 'owned', 'tint'].map((name) => this.#plates.geometry.getAttribute(name) as InstancedBufferAttribute) as [InstancedBufferAttribute, InstancedBufferAttribute, InstancedBufferAttribute];
    ring.forEach((index, slot) => {
      const tile = board.tiles[index]!;
      const word = tile.type === 'tax' ? 'pajak' : tile.id.split('-')[0]!;
      const sign = SIGNS[word];
      const region = 'region' in tile && tile.region ? REGIONS.indexOf(tile.region as Region) : -1;
      mark.setXYZ(slot, LETTERED.findIndex(({ name }) => name === tile.name), region, sign ? ICONS.indexOf(sign) : -1);
      owned.setXYZ(slot, -1, -1, -1);
      this.#paint(tint, slot, tileColor(index));
      this.#plates.setMatrixAt(slot, this.onTile(index, 0, 0, 0));
    });
    mark.needsUpdate = owned.needsUpdate = true;
    this.#show(this.#plates, ring.length);
  }

  #palms(): void {
    // On the beaches: longitude and latitude, as in the model of the islands.
    const beaches = [[97.2, 4.6], [99.4, 0.7], [102, -3.2], [104.9, -5.3], [106.4, -6.7], [109.4, -6.6], [112.2, -6.9], [109.6, 0.9], [112.8, 1.9], [116.9, 3.4], [115.2, -3.2], [111.4, -2.6], [119.8, -4.9], [122.6, -4.2], [124.6, 1], [131.4, -0.8], [133, -3.4], [137, -2.2], [140.4, -7.6], [117.6, -8.7], [121.4, -8.7], [126, -9.2]];
    const palms = this.many('palm.glb', 'paint', beaches.length);
    beaches.forEach(([lon, lat], i) => {
      this.#matrix.makeRotationY(i * 2.4).scale(this.#at.setScalar(0.9 + (i % 4) * 0.12));
      palms.setMatrixAt(i, this.#matrix.setPosition(ISLANDS.x + (lon! - 118.2) * 0.142, ISLANDS.y + 0.15, ISLANDS.z - (lat! + 2.3) * 0.25));
    });
    this.#show(palms, beaches.length);
  }

  /** The night market in the corner: stalls, strings of lanterns, and the only lamps in the scene. */
  #market(): [Mesh, InstancedMesh] {
    const stalls = new Mesh(partOf(this.#files.get('market.glb')!));
    this.#add(stalls, 'paint');
    for (let i = 0; i < 2; i++) {
      const lamp = new PointLight('#FF9B45', 0, 3.4, 1.6);
      this.#lamps.push(lamp);
      this.group.add(lamp);
    }
    return [stalls, this.many('lantern.glb', 'paint', 20, { cast: false })];
  }

  #placeMarket(): void {
    const tile = board.tiles.findIndex(({ id }) => id === 'pasar-malam');
    this.onTile(tile, 0, PLATE_TOP, 0).decompose(this.#stalls.position, this.#stalls.quaternion, this.#stalls.scale);
    const corners = [[-0.4, -0.4], [0.4, -0.4], [0.4, 0.4], [-0.4, 0.4]] as const;
    const each = 5;
    corners.forEach(([x, z], side) => {
      const [nextX, nextZ] = corners[(side + 1) % corners.length]!;
      for (let i = 0; i < each; i++) {
        const along = i / each;
        this.#lanterns.setMatrixAt(side * each + i, this.onTile(tile, x + (nextX - x) * along, 0.6 - Math.sin(along * Math.PI) * 0.12, z + (nextZ - z) * along));
      }
    });
    this.#show(this.#lanterns, corners.length * each);
    this.#lamps.forEach((lamp, i) => lamp.position.setFromMatrixPosition(this.onTile(tile, i ? 0.3 : -0.3, 0.75, i ? 0.3 : -0.3)));
  }

  #makeBlobs(): InstancedMesh {
    const capacity = TILES + 12;
    const material = new MeshBasicMaterial({ color: '#0d0a18', transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    material.defines = { USE_UV: '' };
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= 1.0 - smoothstep(0.1, 0.5, length(vUv - 0.5));');
    };
    const blobs = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material, capacity);
    blobs.instanceMatrix.setUsage(DynamicDrawUsage);
    blobs.frustumCulled = false; // a single small call that is nearly always in view
    for (let i = 0; i < capacity; i++) blobs.setMatrixAt(i, this.#matrix.makeScale(0, 0, 0));
    this.group.add(blobs);
    return blobs;
  }
}
