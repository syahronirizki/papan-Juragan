// Writes every model and texture of the game from code, and the list of all assets: npm run assets
import { Document, Logger, NodeIO, type GLTF, type Material, type Node, type TypedArray } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { quantize, reorder, weld } from '@gltf-transform/functions';
import { createDefaultContainer, KHR_DF_MODEL_RGBSDA, KHR_DF_PRIMARIES_UNSPECIFIED, KHR_DF_TRANSFER_LINEAR, VK_FORMAT_R8G8B8A8_UNORM, write } from 'ktx-parse';
import { MeshoptEncoder } from 'meshoptimizer';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { Euler, Quaternion } from 'three';
import { ATLAS } from '../../apps/web/src/scene/layout.ts';
import { pack } from '../../apps/web/src/scene/recording.ts';
import { throwDice } from '../../apps/web/src/scene/throw.ts';
import { MODELS, type Clip, type Model } from './models.ts';
import type { Kind, Part, Vec3 } from './shapes.ts';
import { EFFECTS } from './sound/effects.ts';
import { MUSIC } from './sound/music.ts';
import { drawTextures } from './textures.ts';

const out = fileURLToPath(new URL('../../apps/web/src/assets/', import.meta.url));

/** The look in any other glTF viewer. The game replaces these by name with its own shared materials. */
const MATERIALS: Record<Kind, (material: Material) => Material> = {
  paint: (m) => m.setRoughnessFactor(0.75),
  gloss: (m) => m.setRoughnessFactor(0.3),
  enamel: (m) => m.setRoughnessFactor(0.32),
  water: (m) => m.setRoughnessFactor(0.2),
  glass: (m) => m.setRoughnessFactor(0.04).setAlphaMode('BLEND').setBaseColorFactor([1, 1, 1, 0.22]).setDoubleSided(true),
};

async function writeModel(name: string, model: Model): Promise<{ bytes: Uint8Array; triangles: number }> {
  const doc = new Document().setLogger(new Logger(Logger.Verbosity.WARN));
  const buffer = doc.createBuffer();
  const list = (type: GLTF.AccessorType, array: TypedArray) =>
    doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const materials = new Map<Kind, Material>();
  const material = (kind: Kind) => {
    if (!materials.has(kind)) materials.set(kind, MATERIALS[kind](doc.createMaterial(kind).setMetallicFactor(0)));
    return materials.get(kind)!;
  };

  const mesh = (part: Part) => {
    const primitive = doc
      .createPrimitive()
      .setMaterial(material(part.kind))
      .setIndices(list('SCALAR', new Uint16Array(part.index)))
      .setAttribute('POSITION', list('VEC3', new Float32Array(part.position)))
      .setAttribute('NORMAL', list('VEC3', new Float32Array(part.normal)))
      .setAttribute('COLOR_0', list('VEC3', Uint16Array.from(part.color, (c) => Math.round(c * 65535))).setNormalized(true))
      .setAttribute('_SURFACE', list('VEC4', Uint8Array.from(part.surface, (s) => Math.round(s * 255))).setNormalized(true));
    if (part.kind === 'enamel') primitive.setAttribute('TEXCOORD_0', list('VEC2', new Float32Array(part.uv)));
    return doc.createMesh(name).addPrimitive(primitive);
  };

  const root = doc.createNode(name);
  const nodes = new Map<string, Node>();
  for (const [key, part] of Object.entries(model.parts)) {
    const node = doc.createNode(key).setMesh(mesh(part)).setTranslation(part.pivot);
    nodes.set(key, node);
    // Wheels and heads move along with the body.
    (key !== 'body' && model.clips ? nodes.get('body')! : root).addChild(node);
  }

  for (const [clip, moves] of Object.entries(model.clips ?? {})) {
    const animation = doc.createAnimation(clip);
    const track = (node: Node, path: 'translation' | 'rotation' | 'scale', times: number[], values: number[]) => {
      const sampler = doc
        .createAnimationSampler()
        .setInput(list('SCALAR', new Float32Array(times)))
        .setOutput(list(path === 'rotation' ? 'VEC4' : 'VEC3', new Float32Array(values)))
        .setInterpolation('LINEAR');
      animation.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
    };
    const turn = (x: number, y: number, z: number) => new Quaternion().setFromEuler(new Euler(x, y, z)).toArray();
    const { body, rest }: Clip = moves;
    // Every clip has every track, so that fading from one to another never leaves a part behind.
    const move = body.move ?? [[0, 0]];
    const stretch = body.stretch ?? [[0, 1]];
    const turns = body.turn ?? [[0, 0, 0, 0]];
    const node = nodes.get('body')!;
    track(node, 'translation', move.map(([t]) => t), move.flatMap(([, y]) => [0, y, 0]));
    track(node, 'scale', stretch.map(([t]) => t), stretch.flatMap(([, y]) => [1 / Math.sqrt(y), y, 1 / Math.sqrt(y)]));
    track(node, 'rotation', turns.map(([t]) => t), turns.flatMap(([, x, y, z]) => turn(x, y, z)));
    for (const [key, other] of nodes)
      if (key !== 'body') track(other, 'rotation', (rest ?? [[0, 0, 0, 0]]).map(([t]) => t), (rest ?? [[0, 0, 0, 0]]).flatMap(([, x, y, z]) => turn(x, y, z)));
  }

  doc.createScene(name).addChild(root);
  // Positions stay as they are: quantising them would put a scale on every node.
  await doc.transform(weld(), reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ pattern: /^NORMAL$/, cleanup: false }));
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  const triangles = Object.values(model.parts).reduce((sum, part) => sum + part.index.length / 3, 0);
  return { bytes: await io.writeBinary(doc), triangles };
}

