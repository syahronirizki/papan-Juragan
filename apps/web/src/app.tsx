import { computed, effect } from '@preact/signals';
import { keepScreenOn } from './awake';
import { catchBack } from './back';
import { PropertySheet, TradeSheet } from './dialogs';
import { browse, closeDeed, Hud } from './hud';
import { t } from './i18n';
import { listenKeys } from './input';
import { myself } from './parts';
import { Plaza } from './plaza';
import { called, followLink, giveUp, jump, leavePlaza, night, room, selected, shown, walk } from './room';
import { close, view, type Sheet } from './screen';
import { ControlsSheet, HelpSheet, HistorySheet, Join, Lobby, Menu, PauseSheet, PlayerSheet, Results, SettingsSheet } from './screens';
import { calm, change, settings, type Action } from './settings';
import { pieceFor } from './sound';
import { piece, quiet } from './speaker';
import { debugScene, Table3D, Trouble } from './table';

/**
 * A key does what the button that carries it does, and nothing when that button is not there. Only during a match, and
 * on the Plaza, where the main key jumps: on the other screens a stray Space would create a room, or start the next match for everyone.
 */
function perform(action: Action): void {
  if (action === 'mute') return change({ mute: !settings.value.mute });
  if (view.value.screen === 'plaza') return action === 'main' ? jump() : action === 'menu' ? leavePlaza() : undefined;
  if (view.value.screen !== 'match') return;
  if (action === 'next') return browse(1);
  if (action === 'previous') return browse(-1);
  const emotes = document.querySelector<HTMLElement>('.emotes:popover-open');
  if (action === 'menu' && emotes) return emotes.hidePopover();
  if (action === 'menu' && selected.value !== null) return closeDeed();
  for (const button of document.querySelectorAll<HTMLElement>(`[data-key=${action}]`)) {
    if (button.checkVisibility({ visibilityProperty: true }) && button.ariaDisabled !== 'true') return button.click();
  }
}

/** What is open is closed. With nothing open the way out comes into sight, but whoever wants to take it has to say so. */
function goBack(): void {
  if (close()) return;
  if (view.value.screen === 'join') return giveUp();
  perform('menu');
  document.querySelector<HTMLElement>('.screen [data-key=leave]')?.focus({ focusVisible: true });
}

/**
 * An enlarged page stays enlarged while the phone turns, and then half of the buttons are off the screen. So for a
 * moment it may not be larger than it is, until the phone has turned. After that two fingers can enlarge it again.
 */
const meta = document.querySelector<HTMLMetaElement>('meta[name=viewport]')!;
const usual = meta.content;
function upTo(scale: number): void {
  meta.content = `${usual}, maximum-scale=${scale}`;
  document.body.style.minHeight = `${scale}px`; // Chrome looks at the new limit only when something moves. The page is taller than that anyway
}
let turning: ReturnType<typeof setTimeout> | undefined;
matchMedia('(orientation: portrait)').addEventListener('change', () => {
  if (visualViewport!.scale <= 1) return; // whoever has enlarged nothing is never kept from it
  upTo(1);
  clearTimeout(turning);
  turning = setTimeout(upTo, 500, 5); // as far as browsers go by themselves
});

listenKeys(perform, () => view.value.screen === 'plaza', walk);
followLink();
effect(() => void document.documentElement.classList.toggle('calm', calm.value));
if (debugScene === null) {
  catchBack(computed(() => view.value.screen !== 'menu' || view.value.sheets.length > 0), goBack);
  keepScreenOn(computed(() => room.value?.phase === 'playing'));
  // For whoever is looking at another tab, where the game is silent.
  const title = document.title;
  effect(() => void (document.title = called.value ? `${t('yourTurn')}! ${title}` : title));
  effect(() => void (piece.value = pieceFor(view.value.screen, night.value)));
  // The settings are the exception: whoever moves a volume there wants to hear it.
  effect(() => void (quiet.value = room.value?.phase === 'paused' && view.value.sheets.at(-1) !== 'settings'));
}

function Screen() {
  const state = shown.value;
  switch (view.value.screen) {
    case 'menu':
      return <Menu />;
    case 'join':
      return <Join />;
    case 'lobby':
      return <Lobby />;
    case 'plaza':
      return <Plaza />;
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
    case 'history':
      return state && <HistorySheet state={state} />;
    case 'player':
      return state && <PlayerSheet state={state} />;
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
