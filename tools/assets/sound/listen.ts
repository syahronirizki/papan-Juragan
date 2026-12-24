// One page with every sound in it, to judge them by ear: node tools/assets/sound/listen.ts
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sounds from '../../../apps/web/src/sounds/sounds.json' with { type: 'json' };
import { closeLoop } from '../../../apps/web/src/sound.ts';
import { EFFECTS } from './effects.ts';
import { MUSIC } from './music.ts';

const data = async (file: string) => (await readFile(new URL(`../../../apps/web/src/sounds/${file}`, import.meta.url))).toString('base64');
const music = await Promise.all(Object.entries(MUSIC).map(async ([name, { about }]) => ({ name, about, loop: (sounds as Record<string, { loop?: number[] }>)[`${name}.webm`]!.loop!, file: await data(`${name}.webm`) })));
const effects = await Promise.all(Object.entries(EFFECTS).map(async ([name, { about }]) => ({ name, about, file: await data(`${name}.wav`) })));

const row = ({ name, about }: { name: string; about: string }, kind: string) => `
<li>
  <button type="button" data-${kind}="${name}" aria-label="Play ${name}">Play</button>
  <div class="what"><strong>${name}</strong><span>${about}</span></div>
  <fieldset><legend>${name}</legend>${['keep', 'change', 'drop'].map((v, i) => `<label><input type="radio" name="${name}" value="${v}"${i ? '' : ' checked'}><span>${v}</span></label>`).join('')}</fieldset>
  <input class="note" name="note-${name}" placeholder="What is wrong with it?" aria-label="Note about ${name}">
</li>`;