const vec = (part: Part): Vec3[] => Array.from({ length: part.position.length / 3 }, (_, i) => part.position.slice(i * 3, i * 3 + 3) as Vec3);

/**
 * KTX2 with plain pixels; the graphics card makes the mipmaps. No block compression: it damages distances, and the
 * decoder for it needs `eval`, which our Content-Security-Policy forbids. Browsers unpack gzip themselves.
 */
function packKtx2(pixels: Uint8Array, size: number): Uint8Array {
  const file = createDefaultContainer();
  file.vkFormat = VK_FORMAT_R8G8B8A8_UNORM;
  file.typeSize = 1;
  file.pixelWidth = file.pixelHeight = size;
  file.levelCount = 0; // "make them yourself"
  file.levels = [{ levelData: pixels, uncompressedByteLength: pixels.length }];
  Object.assign(file.dataFormatDescriptor[0]!, {
    colorModel: KHR_DF_MODEL_RGBSDA,
    colorPrimaries: KHR_DF_PRIMARIES_UNSPECIFIED, // distances, not colours
    transferFunction: KHR_DF_TRANSFER_LINEAR,
    texelBlockDimension: [0, 0, 0, 0],
    bytesPlane: [4, 0, 0, 0, 0, 0, 0, 0],
    samples: [0, 1, 2, 15].map((channelType, i) => ({ bitOffset: i * 8, bitLength: 7, channelType, samplePosition: [0, 0, 0, 0], sampleLower: 0, sampleUpper: 255 })),
  });
  return write(file);
}

function sizeOf(model: Model): number[] {
  const points = Object.values(model.parts).flatMap((part) => vec(part).map((p) => p.map((v, axis) => v + part.pivot[axis]!)));
  return [0, 1, 2].map((axis) => {
    const along = points.map((p) => p[axis]!);
    return Number((Math.max(...along) - Math.min(...along)).toFixed(2));
  });
}

await MeshoptEncoder.ready;
await mkdir(out, { recursive: true });
for (const file of await readdir(out)) if (/\.(glb|bin|webp)$/.test(file)) await rm(out + file);

