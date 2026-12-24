import { TILES } from '@juragan/engine';
import { effect } from '@preact/signals';
import { PropertySheet, TradeSheet } from './dialogs';
import { closeDeed, Hud } from './hud';
import { listenKeys } from './input';
import { myself } from './parts';
import { followLink, selected, shown } from './room';
import { view, type Sheet } from './screen';
import { ControlsSheet, HelpSheet, Join, Lobby, Menu, PauseSheet, Results, SettingsSheet } from './screens';
import { calm, type Action } from './settings';
import { debugScene, lookAt, Table3D, Trouble } from './table';

/** From tile to tile around the board, starting at the own token. */
function browse(by: number): void {
  const state = shown.value;
  if (!state) return;
  const from = selected.value ?? state.players[Math.max(myself(state), 0)]!.position;
  selected.value = (from + by + TILES.length) % TILES.length;
  lookAt(selected.value);
}

/**
 * A key does what the button that carries it does, and nothing when that button is not there. Only during a match: on
 * the other screens a stray Space would create a room, or start the next match for everyone.
 */
function perform(action: Action): void {
  if (view.value.screen !== 'match') return;
  if (action === 'next') return browse(1);
  if (action === 'previous') return browse(-1);
  if (action === 'menu' && selected.value !== null) return closeDeed();
  for (const button of document.querySelectorAll<HTMLElement>(`[data-key=${action}]`)) {
    if (button.checkVisibility({ visibilityProperty: true }) && button.ariaDisabled !== 'true') return button.click();
  }
}

listenKeys(perform);
followLink();
effect(() => void document.documentElement.classList.toggle('calm', calm.value));

function Screen() {
  const state = shown.value;
  switch (view.value.screen) {
    case 'menu':
      return <Menu />;
    case 'join':
      return <Join />;
    case 'lobby':
      return <Lobby />;
    case 'match':
      return state && <Hud state={state} />;
    case 'results':
      return state && <Results state={state} />;
  }
}

function Open({ sheet }: { sheet: Sheet }) {
  const state = shown.value;
  switch (sheet) {
    case 'settings':
      return <SettingsSheet />;
    case 'controls':
      return <ControlsSheet />;
    case 'help':
      return <HelpSheet />;
    case 'pause':
      return <PauseSheet />;
    case 'property':
      return state && <PropertySheet state={state} me={myself(state)} />;
    case 'trade':
      return state && <TradeSheet state={state} me={myself(state)} />;
  }
}

export function App() {
  return (
    <>
      <Table3D />
      {debugScene ? (
        <Trouble />
      ) : (
        <>
          <Screen />
          {view.value.sheets.map((sheet) => (
            <Open key={sheet} sheet={sheet} />
          ))}
        </>
      )}
    </>
  );
}
