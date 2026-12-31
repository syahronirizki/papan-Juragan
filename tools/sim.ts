// Plays bot matches with the real engine and prints the same columns as spec/economy-sim.mjs.
// Usage: npm run sim [matches per row]
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { createMatch, MODES, netWorth, playOut, routeFor, solventSeats, TILES } from '@juragan/engine';
import type { BotStyle, ModeId, Rolls } from '@juragan/engine';

const SECONDS_PER_TURN = 16; // the PRD's estimate

function seeded(seed: number): Rolls {
  let a = seed;
  return (limit) => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * limit);
  };
}

function row(mode: ModeId, players: number, matches: number): string {
  const sum = { rounds: 0, turns: 0, actions: 0, bankruptcy: 0, early: 0, sold: 0, levels: 0, leads: 0, trades: 0 };
  const wins = Array<number>(players).fill(0);
  for (let seed = 0; seed < matches; seed++) {
    const rolls = seeded(seed * 7919 + players);
    const styles = Array.from({ length: players }, (): BotStyle => (rolls(2) === 0 ? 'bold' : 'careful'));
    let [lead, round] = [-1, 1];
    const end = playOut(createMatch({ mode, players: styles.map(String) }, rolls), styles, rolls, (state, events) => {
      sum.actions++;
      for (const { type, ...event } of events) {
        if (type === 'diceRolled' || (type === 'tokenMoved' && 'by' in event && event.by === 'flight')) sum.turns++;
        if (type === 'tradeAccepted') sum.trades++;
      }
      if (state.round === round) return;
      round = state.round;
      const leader = solventSeats(state).sort((a, b) => netWorth(state, b) - netWorth(state, a))[0]!;
      if (round > 3 && leader !== lead) {
        if (lead >= 0) sum.leads++;
        lead = leader;
      }
    });
    if (end.step.type !== 'over') throw new Error('unfinished match');
    sum.rounds += end.round;
    sum.bankruptcy += end.players.some(({ out }) => out !== null) ? 1 : 0;
    sum.early += end.step.reason === 'lastStanding' ? 1 : 0;
    sum.sold += end.tiles.filter(({ owner }) => owner !== null).length;
    sum.levels += end.tiles.reduce((total, { level }) => total + level, 0);
    wins[end.step.ranking[0]!.seat]!++;
  }
  const average = (value: number, digits = 0) => (value / matches).toFixed(digits);
  const percent = (value: number) => ((100 * value) / matches).toFixed(0);
  return [
    `${mode.padEnd(8)} ${players}p  cap ${String(MODES[mode].rounds?.[players] ?? 'no').padStart(2)} rounds`,
    `avg ${average(sum.rounds, 1)} rounds, ${average(sum.turns)} turns, ~${average((sum.turns * SECONDS_PER_TURN) / 60)} min`,
    `bankruptcy ${percent(sum.bankruptcy)}%`,
    `ended early ${percent(sum.early)}%`,
    `sold ${average(sum.sold)}/${routeFor(mode).filter((tile) => 'price' in TILES[tile]!).length}`,
    `levels ${average(sum.levels)}`,
    `lead changes ${average(sum.leads, 1)}`,
    `seat wins ${wins.map(percent).join('/')}`,
    `actions ${average(sum.actions)}`,
    `trades ${average(sum.trades, 1)}`,
  ].join(' | ');
}

if (isMainThread) {
  const matches = Number(process.argv[2] ?? 2000);
  const rows = (Object.keys(MODES) as ModeId[]).flatMap((mode) => [2, 3, 4].map((players) => ({ mode, players, matches })));
  const lines: string[] = [];
  let next = 0;
  const work = async (): Promise<void> => {
    while (next < rows.length) {
      const index = next++;
      lines[index] = await new Promise<string>((resolve, reject) => {
        new Worker(new URL(import.meta.url), { workerData: rows[index] }).once('message', resolve).once('error', reject);
      });
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 2) }, work));
  console.log(lines.join('\n'));
} else {
  const { mode, players, matches } = workerData as { mode: ModeId; players: number; matches: number };
  parentPort!.postMessage(row(mode, players, matches));
}
