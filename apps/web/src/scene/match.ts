// A match on the board. It plays what happened, and afterwards makes sure that the board shows what the server says.
import { BASIC_ROUTE, routeOf, RULES, rulesOf, type GameEvent, type PublicState } from '@juragan/engine';
import { BoxGeometry, Color, CylinderGeometry, Group, InstancedBufferAttribute, InstancedMesh, MathUtils, Matrix4, Mesh, MeshBasicMaterial, Quaternion, Raycaster, RingGeometry, Vector2, Vector3 } from 'three';
import { LAMP, PLAYER_COLORS, tileColor } from '../colors.ts';
import manifest from '../assets/manifest.json';
import { soundOf, type Effect } from '../sound.ts';
import { fetchAsset, unzip, type Asset, type FileInfo } from './assets.ts';
import { Bubbles } from './bubbles.ts';
import { diceView, tileView } from './camera.ts';
import { daytime, NIGHT } from './daytime.ts';
import { knocksOf, poseOf, secondsOf, tumble, turnFor, type Throw } from './dice.ts';
import { pointOn, PLATE_TOP, ring, spotOf, tileAt, TILES } from './layout.ts';
import { dyed } from './materials.ts';
import { arc, Motion, pop, smooth } from './motion.ts';
import { Thrower, unpack } from './recording.ts';
import { FLOOR } from './throw.ts';
import { Tokens } from './tokens.ts';
import { Total } from './total.ts';
import type { World } from './world.ts';
import type { Stage } from './stage.ts';

type Dice = readonly [number, number];
export interface Cast {
  /** The token of each player, in turn order. */
  pieces: readonly string[];
  /** The player at this screen, or -1 for someone who only watches. */
  me: number;
  /** The last throw, or null before the first. */
  dice: Dice | null;
}

const COINS = 14;
const MARKET = 18;
const JAM = 9;
const MIDDLE = new Vector3(0, 0.4, 0);
const FLAKES = 110;
/** As much as two laps around the board bring in, in most modes. About one rent in ten is that high. */
const BIG_RENT = RULES.salary * 2;
/** Heard when something lands, and not when it sets off. */
const HEARD_LATER = new Set<GameEvent['type']>(['diceRolled', 'tokenMoved', 'salaryPaid', 'received', 'paid', 'potCollected', 'bought', 'auctionEnded', 'built', 'sold', 'mortgaged', 'redeemed']);
type Hear = (loudness?: number) => void;

export class MatchView {
  readonly motion = new Motion();
  /** How often the board was wrong after everything had been played. Anything but 0 is a mistake in an animation. */
  corrections = 0;
  /** Called with the tile someone clicked, or null for a click beside the ring. */
  onPick: ((tile: number | null) => void) | null = null;
  /** Called when the camera moved, so that what the mouse pointed at may be somewhere else now. */
  onAway: (() => void) | null = null;
  /** The word below the total of two equal dice. */
  doubles: () => string = () => '';
  /** Called for every sound, at the moment it belongs to. */
  hear: (name: Effect, loudness?: number) => void = () => {};
  /** Called when night falls, and when it is day again because another match began. */
  onNight: ((night: boolean) => void) | null = null;

  readonly #stage: Stage;
  readonly #world: World;
  readonly #files: ReadonlyMap<string, Asset>;
  readonly #thrower = new Thrower(async () => unpack(new Uint8Array(await unzip(await fetchAsset('throws.bin', manifest['throws.bin'] as FileInfo)))));
  readonly #dice: Group[];
  readonly #total: Total;
  readonly #coins: InstancedMesh;
  readonly #stamp: Mesh;
  readonly #card: Group;
  readonly #confetti: InstancedMesh;
  readonly #bubbles: Bubbles;
  readonly #lamp = new MeshBasicMaterial({ color: LAMP });
  readonly #frame: Mesh;
  readonly #ring: Mesh;
  readonly #raycaster = new Raycaster();
  readonly #focus = new Vector3(0, 0.1, 0);
  /** Where the camera was when the mouse pointed at a tile. */
  readonly #pointedFrom = new Vector3();
  #pointing = false;
  #tokens: Tokens | null = null;
  #cast: Cast = { pieces: [], me: -1, dice: null };
  #state: PublicState | null = null;
  #active = -1;
  #time = 0;
  #night = false;
  /** The last thing this class told the camera. Any other order since then came from the player. */
  #order = -1;
  /** The player wants to see the whole board until their own turn. */
  #held = false;
  #followsAll = true;