const page = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Juragan: listen to the sounds</title>
<style>
  :root { --enamel: #f3f7f5; --cobalt: #1d4e9e; --pandan: #2f7d4f; --sambal: #c4311f; --night: #1b2350; --quiet: #4c5478; --line: #d5dde8; }
  * { box-sizing: border-box; }
  body { margin: 0 auto; max-width: 60rem; padding: 1.5rem 1rem 8rem; background: var(--enamel); color: var(--night); font: 1rem/1.5 'Plus Jakarta Sans', system-ui, sans-serif; }
  h1 { font-size: 1.75rem; line-height: 1.2; margin: 0 0 0.5rem; }
  h2 { font-size: 1.25rem; margin: 2rem 0 0.25rem; }
  p { margin: 0 0 0.75rem; max-width: 65ch; }
  ul { list-style: none; margin: 0; padding: 0; }
  li { display: grid; grid-template-columns: 5.5rem 1fr auto; gap: 0.25rem 1rem; align-items: center; padding: 0.625rem 0; border-top: 1px solid var(--line); }
  .what span { display: block; color: var(--quiet); font-size: 0.9375rem; }
  button { font: inherit; font-weight: 700; min-height: 2.75rem; padding: 0 1rem; border: 0; border-radius: 0.5rem; background: var(--cobalt); color: #fff; cursor: pointer; }
  button[aria-pressed='true'] { background: var(--sambal); }
  fieldset { display: flex; border: 0; margin: 0; padding: 0; }
  legend { position: absolute; clip-path: inset(50%); width: 1px; height: 1px; overflow: hidden; }
  label { cursor: pointer; }
  label input { position: absolute; opacity: 0; }
  label span { display: grid; place-items: center; min-height: 2.75rem; padding: 0 0.875rem; border: 1px solid var(--line); background: #fff; }
  label:first-of-type span { border-radius: 0.5rem 0 0 0.5rem; }
  label:last-of-type span { border-radius: 0 0.5rem 0.5rem 0; }
  input[value='keep']:checked + span { background: var(--pandan); color: #fff; }
  input[value='change']:checked + span { background: #f6b73c; }
  input[value='drop']:checked + span { background: var(--sambal); color: #fff; }
  :focus-visible, input:focus-visible + span { outline: 3px solid #f6b73c; outline-offset: 2px; }
  .note { display: none; grid-column: 2 / -1; font: inherit; min-height: 2.75rem; padding: 0 0.75rem; border: 1px solid var(--quiet); border-radius: 0.5rem; }
  li:has(input[value='change']:checked) .note { display: block; }
  footer { position: fixed; inset: auto 0 0; background: var(--night); color: #fff; padding: 0.75rem 1rem; display: flex; gap: 1rem; align-items: center; justify-content: center; flex-wrap: wrap; }
  footer button { background: #f6b73c; color: var(--night); }
  textarea { width: 100%; max-width: 58rem; height: 8rem; font: inherit; }
  @media (max-width: 40rem) { li { grid-template-columns: 5.5rem 1fr; } fieldset { grid-column: 1 / -1; } label { flex: 1; } }
</style>
<h1>Listen to the sounds of Juragan</h1>
<p>Everything plays at the game's normal volume. Mark what should change or go; the rest counts as keep. When you are done, copy your verdict and paste it in the chat.</p>
<h2>Music</h2>
<p>Starting another piece fades from one to the other, as in the game. "Hear the loop" jumps to just before the end, where you should notice nothing.</p>
<p><button type="button" id="loop">Hear the loop</button> <button type="button" id="turn">Play a sample turn</button></p>
<ul>${music.map((m) => row(m, 'music')).join('')}</ul>
<h2>Effects</h2>
<p>Try a few while the music plays. The sample turn above puts them in the order of a real turn.</p>
<ul>${effects.map((e) => row(e, 'effect')).join('')}</ul>
<footer><span id="count" role="status">Everything is marked keep</span><button type="button" id="copy">Copy my verdict</button><textarea id="text" hidden readonly aria-label="Your verdict"></textarea></footer>
<script>
const MUSIC = ${JSON.stringify(music)}, EFFECTS = ${JSON.stringify(effects)};
${closeLoop.toString()}
const $ = (query) => [...document.querySelectorAll(query)];
let ready, context, musicBus, effectBus, now = null;
const buffers = {};
const start = () => ready ??= (async () => {
  context = new AudioContext();
  const master = new GainNode(context, { gain: 0.8 });
  master.connect(new DynamicsCompressorNode(context, { threshold: -6, ratio: 12, attack: 0.002, release: 0.15 })).connect(context.destination);
  musicBus = new GainNode(context, { gain: 0.6 }); effectBus = new GainNode(context, { gain: 0.8 });
  musicBus.connect(master); effectBus.connect(master);
  await Promise.all([...MUSIC, ...EFFECTS].map(async ({ name, file, loop }) => {
    const buffer = await context.decodeAudioData(Uint8Array.from(atob(file), (c) => c.charCodeAt(0)).buffer);
    if (loop) closeLoop([0, 1].map((side) => buffer.getChannelData(side)), buffer.sampleRate, loop);
    buffers[name] = buffer;
  }));
})();
const stop = (seconds) => { if (!now) return; now.gain.gain.setTargetAtTime(0, context.currentTime, seconds / 4); now.source.stop(context.currentTime + seconds * 2); now = null; };
const play = async (name, late = false) => {
  await start();
  stop(late ? 0.05 : 1.2);
  const { loop } = MUSIC.find((m) => m.name === name);
  const source = new AudioBufferSourceNode(context, { buffer: buffers[name], loop: true, loopStart: loop[0], loopEnd: loop[1] });
  const gain = new GainNode(context, { gain: 0 });
  gain.gain.setTargetAtTime(1, context.currentTime, late ? 0.02 : 0.3);
  source.connect(gain).connect(musicBus);
  source.start(0, late ? loop[1] - 4 : loop[0]);
  now = { name, source, gain };
};
const effect = async (name, wait = 0, pitch = 1) => { await start(); const s = new AudioBufferSourceNode(context, { buffer: buffers[name], playbackRate: pitch }); s.connect(effectBus); s.start(context.currentTime + wait); };
const show = () => $('[data-music]').forEach((b) => { const on = now?.name === b.dataset.music; b.textContent = on ? 'Stop' : 'Play'; b.setAttribute('aria-pressed', on); });
$('[data-music]').forEach((b) => b.onclick = async () => { if (now?.name === b.dataset.music) stop(0.4); else await play(b.dataset.music); show(); });
$('[data-effect]').forEach((b) => b.onclick = () => effect(b.dataset.effect));
document.querySelector('#loop').onclick = async () => { await play(now?.name ?? 'siang', true); show(); };
document.querySelector('#turn').onclick = async () => {
  if (!now) await play('siang'); show();
  const vary = () => 0.95 + Math.random() * 0.1;
  effect('turn', 0.6);
  [1.9, 1.96, 2.12, 2.2, 2.42].forEach((t) => effect('die', t, vary()));
  for (let i = 0; i < 7; i++) effect('hop', 3.2 + i * 0.22, vary());
  effect('stamp', 5.6); for (let i = 0; i < 5; i++) effect('coin', 5.9 + i * 0.07, vary());
  effect('build', 7.6); effect('card', 9); effect('horn', 10.4);
};
const verdict = () => $('li').map((li) => { const picked = li.querySelector('input:checked'); return { name: picked.name, value: picked.value, note: li.querySelector('.note').value.trim() }; });
const write = () => ['change', 'drop'].map((v) => { const list = verdict().filter((x) => x.value === v); return list.length ? v[0].toUpperCase() + v.slice(1) + ': ' + list.map((x) => x.name + (v === 'change' && x.note ? ' (' + x.note + ')' : '')).join(', ') : ''; }).filter(Boolean).join('\\n') || 'Keep all sounds';
document.addEventListener('change', () => { const n = verdict().filter((x) => x.value !== 'keep').length; document.querySelector('#count').textContent = n ? n + ' of ' + verdict().length + ' marked to change or drop' : 'Everything is marked keep'; });
document.querySelector('#copy').onclick = async () => { const text = write(); const area = document.querySelector('#text'); area.hidden = false; area.value = text; area.select(); try { await navigator.clipboard.writeText(text); document.querySelector('#count').textContent = 'Copied. Paste it in the chat.'; } catch { document.querySelector('#count').textContent = 'Copy the text below.'; } };
</script>
</html>
`;
const out = fileURLToPath(new URL('../dist/', import.meta.url));
await mkdir(out, { recursive: true });
await writeFile(`${out}sounds.html`, page);
console.log(`${out}sounds.html`);
