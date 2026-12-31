// The first script of the page: so small that it seldom breaks off, and it fetches the rest until it is there.
import { bringPart } from './patient';

// When even that fails, the words in index.html are still there, with a link to load the page again.
void bringPart('main').then(() => import('./main'));
