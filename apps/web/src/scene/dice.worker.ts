// Off the main thread, because starting the engine takes long enough to be noticed. One message in, one throw out.
import RAPIER from '@dimforge/rapier3d-compat';
import { throwDice } from './throw.ts';

const ready = RAPIER.init();

addEventListener('message', async () => {
  await ready;
  const thrown = throwDice(RAPIER);
  postMessage(thrown, { transfer: [thrown.frames.buffer] });
});
