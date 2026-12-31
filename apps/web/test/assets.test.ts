// `npm run assets:check`: every file the game downloads, against the budgets of PRD section 5.7.
import { NodeIO, getBounds, type Document } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
// @ts-expect-error: the package has no types
import validator from 'gltf-validator';
import { read, VK_FORMAT_R8G8B8A8_UNORM } from 'ktx-parse';
import { MeshoptDecoder } from 'meshoptimizer';
import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import { PIECES, PLAZA } from '@juragan/protocol';
import { MODELS } from '../../../tools/assets/models.ts';
import { mix, unzip } from '../src/scene/assets.ts';
import { CART, CRATE, PLATFORM, PLAZA_UNITS, RAMP, TREE } from '../src/scene/square.ts';
import { EFFECTS } from '../../../tools/assets/sound/effects.ts';
import { MUSIC } from '../../../tools/assets/sound/music.ts';

const folder = new URL('../src/assets/', import.meta.url);
const file = (name: string) => new Uint8Array(readFileSync(new URL(name, folder)));
const manifest = JSON.parse(readFileSync(new URL('manifest.json', folder), 'utf8')) as Record<string, { bytes: number; stage: string; size?: number[]; pieces?: number }>;
const files = readdirSync(folder).filter((name) => name !== 'manifest.json');
const models = Object.entries(MODELS);

let io: NodeIO;
beforeAll(async () => {
  await MeshoptDecoder.ready;
  io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
});
const open = (name: string): Promise<Document> => io.readBinary(file(`${name}.glb`));

test('the list of files is what lies in the folder, byte for byte', () => {
  const listed = Object.entries(manifest).map(([name, { bytes, pieces }]) => ({ bytes, names: pieces ? Array.from({ length: pieces }, (_, i) => `${name}.${i}.bin`) : [name] }));
  expect(listed.flatMap(({ names }) => names).sort()).toEqual([...files].sort());
  for (const { names, bytes } of listed) expect(names.reduce((sum, name) => sum + file(name).length, 0), names[0]).toBe(bytes);
  expect(files.filter((name) => name.endsWith('.glb')).sort()).toEqual(models.map(([name]) => `${name}.glb`).sort());
});

test('AC-2.7 all files together leave room in the 5 MB before the first roll', () => {
  expect(files.reduce((sum, name) => sum + file(name).length, 0)).toBeLessThan(2_500_000);
});

describe.each(models)('%s', (name, model) => {
  test('AC-8.2 passes the glTF validator', async () => {
    const { issues } = await validator.validateBytes(file(`${name}.glb`));
    expect({ errors: issues.numErrors, warnings: issues.numWarnings, messages: issues.numErrors + issues.numWarnings ? issues.messages : [] }).toEqual({ errors: 0, warnings: 0, messages: [] });
  });

  test('AC-2.7 stays inside its triangle budget', async () => {
    const document = await open(name);
    let triangles = 0;
    for (const mesh of document.getRoot().listMeshes()) for (const part of mesh.listPrimitives()) triangles += part.getIndices()!.getCount() / 3;
    expect(triangles).toBeGreaterThan(0);
    expect(triangles).toBeLessThanOrEqual(model.maxTriangles);
  });

  test('AC-1.7 stands on the ground in tile units, with nothing scaled or turned', async () => {
    const document = await open(name);
    for (const node of document.getRoot().listNodes()) {
      expect(node.getScale()).toEqual([1, 1, 1]);
      expect(node.getRotation()).toEqual([0, 0, 0, 1]);
    }
    const { min, max } = getBounds(document.getRoot().listScenes()[0]!);
    expect(min[1]).toBeCloseTo('centred' in model && model.centred ? -max[1] : 0, 1);
    // A flag stands on its pole, not on the middle of its cloth.
    if (name !== 'flag') for (const axis of [0, 2]) expect(Math.abs(min[axis]! + max[axis]!)).toBeLessThan(0.35 * (max[axis]! - min[axis]!) + 0.05);
    expect(manifest[`${name}.glb`]!.size!.every((side, axis) => Math.abs(side - (max[axis]! - min[axis]!)) < 0.02)).toBe(true);
  });

  test('AC-8.6 is packed with meshopt and carries what the shared materials read', async () => {
    const document = await open(name);
    expect(document.getRoot().listExtensionsUsed().map(({ extensionName }) => extensionName)).toContain('EXT_meshopt_compression');
    for (const mesh of document.getRoot().listMeshes())
      for (const part of mesh.listPrimitives()) {
        expect(part.listSemantics()).toEqual(expect.arrayContaining(['POSITION', 'NORMAL', 'COLOR_0', '_SURFACE']));
        expect(['paint', 'gloss', 'glass', 'water', 'enamel']).toContain(part.getMaterial()!.getName());
      }
  });

  test('shines like a lantern only if it is one, because only those are switched on at nightfall', async () => {
    const document = await open(name);
    let most = 0;
    for (const mesh of document.getRoot().listMeshes())
      for (const part of mesh.listPrimitives()) {
        const surface = part.getAttribute('_SURFACE')!;
        for (let i = 0; i < surface.getCount(); i++) most = Math.max(most, surface.getElement(i, [])[3]!);
      }
    expect(most > 0).toBe(name === 'lantern');
  });
});

