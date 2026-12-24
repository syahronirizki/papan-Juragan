// zod, told not to compile its checks. Our Content Security Policy forbids that, and zod would only find out by trying,
// which Firefox reports as an error. It has to know before the first schema is made, so everyone takes zod from here.
import { z } from 'zod';

z.config({ jitless: true });

export { z };
