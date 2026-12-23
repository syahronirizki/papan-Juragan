// What `?debug` puts on the page, for the tests that look at the real scene.
import type { PublicState } from '@juragan/engine';
import type { Snapshot } from '@juragan/protocol';
import type { Table } from '../apps/web/src/scene/open';
import type { Metrics, Stage } from '../apps/web/src/scene/stage';

interface Debug {
  stage: Stage;
  table: Table;
  open(): Promise<void>;
  metrics(): Metrics & { textureMB: number; assets: number };
  /** As the server last said. */
  room: { value: Snapshot | null };
  /** As the board shows it. */
  shown: { value: PublicState | null };
}
declare global {
  interface Window {
    __juragan: Debug;
  }
}
