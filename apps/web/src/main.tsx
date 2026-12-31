import { render } from 'preact';
import { App } from './app';
import { bringPart } from './patient';
import './style.css';

// The page can be used without them: until they are here, the device's own letters stand in.
bringPart('fonts')
  .then(() => import('./fonts'))
  .catch((error: unknown) => console.warn('Using the letters of this device.', error));

const root = document.getElementById('app')!;
root.replaceChildren(); // the words for a page that is still loading
render(<App />, root);
