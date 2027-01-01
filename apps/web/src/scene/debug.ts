// Scenes for looking and measuring: ?scene=gallery shows every asset, ?scene=stress is the reference scene of PRD section 6.
import { routeFor } from '@juragan/engine';
import { AnimationMixer, Box3, BufferAttribute, Euler, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3, type Object3D } from 'three';
import board from '../../../../spec/board.json';
import type { Asset } from './assets.ts';
import { DISH, PLATE_TOP, ring } from './layout.ts';
import type { Stage } from './stage.ts';
import { shallow, World } from './world.ts';

export interface DebugScene {
  update(delta: number): void;
  dispose(): void;
}

export function gallery(stage: Stage, world: World, files: ReadonlyMap<string, Asset>): DebugScene {
  for (const object of world.group.children) if (object instanceof Mesh && object.userData.kind !== 'wood') object.visible = false;
  const columns = 7;
  const shelf = new Group();
  const own: Mesh[] = [];
  const pictures: MeshBasicMaterial[] = [];
  [...files.values()].forEach((asset, i) => {
    let object: Object3D;
    if (asset.texture) {
      const material = new MeshBasicMaterial({ map: asset.texture });
      const picture = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material);
      own.push(picture);
      pictures.push(material);
      object = new Group().add(picture);
      picture.position.y = 0.02;
    } else {
      object = asset.scene.clone();
      const size = new Box3().setFromObject(object).getSize(new Vector3());
      object.scale.setScalar(Math.min(1.8, 1 / Math.max(size.x, size.y, size.z)));
      world.adopt(object);
      object.traverse((part) => {
        if (!(part instanceof Mesh)) return;
        part.geometry = shallow(part.geometry); // tinted here, so the shared model stays as it was
        part.geometry.setAttribute('tint', new BufferAttribute(new Float32Array(part.geometry.attributes.position!.count * 3).fill(0.25), 3));
        own.push(part);
      });
    }
    object.position.set(((i % columns) - (columns - 1) / 2) * 1.35, object.position.y, (Math.floor(i / columns) - 1.5) * 1.5);
    shelf.add(object);
  });
  world.group.add(shelf);
  stage.rig.go({ x: 0, y: 0, z: 0, distance: 10.5, polar: 0.6, azimuth: 0 }, 0);
  stage.touch();
  return {
    update: () => undefined,
    dispose() {
      world.group.remove(shelf);
      for (const { geometry } of own) geometry.dispose();
      for (const material of pictures) material.dispose();
    },
  };
}

/** Four players, 26 tiles owned, 40 building levels, night, and dice in motion. With `houses` as much as Klasik can have: its larger board, all land owned, 12 hotels and 32 houses. With `landmarks` as much as Normal can: something of every kind, and malls in all other cities. */
export function stress(stage: Stage, world: World, files: ReadonlyMap<string, Asset>, scene = 'stress'): DebugScene {
  const houses = scene === 'houses';
  if (houses) world.layOut(routeFor('klasik'));
  const cities: number[] = [];
  board.tiles.forEach((tile, index) => tile.type === 'city' && cities.push(index));
  const owned = [...cities, ...ring.filter((tile) => ['transport', 'utility'].includes(board.tiles[tile]!.type))].slice(0, houses ? 28 : 26);
  owned.forEach((tile, i) => world.setOwner(tile, i % 4));
  world.setHouses(houses);
  let left = scene === 'stress' ? 40 : Infinity;
  const levels = { houses: [5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 4, 4, 4, 4, 4, 4, 3, 2, 2, 1], landmarks: [5, 3, 2, 1, ...cities.map(() => 4)] }[scene];
  cities.forEach((tile, i) => {
    const level = Math.min(left, levels?.[i] ?? 4 - (i % 4));
    left -= level;
    if (level) world.setLevel(tile, level);
  });
  world.setTime(1);
  world.setLanterns(1);

  const tokens = ['becak', 'pinisi', 'angkot', 'gerobak'].map((piece, i) => {
    const { scene, clips } = files.get(`${piece}.glb`)!;
    world.adopt(scene);
    const mixer = new AnimationMixer(scene);
    const hop = clips.find(({ name }) => name === 'hop');
    if (hop) mixer.clipAction(hop).play();
    return { scene, mixer, at: i * 9 };
  });
  const dice = [-0.3, 0.3].map((x) => {
    const die = files.get('die.glb')!.scene.clone();
    world.adopt(die);
    return { die, x };
  });
  const turn = new Euler();
  let time = 0;
  return {
    update(delta) {
      time += delta;
      tokens.forEach((token, i) => {
        token.at = (token.at + delta * 2) % ring.length;
        token.scene.matrixAutoUpdate = false;
        token.scene.matrix.copy(world.onTile(ring[Math.floor(token.at)]!, 0.5 - (token.at % 1), PLATE_TOP, 0.25));
        token.mixer.update(delta);
        world.setBlob(World.FREE_BLOBS + i, token.scene.matrix.elements[12]!, PLATE_TOP + 0.004, token.scene.matrix.elements[14]!, 0.24);
      });
      dice.forEach(({ die, x }, i) => {
        die.position.set(DISH.x + x, DISH.y + 0.35 + Math.abs(Math.sin(time * 3 + i)) * 0.6, DISH.z);
        die.setRotationFromEuler(turn.set(time * 5 + i, time * 3, 0));
      });
      stage.touch();
    },
    dispose() {
      for (const { scene, mixer } of tokens) {
        mixer.stopAllAction();
        mixer.uncacheRoot(scene);
        world.group.remove(scene);
        scene.matrixAutoUpdate = true;
      }
      for (const { die } of dice) world.group.remove(die);
    },
  };
}