  constructor(stage: Stage, world: World, files: ReadonlyMap<string, Asset>) {
    this.#stage = stage;
    this.#world = world;
    this.#files = files;
    this.#dice = [0, 1].map((i) => {
      const die = files.get('die.glb')!.scene.clone();
      die.name = `die-${i}`;
      die.visible = false;
      world.adopt(die);
      return die;
    });
    this.#total = new Total(world.group, () => stage.rig.calm);
    stage.onCamera = (camera) => {
      this.#total.stay(camera);
      const { width, height, pixelRatio } = stage.metrics;
      this.#bubbles.stay(camera, width / pixelRatio, height / pixelRatio, stage.area);
    };
    this.#coins = world.many('coin.glb', 'gloss', COINS, { cast: false });
    this.#coins.frustumCulled = false; // on the move whenever there are any
    this.#stamp = this.#prop(new Group().add(new Mesh(dyed(new CylinderGeometry(0.3, 0.34, 0.12, 28).translate(0, 0.06, 0), LAMP)), new Mesh(dyed(new CylinderGeometry(0.06, 0.09, 0.4, 14).translate(0, 0.32, 0), '#7A4A28')))).children[0] as Mesh;
    this.#card = this.#prop(new Group().add(new Mesh(dyed(new BoxGeometry(0.6, 0.02, 0.84), LAMP)), new Mesh(dyed(new BoxGeometry(0.5, 0.004, 0.74).translate(0, 0.012, 0), '#F3F7F5'))));
    this.#confetti = this.#makeConfetti();
    this.#bubbles = new Bubbles(world.group, () => stage.rig.calm);
    this.#frame = this.#mark(new RingGeometry(0.655, 0.715, 4, 1, Math.PI / 4));
    this.#ring = this.#mark(new RingGeometry(0.25, 0.31, 40));
    stage.onTap = (x, y) => this.onPick?.(this.#tileUnder(x, y));
  }

  /** Plays one event. Rejects when the signal says stop; settle() then puts everything right. */
  async play(event: GameEvent, signal: AbortSignal): Promise<void> {
    const tokens = this.#tokens;
    if (!tokens) return;
    const { rig } = this.#stage;
    const wait = (seconds: number) => this.motion.run(seconds, () => undefined, signal);
    const name = soundOf(event, this.#cast.me);
    const hear: Hear = (loudness) => void (name && this.hear(name, loudness));
    if (!HEARD_LATER.has(event.type)) hear();
    switch (event.type) {
      case 'turnStarted': {
        this.#active = event.seat;
        if (event.seat === this.#cast.me) {
          this.#order = rig.orders; // on your own turn the camera always comes to you
          this.#held = false;
        }
        this.#comeTo(event.seat);
        const from = this.#time;
        const to = Math.max(from, daytime({ ...this.#state!, round: event.round, turn: event.seat }));
        await this.motion.run(0.5, (t) => this.#setTime(from + (to - from) * t), signal);
        return to >= NIGHT && !this.#night ? this.#nightfall(signal) : undefined;
      }
      case 'diceRolled':
        this.#look(event.seat, () => rig.go(diceView(this.#sideOf(event.seat), this.#farther(event.seat)), 0.5));
        await this.#throw(event.seat, event.dice, signal, hear);
        // When others roll, their token sets off while the total is still in the air: they roll three times as often as you do.
        return event.seat === this.#cast.me ? this.#count(event.dice, signal) : Promise.race([this.#count(event.dice, signal), wait(0.3)]);
      case 'tokenMoved':
        this.#active = event.seat;
        this.#look(event.seat, () => rig.follow(this.#focus, spotOf(event.to).turn, this.#farther(event.seat)));
        if (this.#follows(event.seat)) await wait(0.2); // for the camera to be there before the token goes
        if (event.by === 'flight') {
          hear();
          return tokens.fly(event.seat, event.to, 2.4, 1.5, signal);
        }
        if (event.by === 'jam') return tokens.fly(event.seat, event.to, 1.1, 1, signal);
        return tokens.walk(event.seat, event.steps, signal, hear);

      case 'salaryPaid':
        return this.#pay(this.#overTile(0), this.#overToken(event.seat), event.amount, signal, hear);
      case 'received':
        return this.#pay(MIDDLE, this.#overToken(event.seat), event.amount, signal, hear);
      case 'paid':
        if (event.reason === 'rent' && event.amount >= BIG_RENT) rig.jolt();
        return this.#pay(this.#overToken(event.seat), event.to !== null ? this.#overToken(event.to) : event.loan === undefined ? this.#overTile(MARKET) : MIDDLE, event.amount, signal, hear);
      case 'potCollected':
        tokens.act(event.seat, 'cheer');
        await this.#pay(this.#overTile(MARKET), this.#overToken(event.seat), event.amount, signal, hear);
        await wait(0.6);
        return tokens.act(event.seat, 'idle');

      case 'bought':
        return this.#sell(event.tile, event.seat, signal, hear);
      case 'auctionEnded':
        return event.seat === null ? undefined : this.#sell(event.tile, event.seat, signal, hear);
      case 'built':
      case 'sold':
        return this.#build(event.tile, event.level, signal, hear);
      case 'mortgaged':
      case 'redeemed':
        return this.#flip(event.tile, event.type === 'mortgaged', signal, hear);
      case 'tradeAccepted': {
        const { from, to, give, get } = event.trade;
        await Promise.all([this.#handOver(give.tiles, to, signal), this.#handOver(get.tiles, from, signal)]);
        if (give.cash) await this.#pay(this.#overToken(from), this.#overToken(to), give.cash, signal);
        if (get.cash) await this.#pay(this.#overToken(to), this.#overToken(from), get.cash, signal);
        return;
      }

      case 'cardDrawn':
        return this.#draw(event.seat, signal);
      case 'jammed':
        tokens.act(event.seat, 'slump');
        return wait(0.7);
      case 'jamRollFailed':
        tokens.act(event.seat, 'slump');
        return wait(0.4);
      case 'jamLeft':
        tokens.act(event.seat, 'cheer');
        await wait(0.9);
        return tokens.act(event.seat, 'idle');
      case 'bankrupt':
        tokens.act(event.seat, 'slump');
        await wait(0.8);
        await tokens.leave(event.seat, signal);
        for (const tile of event.tiles) {
          if (this.#world.levelOf(tile)) this.#world.setLevel(tile, 0);
          if (event.to === null && this.#world.isMortgaged(tile)) this.#world.setMortgaged(tile, false);
          if (event.to === null) this.#world.setOwner(tile, null);
        }
        return event.to === null ? undefined : this.#handOver(event.tiles, event.to, signal);
      case 'matchEnded': {
        this.#look(-1, () => undefined);
        const winner = event.ranking[0]!.seat;
        tokens.act(winner, 'cheer');
        // Falls on while the results are already there.
        if (!rig.calm) this.#celebrate(winner, signal).catch(() => undefined);
        const from = this.#time;
        return this.motion.run(1.4, (t) => {
          this.#setTime(from + (1 - from) * t);
          if (!this.#night) this.#world.setLanterns(t);
        }, signal);
      }
    }
  }

  /** Shows this state, whatever was going on. The state always wins. `played` tells that it should be there already. */
  settle(state: PublicState | null, cast: Cast, played: boolean): void {
    const world = this.#world;
    world.layOut(state ? routeOf(state) : BASIC_ROUTE);
    /** Within one match it never gets lighter again. */
    let since = state && this.#state && state.revision >= this.#state.revision ? this.#time : 0;
    const known = this.#tokens && cast.pieces.join() === this.#cast.pieces.join() ? this.#tokens.list : null;
    /** A character that was still on its way when the tokens were made. Only they change then, and the camera stays where it is. */
    const arrived = known !== null && cast.pieces.some((piece, seat) => (this.#files.get(`${piece}.glb`)?.scene ?? known[seat]!.model) !== known[seat]!.model);
    if (state && (!known || arrived)) {
      this.#tokens?.dispose();
      this.#tokens = new Tokens(world, this.#files, this.motion, cast.pieces);
      if (!arrived) {
        this.#order = this.#stage.rig.orders;
        this.#held = false;
        played = false;
        since = 0;
      }
    } else if (!state) {
      this.#tokens?.dispose();
      this.#tokens = null;
    }
    const tokens = this.#tokens;
    this.#cast = cast;
    this.#state = state;
    let wrong = 0;
    if (state) world.setHouses(rulesOf(state.mode).houseStock > 0);
    for (const tile of ring) {
      const { owner, level, mortgaged } = state?.tiles[tile] ?? { owner: null, level: 0, mortgaged: false };
      if (world.ownerOf(tile) !== owner) wrong++;
      if (world.levelOf(tile) !== level) wrong++;
      if (world.isMortgaged(tile) !== mortgaged) wrong++;
      // After a cancelled animation something may be half its size, so set everything again.
      if (world.ownerOf(tile) !== owner || (!played && owner !== null)) world.setOwner(tile, owner);
      if (world.levelOf(tile) !== level || (!played && level)) world.setLevel(tile, level);
      if (world.isMortgaged(tile) !== mortgaged) world.setMortgaged(tile, mortgaged);
      if (!played) world.flip(tile, 0);
    }
    if (state && tokens) {
      const places = state.players.map(({ position, out }) => (out === null ? position : null));
      places.forEach((place, seat) => {
        const { root } = tokens.list[seat]!;
        if ((root.visible ? tileAt(root.position.x, root.position.z) : null) !== place) wrong++;
      });
      if (!played || arrived || wrong) tokens.place(places);
      state.players.forEach(({ jam }, seat) => {
        const { acting } = tokens.list[seat]!;
        if (jam > 0 && acting !== 'slump') tokens.act(seat, 'slump');
        else if (jam === 0 && (acting === 'slump' || !played || arrived) && state.step.type !== 'over') tokens.act(seat, 'idle');
      });
    }
    if (!played) {
      this.#coins.visible = this.#stamp.parent!.visible = this.#card.visible = this.#confetti.visible = false;
      this.#bubbles.clear();
      if (cast.dice) this.#rest(cast.dice);
    }
    for (const die of this.#dice) die.visible = cast.dice !== null;
    this.#active = state && state.step.type !== 'over' ? state.turn : -1;
    if (!played && this.#active >= 0 && tokens) this.#comeTo(this.#active);
    // During a turn the time stands still, so that night always falls at the start of one, where everybody sees it.
    if (!played || state?.step.type === 'over') this.#setTime(state ? Math.max(since, daytime(state)) : 0);
    const night = this.#time >= NIGHT;
    if (night !== this.#night) this.onNight?.(night);
    if (night !== this.#night || !played) world.setLanterns(night ? 1 : 0);
    this.#night = night;
    if (!state) this.#stage.showTable(0.8);
    if (played && !arrived) this.corrections += wrong;
    this.#stage.touch();
  }

  /** A bubble above the token. */
  say(seat: number, text: string, own: boolean): void {
    if (this.#tokens?.list[seat]?.root.visible) this.#bubbles.say(seat, text, own);
  }

  /** A sign above the token, which has just stopped there. */
  sign(seat: number, tile: number, lines: readonly string[]): void {
    this.#bubbles.sign(seat, tile, lines);
  }

  /** The player asks to see whoever is playing. */
  lookAtTurn(): void {
    if (this.#active < 0) return;
    this.#held = false;
    this.#goTo(this.#active);
    this.#order = this.#stage.rig.orders;
  }

  /** The player asks for the whole board, and keeps it until their own turn. */
  lookAtAll(): void {
    this.#held = true;
    this.#stage.showTable(0.6);
  }

  /** Whether the camera goes to the others as well. */
  set followsAll(all: boolean) {
    if (all === this.#followsAll) return;
    this.#followsAll = all;
    if (this.#active >= 0 && this.#tokens) this.#comeTo(this.#active);
  }

  /** Back to where the camera would be by itself. */
  lookBack(): void {
    if (this.#follows(this.#active)) return this.lookAtTurn();
    this.#stage.showTable(0.6);
    this.#order = this.#stage.rig.orders;
  }

  /** Which tile the mouse points at. */
  point(x: number, y: number): number | null {
    const tile = this.#tileUnder(x, y);
    this.#pointing = tile !== null;
    this.#pointedFrom.copy(this.#stage.camera.position);
    return tile;
  }

  lookAtTile(tile: number): void {
    this.#stage.rig.go(tileView(tile), 0.5);
  }

  highlight(tile: number | null): void {
    this.#frame.visible = tile !== null;
    if (tile === null) return;
    const { x, z } = pointOn(tile, 0, 0);
    this.#frame.position.set(x, PLATE_TOP + 0.012, z);
  }

  /** Says whether anything moves, apart from tokens that only breathe. */
  update(delta: number): boolean {
    if (this.#pointing && this.#pointedFrom.distanceToSquared(this.#stage.camera.position) > 0.0004) {
      this.#pointing = false;
      this.onAway?.();
    }
    let busy = this.motion.busy;
    if (busy) this.#stage.touch();
    this.motion.update(delta);
    if (this.#tokens?.update(delta * this.motion.speed)) busy = true;
    if (this.#bubbles.update(delta, this.#place)) busy = true;
    const token = this.#tokens?.list[this.#active];
    this.#ring.visible = token !== undefined && token.root.visible;
    if (!token) return busy;
    const { x, y, z } = token.root.position;
    this.#ring.position.set(x, PLATE_TOP + 0.01, z);
    this.#ring.scale.setScalar(token.root.scale.x / (1 + (y - PLATE_TOP)));
    this.#beside(token.root.position); // over the board, not up and down with every hop
    return busy;
  }

  /** Where a token is, as long as it is on the board. */
  readonly #place = (seat: number): Vector3 | null => {
    const root = this.#tokens?.list[seat]?.root;
    return root?.visible ? root.position : null;
  };

  dispose(): void {
    this.#stage.onTap = this.#stage.onCamera = null;
    this.#bubbles.dispose();
    this.#total.dispose();
    this.#tokens?.dispose();
    for (const die of this.#dice) this.#world.group.remove(die);
    this.#lamp.dispose(); // the rest is in the world's group, and goes with it
  }

  // ---------------------------------------------------------------- What happens on the table

  /** The lanterns of the night market come on, one after another but all in one moment. */
  async #nightfall(signal: AbortSignal): Promise<void> {
    this.#night = true;
    this.hear('lamps');
    this.onNight?.(true);
    await this.motion.run(0.65, (t) => this.#world.setLanterns(t), signal);
  }

  async #throw(seat: number, dice: Dice, signal: AbortSignal, hear: Hear): Promise<void> {
    const thrown = this.#thrower.take();
    const hand = this.#overToken(seat);
    const starts = this.#dice.map((die, i) => poseOf(thrown, i as 0 | 1, 0, new Vector3(), die.quaternion));
    this.#dice.forEach((die, i) => {
      die.visible = true;
      die.quaternion.multiply(turnFor(thrown.landed[i]!, dice[i]!, this.#turn));
    });
    await this.motion.run(0.28, (t) => {
      for (let i = 0; i < 2; i++) {
        const die = this.#dice[i]!;
        die.position.lerpVectors(hand, starts[i]!, t).y += arc(t) * 0.5;
        die.scale.setScalar(0.3 + 0.7 * t);
      }
    }, signal);
    const seconds = secondsOf(thrown);
    const knocks = knocksOf(thrown);
    let heard = 0;
    await this.motion.run(seconds, (t) => {
      this.#showDice(thrown, dice, t * seconds);
      for (; heard < knocks.length && knocks[heard]!.at <= t * seconds; heard++) hear(0.3 + 0.7 * knocks[heard]!.loudness);
    }, signal);
  }

  /** What the dice add up to. */
  async #count([a, b]: Dice, signal: AbortSignal): Promise<void> {
    this.#total.write(a + b, a === b ? this.doubles() : '');
    try {
      await this.motion.run(0.85, (t) => this.#total.show(t, this.#stage.camera, this.#stage.metrics.height / this.#stage.metrics.pixelRatio, this.#stage.free), signal);
    } finally {
      this.#total.hide();
    }
  }

  #showDice(thrown: Throw, dice: Dice, seconds: number): void {
    for (let i = 0; i < 2; i++) {
      const die = this.#dice[i]!;
      poseOf(thrown, i as 0 | 1, seconds, die.position, die.quaternion);
      die.quaternion.multiply(turnFor(thrown.landed[i]!, dice[i]!, this.#turn));
      this.#world.setBlob(TILES + 4 + i, die.position.x, FLOOR + 0.004, die.position.z, 0.22);
    }
  }
  readonly #turn = new Quaternion();

  /** Dice that were thrown while nobody watched. */
  #rest(dice: Dice): void {
    const thrown = tumble();
    for (const die of this.#dice) die.scale.setScalar(1);
    this.#showDice(thrown, dice, secondsOf(thrown));
  }

  /** Coins fly from one place to another; more money, more coins. */
  async #pay(from: Vector3, to: Vector3, amount: number, signal: AbortSignal, hear: Hear = () => {}): Promise<void> {
    const count = MathUtils.clamp(Math.ceil(amount / 20), 2, COINS);
    const [each, gap] = [0.5, 0.035];
    const seconds = each + gap * (count - 1);
    let landed = 0;
    this.#coins.count = count;
    this.#coins.visible = true;
    try {
      await this.motion.run(seconds, (t) => {
        for (let i = 0; i < count; i++) {
          const part = MathUtils.clamp((t * seconds - i * gap) / each, 0, 1);
          this.#at.lerpVectors(from, to, smooth(part)).y += arc(part) * 1.1;
          this.#spin.setFromAxisAngle(ACROSS, part * 9 + i);
          this.#coins.setMatrixAt(i, this.#matrix.compose(this.#at, this.#spin, this.#size.setScalar(part > 0 && part < 1 ? 1.5 : 0.001)));
        }
        this.#coins.instanceMatrix.needsUpdate = true;
        for (; landed < count && (t === 1 || t * seconds >= landed * gap + each); landed++) hear();
      }, signal);
    } finally {
      this.#coins.visible = false;
    }
  }
  readonly #at = new Vector3();
  readonly #size = new Vector3();
  readonly #spin = new Quaternion();
  readonly #matrix = new Matrix4();

  /** A stamp in the buyer's colour comes down, and leaves their flag. */
  async #sell(tile: number, seat: number, signal: AbortSignal, hear: Hear): Promise<void> {
    const color = PLAYER_COLORS[seat]!;
    const stamp = this.#stamp.parent!;
    dyed(this.#stamp.geometry, color);
    const { x, z } = pointOn(tile, 0, 0);
    stamp.visible = true;
    try {
      await this.motion.run(0.26, (t) => stamp.position.set(x, PLATE_TOP + 1.7 * (1 - t * t), z), signal);
      hear();
      this.#world.setOwner(tile, seat);
      this.#world.setSize('flag', tile, 0);
      await this.motion.run(0.12, () => undefined, signal);
      await Promise.all([
        this.motion.run(0.3, (t) => {
          stamp.position.y = PLATE_TOP + 1.7 * t * t;
          stamp.scale.setScalar(Math.max(1 - t * t, 0.001));
        }, signal),
        this.motion.run(0.34, (t) => this.#world.setSize('flag', tile, pop(t)), signal),
      ]);
    } finally {
      stamp.visible = false;
      stamp.scale.setScalar(1);
    }
  }

  /** Flags change hands, all at once. */
  async #handOver(tiles: readonly number[], seat: number, signal: AbortSignal): Promise<void> {
    if (tiles.length === 0) return;
    for (const tile of tiles) this.#world.setOwner(tile, seat);
    await this.motion.run(0.4, (t) => {
      for (const tile of tiles) this.#world.setSize('flag', tile, pop(t));
    }, signal);
  }

  async #build(tile: number, level: number, signal: AbortSignal, hear: Hear): Promise<void> {
    if (this.#world.levelOf(tile)) await this.motion.run(0.12, (t) => this.#world.setSize('building', tile, 1 - t), signal);
    hear();
    this.#world.setLevel(tile, level);
    if (level) await this.motion.run(0.4, (t) => this.#world.setSize('building', tile, pop(t)), signal);
  }

  /** The plate turns over once, and comes back without its colour, or with it. */
  async #flip(tile: number, mortgaged: boolean, signal: AbortSignal, hear: Hear): Promise<void> {
    await this.motion.run(0.6, (t) => {
      const angle = smooth(t) * Math.PI * 2;
      if (t >= 0.5 && this.#world.isMortgaged(tile) !== mortgaged) this.#world.setMortgaged(tile, mortgaged);
      this.#world.flip(tile, t < 1 ? angle : 0);
      this.#world.setSize('flag', tile, Math.abs(Math.cos(angle)));
    }, signal);
    hear();
  }

  /** A card rises from the tile, turns its face up, and goes to whoever drew it. */
  async #draw(seat: number, signal: AbortSignal): Promise<void> {
    const start = this.#overToken(seat);
    const tile = tileAt(start.x, start.z) ?? 0;
    dyed((this.#card.children[0] as Mesh).geometry, tileColor(tile));
    this.#card.visible = true;
    try {
      await this.motion.run(0.55, (t) => {
        this.#card.position.set(start.x * (1 - t * 0.12), 0.2 + smooth(t) * 1.1, start.z * (1 - t * 0.12));
        this.#card.rotation.set(Math.PI * (1 - smooth(t)) + 0.6 * t, this.#stage.rig.azimuth, 0, 'YXZ'); // towards the reader
        this.#card.scale.setScalar(0.4 + 0.6 * t);
      }, signal);
      await this.motion.run(0.5, () => undefined, signal);
      const { x, y, z } = this.#card.position;
      await this.motion.run(0.25, (t) => {
        this.#card.position.set(x + (start.x - x) * t, y + (start.y - y) * t, z + (start.z - z) * t);
        this.#card.scale.setScalar(Math.max(1 - t, 0.001));
      }, signal);
    } finally {
      this.#card.visible = false;
    }
  }

  /** Confetti in the winner's colour shoots up from their token, and flutters down over the board. */
  async #celebrate(seat: number, signal: AbortSignal): Promise<void> {
    const flakes = this.#confetti;
    const { x, z } = this.#tokens!.at(seat);
    const tint = flakes.geometry.getAttribute('tint') as InstancedBufferAttribute;
    const colors = [PLAYER_COLORS[seat]!, LAMP, '#F3F7F5'].map((color) => new Color(color));
    for (let i = 0; i < FLAKES; i++) colors[i % 3]!.toArray(tint.array, i * 3);
    tint.needsUpdate = true;
    flakes.visible = true;
    const seconds = 4;
    try {
      await this.motion.run(seconds, (t) => {
        const time = t * seconds;
        const burst = 1 - Math.exp(-2.6 * time);
        for (let i = 0; i < FLAKES; i++) {
          const far = 0.4 + 2.4 * part(i, 0.618);
          const high = 1.5 + 2 * part(i, 0.414);
          const side = i * 2.4 + 0.25 * Math.sin(time * 3 + i);
          const y = PLATE_TOP + 0.4 + high * burst - (0.35 + 0.25 * part(i, 0.732)) * time * time * 0.6;
          this.#at.set(x * (1 - 0.4 * burst) + Math.sin(side) * far * burst, Math.max(y, PLATE_TOP + 0.01), z * (1 - 0.4 * burst) + Math.cos(side) * far * burst);
          this.#spin.setFromAxisAngle(ACROSS, y > PLATE_TOP + 0.01 ? time * (4 + 4 * part(i, 0.236)) + i : 0);
          flakes.setMatrixAt(i, this.#matrix.compose(this.#at, this.#spin, this.#size.setScalar(Math.max(Math.min((1 - t) * 8, 1), 0.001))));
        }
        flakes.instanceMatrix.needsUpdate = true;
      }, signal);
    } finally {
      flakes.visible = false;
    }
  }

  #makeConfetti(): InstancedMesh {
    const shape = dyed(new BoxGeometry(0.15, 0.004, 0.09), LAMP, 0.6);
    const surface = shape.getAttribute('_surface');
    // All of its colour comes from the tint, and it shines a little, because it is always night by then.
    for (let i = 0; i < surface.count; i++) surface.setY(i, 1).setW(i, 0.25);
    shape.setAttribute('tint', new InstancedBufferAttribute(new Float32Array(FLAKES * 3), 3));
    const flakes = new InstancedMesh(shape, undefined, FLAKES);
    flakes.name = 'confetti';
    this.#world.adopt(flakes);
    flakes.castShadow = flakes.frustumCulled = flakes.visible = false;
    return flakes;
  }

  // ---------------------------------------------------------------- Helpers

  /** Whether the camera goes to this player by itself. */
  #follows(seat: number): boolean {
    return seat >= 0 && !this.#stage.rig.calm && (seat === this.#cast.me || (this.#followsAll && !this.#held));
  }

  /** The others are seen from a little farther away, with more of the board around them. */
  #farther(seat: number): number {
    return seat === this.#cast.me ? 1 : 1.3;
  }

  /** Closer to whoever plays, or the whole table. Whoever moved the camera keeps it. */
  #look(seat: number, closer: () => void): void {
    const { rig, atTable } = this.#stage;
    if (rig.orders !== this.#order && !atTable) return;
    if (this.#follows(seat)) closer();
    else if (!atTable) this.#stage.showTable(0.8);
    this.#order = rig.orders;
  }

  #comeTo(seat: number): void {
    this.#look(seat, () => this.#goTo(seat));
  }

  #goTo(seat: number): void {
    const { x, z } = this.#beside(this.#tokens!.at(seat));
    this.#stage.rig.go({ x, y: 0.1, z, distance: 6.5 * this.#farther(seat), polar: 0.75, azimuth: this.#sideOf(seat) }, 0.8);
  }

  /** The side from which the tile under a token is read. */
  #sideOf(seat: number): number {
    return spotOf(this.#tokens!.list[seat]!.tile ?? 0).turn;
  }

  /** What to look at to see a token: a little towards the middle, where the board is, and not the bare table. */
  #beside({ x, z }: Vector3): Vector3 {
    return this.#focus.set(x * 0.8, 0.1, z * 0.8);
  }

  #setTime(progress: number): void {
    if (progress === this.#time) return;
    this.#time = progress;
    this.#world.setTime(progress);
  }

  #overToken(seat: number): Vector3 {
    return this.#tokens!.at(seat).clone().setY(0.35);
  }

  #overTile(tile: number): Vector3 {
    const { x, z } = pointOn(tile, 0, 0);
    return new Vector3(x, 0.35, z);
  }

  #tileUnder(x: number, y: number): number | null {
    this.#raycaster.setFromCamera(new Vector2(x, y), this.#stage.camera);
    const hit = this.#raycaster.intersectObjects([...this.#world.tiles], false)[0];
    return hit ? tileAt(hit.point.x, hit.point.z) : null;
  }

  #prop(group: Group): Group {
    group.visible = false;
    this.#world.adopt(group);
    return group;
  }

  #mark(shape: RingGeometry): Mesh {
    const mark = new Mesh(shape.rotateX(-Math.PI / 2), this.#lamp);
    mark.visible = false;
    this.#world.group.add(mark);
    return mark;
  }
}

const ACROSS = new Vector3(1, 0, 0);
/** A number from 0 to 1 that looks random, and is the same every time. */
const part = (i: number, step: number): number => (i * step) % 1;
