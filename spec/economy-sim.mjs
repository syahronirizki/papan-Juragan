// Balance check for spec/board.json. Run: node spec/economy-sim.mjs [games]
// Simple bots, no player-to-player trading, so real games should be a little faster and swingier.
import { readFileSync } from "node:fs";
const B = JSON.parse(readFileSync(new URL("./board.json", import.meta.url)));
const C = JSON.parse(readFileSync(new URL("./cards.json", import.meta.url)));
const N = B.tiles.length, R = B.rules, GAMES = +(process.argv[2] ?? 4000);
let seed = 1;
const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
const die = () => 1 + Math.floor(rnd() * 6);
const byRegion = {}; B.tiles.forEach((t, i) => t.type === "city" && (byRegion[t.region] ??= []).push(i));

export function play(players, rounds) {
  const own = Array(N).fill(-1), lvl = Array(N).fill(0), mort = Array(N).fill(false);
  const P = Array.from({ length: players }, (_, i) => ({ i, cash: R.startCash, pos: 0, jam: 0, pass: 0, fly: false, out: false, reserve: 60 + rnd() * 120 }));
  P.forEach(p => (p.cash += R.seatBonus * p.i));
  for (let k = 0; k < R.startDeeds; k++) for (const p of P) { const free = B.tiles.map((_, i) => i).filter(i => own[i] < 0 && B.tiles[i].type === "city" && B.tiles[i].price <= R.startDeedMaxPrice); own[free[Math.floor(rnd() * free.length)]] = p.i; }
  let pot = 0, turns = 0, actions = 0, bankrupt = 0, leadChanges = 0, lead = -1, round = 0;
  const count = (p, r) => byRegion[r].filter(i => own[i] === p).length;
  const canBuild = i => { const t = B.tiles[i], n = count(own[i], t.region); return n >= Math.min(R.buildNeedsInRegion, byRegion[t.region].length); };
  const worth = p => p.cash + B.tiles.reduce((s, t, i) => own[i] !== p.i ? s : s + (mort[i] ? t.price / 2 : t.price) + (t.build ?? 0) * lvl[i], 0);
  const rent = i => {
    const t = B.tiles[i]; if (mort[i]) return 0;
    if (t.type === "transport") return R.transportRent[B.tiles.filter((x, j) => x.type === "transport" && own[j] === own[i]).length - 1];
    const full = byRegion[t.region].every(j => own[j] === own[i]);
    return lvl[i] ? t.rent[lvl[i]] * (full ? R.fullRegionBuiltBonus : 1) | 0 : t.rent[0] * (full ? R.fullRegionBareMultiplier : 1);
  };
  const raise = (p, need) => {
    const mine = () => B.tiles.map((_, i) => i).filter(i => own[i] === p.i);
    while (p.cash < need) {
      const b = mine().filter(i => lvl[i] > 0).sort((a, c) => B.tiles[a].build - B.tiles[c].build)[0];
      if (b !== undefined) { lvl[b]--; p.cash += B.tiles[b].build / 2; actions++; continue; }
      const m = mine().filter(i => !mort[i]).sort((a, c) => B.tiles[a].price - B.tiles[c].price)[0];
      if (m === undefined) return false; mort[m] = true; p.cash += B.tiles[m].price / 2; actions++;
    } return true;
  };
  const pay = (p, amt, to) => {
    if (raise(p, amt)) { p.cash -= amt; if (to) to.cash += amt; else pot += amt; return; }
    if (to) to.cash += p.cash; p.cash = 0; p.out = true; bankrupt++;
    B.tiles.forEach((_, i) => { if (own[i] === p.i) { lvl[i] = 0; own[i] = to ? to.i : -1; if (!to) mort[i] = false; } });
  };
  const auction = i => {
    const t = B.tiles[i], bids = P.filter(p => !p.out).map(p => [Math.min(p.cash - 20, t.price * (0.5 + rnd() * 0.6)), p]).filter(b => b[0] >= 10).sort((a, b) => b[0] - a[0]);
    actions += 3; if (bids.length) { const amt = Math.ceil(bids[1] ? bids[1][0] : 10); bids[0][1].cash -= amt; own[i] = bids[0][1].i; }
  };
  const goto = (p, i) => { if (i < p.pos) p.cash += R.salary; p.pos = i; };
  const land = (p, depth = 0) => {
    const i = p.pos, t = B.tiles[i];
    if (t.type === "city" || t.type === "transport") {
      if (own[i] < 0) { actions++; if (p.cash - t.price >= p.reserve) { p.cash -= t.price; own[i] = p.i; } else auction(i); }
      else if (own[i] !== p.i) pay(p, rent(i), P[own[i]]);
    } else if (t.type === "tax") pay(p, t.amount);
    else if (t.kind === "jam") p.jam = R.jamTurns;
    else if (t.kind === "market") { p.cash += pot; pot = 0; }
    else if (t.kind === "airport") { if (p.cash > R.flightCost + p.reserve) { p.cash -= R.flightCost; pot += R.flightCost; p.fly = true; } }
    else if (t.type === "card" && depth < 2) {
      const d = C[t.deck], c = d[Math.floor(rnd() * d.length)].effect; actions++;
      const alive = P.filter(q => !q.out && q !== p);
      if (c.type === "cash") c.amount > 0 ? p.cash += c.amount : pay(p, -c.amount);
      else if (c.type === "cashEach") for (const q of alive) { if (p.out) break; c.amount > 0 ? pay(q, Math.min(c.amount, Math.max(q.cash, 0)), p) : pay(p, -c.amount, q); }
      else if (c.type === "perBuilding") { const n = lvl.reduce((s, l, j) => s + (own[j] === p.i ? l : 0), 0); if (n) pay(p, n * c.amount); }
      else if (c.type === "moveTo") { goto(p, B.tiles.findIndex(x => x.id === c.tile)); land(p, depth + 1); }
      else if (c.type === "moveBy") { p.pos = (p.pos + c.steps + N) % N; land(p, depth + 1); }
      else if (c.type === "nearest") { let j = p.pos; do j = (j + 1) % N; while (B.tiles[j].type !== c.tileType); goto(p, j); land(p, depth + 1); }
      else if (c.type === "jam") { p.pos = B.tiles.findIndex(x => x.kind === "jam"); p.jam = R.jamTurns; }
      else if (c.type === "jamPass") p.pass++;
      else if (c.type === "freeBuild") { const j = own.findIndex((o, k) => o === p.i && B.tiles[k].type === "city" && lvl[k] < R.maxLevel && !mort[k] && canBuild(k)); if (j >= 0) lvl[j]++; }
    }
  };
  for (round = 1; round <= rounds; round++) {
    for (const p of P) {
      if (p.out) continue; let doubles = 0;
      while (!p.out) {
        turns++; actions += 2;
        if (p.fly) { p.fly = false; const free = B.tiles.map((t, i) => [t, i]).filter(([t, i]) => t.type === "city" && own[i] < 0 && t.price < p.cash - p.reserve).pop(); if (free) { goto(p, free[1]); land(p); break; } }
        const a = die(), b = die(), wasJammed = p.jam > 0;
        if (p.jam) { if (p.pass) { p.pass--; p.jam = 0; } else if (a === b) p.jam = 0; else if (--p.jam === 0 || p.cash > 4 * R.jamFee) { pay(p, R.jamFee); p.jam = 0; if (p.out) break; } else break; }
        if (a === b && !wasJammed && ++doubles === R.doublesToJam) { p.pos = B.tiles.findIndex(x => x.kind === "jam"); p.jam = R.jamTurns; break; }
        const to = p.pos + a + b; if (to >= N) p.cash += R.salary; p.pos = to % N; land(p);
        if (a !== b || wasJammed || p.jam || p.fly || p.out) break;
      }
      if (p.out) { if (P.filter(q => !q.out).length === 1) break; continue; }
      for (let i = 0; i < N; i++) if (own[i] === p.i && mort[i] && p.cash > B.tiles[i].price * 0.55 + p.reserve * 2) { p.cash -= Math.ceil(B.tiles[i].price * 0.55); mort[i] = false; actions++; }
      for (let g = 0; g < 3; g++) { const j = B.tiles.map((_, i) => i).filter(i => own[i] === p.i && B.tiles[i].type === "city" && !mort[i] && lvl[i] < R.maxLevel && canBuild(i) && p.cash - B.tiles[i].build > p.reserve + 60 && byRegion[B.tiles[i].region].every(k => own[k] !== p.i || lvl[k] >= lvl[i])).pop(); if (j === undefined) break; p.cash -= B.tiles[j].build; lvl[j]++; actions++; }
    }
    const alive = P.filter(q => !q.out); if (alive.length === 1) break;
    const L = alive.sort((a, b) => worth(b) - worth(a))[0].i; if (round > 2 && L !== lead) { if (lead >= 0) leadChanges++; lead = L; }
  }
  const alive = P.filter(q => !q.out).sort((a, b) => worth(b) - worth(a));
  return { winner: alive[0].i, turns, actions, bankrupt, leadChanges, ended: alive.length === 1, rounds: Math.min(round, rounds), margin: alive[1] ? worth(alive[0]) / Math.max(worth(alive[1]), 1) : null, built: lvl.reduce((a, b) => a + b, 0), sold: own.filter(o => o >= 0).length };
}
const SEC = 16; // assumed average seconds per turn: dice 2.5 + hops 2 + decision ~11
// Klasik is left out: its rules are not in here, and it needs the trading these bots do not do. The bots of the engine measure it.
for (const mode of Object.keys(B.modes).filter(mode => !B.modes[mode].rules)) for (const n of [2, 3, 4]) {
  const rounds = B.modes[mode].rounds[n]; const g = Array.from({ length: GAMES }, () => play(n, rounds)); const avg = f => g.reduce((s, x) => s + f(x), 0) / GAMES;
  const wins = Array(n).fill(0); g.forEach(x => wins[x.winner]++);
  console.log(`${mode.padEnd(8)} ${n}p  cap ${String(rounds).padStart(2)} rounds | avg ${avg(x => x.rounds).toFixed(1)} rounds, ${avg(x => x.turns).toFixed(0)} turns, ~${(avg(x => x.turns) * SEC / 60).toFixed(0)} min | bankruptcy ${(100 * avg(x => x.bankrupt > 0)).toFixed(0)}% | ended early ${(100 * avg(x => x.ended)).toFixed(0)}% | sold ${avg(x => x.sold).toFixed(0)}/26 | levels ${avg(x => x.built).toFixed(0)} | lead changes ${avg(x => x.leadChanges).toFixed(1)} | seat wins ${wins.map(w => (100 * w / GAMES).toFixed(0)).join("/")} | actions ${avg(x => x.actions).toFixed(0)}`);
}