const manifest: Record<string, { bytes: number; stage: string; size?: number[]; pieces?: number }> = {};
const rows: string[] = [];
const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} kB`;

const [textures] = await Promise.all([
  drawTextures(),
  ...Object.entries(MODELS).map(async ([name, model]) => {
    const { bytes } = await writeModel(name, model);
    await writeFile(`${out}${name}.glb`, bytes);
    manifest[`${name}.glb`] = { bytes: bytes.length, stage: model.stage, size: sizeOf(model) }; // the size is for the stand-in
  }),
]);
// One layer after the other packs to less than half of what it takes when they are mixed. The page mixes them again: "mix" in scene/assets.ts.
const lettering = packKtx2(textures.atlas, ATLAS.size);
const start = Number(new DataView(lettering.buffer, lettering.byteOffset).getBigUint64(80, true));
const layers = lettering.slice();
const points = ATLAS.size ** 2;
for (let layer = 0; layer < 4; layer++) for (let i = 0; i < points; i++) layers[start + layer * points + i] = lettering[start + i * 4 + layer]!;
const atlas = gzipSync(layers, { level: 9 });
const PIECES = 4;
for (let i = 0; i < PIECES; i++) await writeFile(`${out}atlas.ktx2.${i}.bin`, atlas.subarray(Math.ceil((atlas.length * i) / PIECES), Math.ceil((atlas.length * (i + 1)) / PIECES)));
await writeFile(`${out}wood.webp`, textures.wood);
manifest['atlas.ktx2'] = { bytes: atlas.length, stage: 'board', pieces: PIECES };
manifest['wood.webp'] = { bytes: textures.wood.length, stage: 'board' };

// The physics engine of the page, not the older one that three's types bring along.
const { default: rapier } = createRequire(new URL('../../apps/web/package.json', import.meta.url))('@dimforge/rapier3d-compat') as { default: Parameters<typeof throwDice>[0] };
await rapier.init();
let state = 11;
const random = () => (state = (state * 48271) % 2147483647) / 2147483647; // the same throws every time
const throws = gzipSync(pack(Array.from({ length: 100 }, () => throwDice(rapier, random))), { level: 9 });
await writeFile(`${out}throws.bin`, throws);
manifest['throws.bin'] = { bytes: throws.length, stage: 'dice' };

const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)));
await writeFile(`${out}manifest.json`, `${JSON.stringify(sorted, null, 2)}\n`);

for (const [name, model] of Object.entries(MODELS)) {
  const parts = Object.values(model.parts);
  const triangles = parts.reduce((sum, part) => sum + part.index.length / 3, 0);
  rows.push(`| \`${name}.glb\` | ${triangles} | ${sizeOf(model).map((n) => n.toFixed(2)).join(' × ')} | ${kb(manifest[`${name}.glb`]!.bytes)} | ${Object.keys(model.clips ?? {}).join(', ')} |`);
}
const sounds = JSON.parse(await readFile(new URL('../../apps/web/src/sounds/sounds.json', import.meta.url), 'utf8')) as Record<string, { bytes: number }>;
const noise = Object.values(sounds).reduce((sum, { bytes }) => sum + bytes, 0);
const soundRow = (file: string, about: string, loudness: number) => `| \`${file}\` | ${about} | ${loudness} | ${kb(sounds[file]!.bytes)} |`;
const total = Object.values(manifest).reduce((sum, { bytes }) => sum + bytes, 0);
await writeFile(
  fileURLToPath(new URL('../../docs/ASSETS.md', import.meta.url)),
  `# Assets

Written by \`npm run assets\`; do not edit by hand. \`npm run assets:check\` tests the files against the budgets.

**Origin:** every model, texture, sound and melody is original work, written as code for this project in [tools/assets](../tools/assets). Nothing was downloaded, scanned, recorded or generated by an image, 3D or music model. The only outside material is lettering:

- Bagel Fat One and Plus Jakarta Sans, both under the SIL Open Font License 1.1, from the \`@fontsource\` packages.

**Total download:** ${kb(total)}, and ${kb(noise)} of sound once the board is there.

## Models

GLB with Meshopt compression. 1 unit is 1 tile, forward is +z, and the origin is on the ground in the middle, except for the die, which turns around its middle.

| File | Triangles | Size (x × y × z) | Bytes | Clips |
|---|---|---|---|---|
${rows.join('\n')}

## Textures

| File | Size | Bytes | Content |
|---|---|---|---|
| \`atlas.ktx2\` | ${ATLAS.size} × ${ATLAS.size}, plain RGBA, one layer after the other, gzip, in ${PIECES} pieces | ${kb(atlas.length)} | Distance to the nearest edge, so lettering stays sharp at any zoom. Red: tile names. Green: prices. Blue: rim patterns and icons |
| \`wood.webp\` | 512 × 512 | ${kb(textures.wood.length)} | Table planks, tiling |

## Dice

\`throws.bin\`, ${kb(throws.length)}: a hundred throws of two dice, recorded from the physics engine sixty times a second. The page shows them as they are and in the mirror, which makes two hundred. How they are packed is in \`apps/web/src/scene/recording.ts\`.

## Sound

Instruments, effects and scores are in [tools/assets/sound](../tools/assets/sound). \`node tools/assets/sound/listen.ts\` makes a page to hear them all. Loudness is in LUFS: for music the whole piece, for effects the loudest fifth of a second.

| File | What it is | Loudness | Bytes |
|---|---|---|---|
${[...Object.entries(MUSIC).map(([name, { about, loudness }]) => soundRow(`${name}.webm`, about, loudness)), ...Object.entries(EFFECTS).map(([name, { about, loudness }]) => soundRow(`${name}.wav`, about, loudness))].join('\n')}
`,
);
console.log(`${Object.keys(manifest).length} files, ${kb(total)}`);
