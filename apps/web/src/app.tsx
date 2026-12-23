import { useEffect, useRef } from 'preact/hooks';
import { t } from './i18n';
import { createRoom, joinRoom, lastRoll, problem, roll, roomCode, status } from './room';

function Cube() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let release: (() => void) | undefined;
    let gone = false;
    // Loaded after the page works, so three.js never delays the menu.
    import('./scene')
      .then(({ mountCube }) => {
        if (!gone && canvas.current) release = mountCube(canvas.current);
      })
      // No WebGL, or the file did not load: the page works without the cube. The fallback message is AC-9.3, phase 04.
      .catch(() => undefined);
    return () => {
      gone = true;
      release?.();
    };
  }, []);
  return <canvas ref={canvas} class="cube" aria-hidden="true" />;
}

function Lobby() {
  const busy = status.value === 'connecting';
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    joinRoom(String(new FormData(event.currentTarget as HTMLFormElement).get('code') ?? ''));
  };
  return (
    <>
      <button type="button" class="primary" disabled={busy} onClick={createRoom}>
        {t('createRoom')}
      </button>
      <form onSubmit={submit}>
        <label for="code">{t('codeLabel')}</label>
        <div class="row">
          <input
            id="code"
            name="code"
            defaultValue={roomCode.value}
            maxLength={5}
            autocomplete="off"
            autocapitalize="characters"
            spellcheck={false}
          />
          <button type="submit" disabled={busy}>
            {t('join')}
          </button>
        </div>
      </form>
    </>
  );
}

function Table() {
  const last = lastRoll.value;
  return (
    <>
      <p class="room">
        {t('room')} <strong data-testid="room-code">{roomCode}</strong>
      </p>
      <div class="roll" aria-live="polite">
        {last ? (
          <>
            <p class="dice" data-testid="dice">
              {last.dice[0]} + {last.dice[1]}
            </p>
            <p data-testid="roll-number">
              {t('rollNumber')}
              {last.n}
            </p>
          </>
        ) : (
          <p>{t('noRoll')}</p>
        )}
      </div>
      <button type="button" class="primary" onClick={roll}>
        {t('roll')}
      </button>
    </>
  );
}

export function App() {
  return (
    <main>
      <h1>Juragan</h1>
      <Cube />
      <section class="panel">
        {status.value === 'open' ? <Table /> : <Lobby />}
        <p class="notice" role="status">
          {status.value === 'connecting' ? t('connecting') : problem.value && t(problem.value)}
        </p>
      </section>
    </main>
  );
}