describe('the characters', () => {
  test('there are eight to choose from, and each has a model', () => {
    expect(PIECES).toEqual(['becak', 'pinisi', 'angkot', 'gerobak', 'ayam', 'kancil', 'ondel', 'komodo']);
    expect(models.filter(([, { clips }]) => clips).map(([name]) => name)).toEqual([...PIECES]);
  });

  test.each(PIECES)('%s has every movement, and fits on a tile', async (name) => {
    const document = await open(name);
    expect(document.getRoot().listAnimations().map((clip) => clip.getName()).sort()).toEqual(['cheer', 'hop', 'idle', 'slump']);
    const [width, height, depth] = manifest[`${name}.glb`]!.size!;
    expect(width).toBeLessThan(0.6);
    expect(depth).toBeLessThan(0.6);
    expect(height).toBeGreaterThan(0.15);
    expect(height).toBeLessThan(0.6);
  });
});

test('AC-3.2 what stands on the Plaza looks as big as it is solid', () => {
  const size = (name: string) => manifest[`${name}.glb`]!.size!.map((side) => side * PLAZA_UNITS);
  const [crate, stall, ramp, banyan, fence, alun] = [size('crate'), size('stall'), size('ramp'), size('banyan'), size('fence'), size('alun')];
  for (const side of crate) expect(Math.abs(side - CRATE)).toBeLessThan(0.05);
  [CART.width, CART.height, CART.depth].forEach((side, axis) => expect(Math.abs(stall[axis]! - side)).toBeLessThan(0.15));
  [PLATFORM.x + PLATFORM.width / 2 - RAMP.from, PLATFORM.height, PLATFORM.depth].forEach((side, axis) => expect(Math.abs(ramp[axis]! - side)).toBeLessThan(0.15));
  expect(Math.abs(banyan[0]! - TREE.crown * 2)).toBeLessThan(1);
  expect(Math.abs(banyan[1]! - (TREE.crownY + TREE.crown))).toBeLessThan(1);
  expect(Math.abs(fence[0]! - 2)).toBeLessThan(0.3); // twelve pieces on each side, and the width of a post
  expect(alun[0]!).toBeGreaterThan(PLAZA.half * 2);
});

describe('textures', () => {
  test('AC-2.8 AC-8.6 the lettering is 1024 pixels of KTX2, in four pieces of about 100 kB', async () => {
    const pieces = [0, 1, 2, 3].map((i) => file(`atlas.ktx2.${i}.bin`));
    for (const { length } of pieces) expect(length).toBeLessThan(110_000);
    const { pixelWidth, pixelHeight, vkFormat, levels } = read(new Uint8Array(mix(await unzip(Buffer.concat(pieces)))));
    expect([pixelWidth, pixelHeight, vkFormat]).toEqual([1024, 1024, VK_FORMAT_R8G8B8A8_UNORM]);
    expect(levels[0]!.levelData.length).toBe(1024 * 1024 * 4);
  });

  test('AC-2.8 AC-8.6 everything else is WebP of at most 512 pixels', () => {
    const others = files.filter((name) => !name.endsWith('.glb') && !name.endsWith('.bin'));
    expect(others).toEqual(['wood.webp']);
    for (const name of others) {
      const bytes = Buffer.from(file(name));
      expect(bytes.toString('latin1', 0, 4) + bytes.toString('latin1', 8, 16)).toBe('RIFFWEBPVP8X'); // what Chromium writes
      const [width, height] = [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1];
      expect(Math.max(width, height), name).toBeLessThanOrEqual(512);
    }
  });
});
describe('sound', () => {
  const folder = new URL('../src/sounds/', import.meta.url);
  const list = JSON.parse(readFileSync(new URL('sounds.json', folder), 'utf8')) as Record<string, { bytes: number; loop?: [number, number] }>;
  const sizes = new Map(readdirSync(folder).filter((name) => name !== 'sounds.json').map((name) => [name, readFileSync(new URL(name, folder)).length]));

  test('every effect and every piece is there, and all of it together is under 1.5 MB', () => {
    expect([...sizes.keys()].sort()).toEqual([...Object.keys(EFFECTS).map((name) => `${name}.wav`), ...Object.keys(MUSIC).map((name) => `${name}.webm`)].sort());
    expect(Object.fromEntries(Object.entries(list).map(([name, { bytes }]) => [name, bytes]))).toEqual(Object.fromEntries(sizes));
    expect([...sizes.values()].reduce((sum, bytes) => sum + bytes, 0)).toBeLessThan(1_500_000);
    for (const [name, { loop }] of Object.entries(list)) expect(loop !== undefined, name).toBe(name.endsWith('.webm'));
  });

  test.each(Object.keys(EFFECTS))('%s is heard, is not distorted, and ends in silence', (name) => {
    const file = readFileSync(new URL(`${name}.wav`, folder));
    const wave = new Int16Array(file.buffer.slice(file.byteOffset + 44, file.byteOffset + file.length));
    const loudest = wave.reduce((most, x) => Math.max(most, Math.abs(x)), 0) / 32_768;
    expect(loudest).toBeGreaterThan(0.1);
    expect(loudest).toBeLessThan(0.95);
    expect(Math.abs(wave.at(-1)!)).toBeLessThan(200);
  });
});
