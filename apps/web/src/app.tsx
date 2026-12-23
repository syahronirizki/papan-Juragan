import { useEffect, useRef } from 'preact/hooks';
import { t } from './i18n';
import { act, createRoom, joinRoom, lastRoll, mySeat, nickname, problem, room, roomCode, send, status } from './room';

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

function Entrance() {
  const busy = status.value === 'connecting';
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    joinRoom(String(new FormData(event.currentTarget as HTMLFormElement).get('code') ?? ''));
  };
  return (
    <>
      <label for="name">{t('nameLabel')}</label>
      <input
        id="name"
        value={nickname.value}
        maxLength={16}
        autocomplete="off"
        spellcheck={false}
        onInput={(event) => (nickname.value = event.currentTarget.value)}
      />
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
  const { phase, host, seats, match } = room.value!;
  const last = lastRoll.value;
  const me = seats.find(({ id }) => id === mySeat.value);
  const myTurn = match?.players[match.turn]?.id === mySeat.value;
  return (
    <>
      <p class="room">
        {t('room')} <strong data-testid="room-code">{roomCode}</strong>
      </p>
      <ul>
        {seats.map(({ id, name, ready }) => (
          <li key={id}>
            {name} {phase === 'lobby' && (ready || id === host) && '✓'}
          </li>
        ))}
      </ul>
      {phase === 'lobby' && host === mySeat.value && (
        <>
          <button type="button" onClick={() => send({ t: 'addBot' })}>
            {t('addBot')}
          </button>
          <button type="button" class="primary" onClick={() => send({ t: 'start' })}>
            {t('start')}
          </button>
        </>
      )}
      {phase === 'lobby' && host !== mySeat.value && (
        <button type="button" class="primary" onClick={() => send({ t: 'setReady', ready: !me?.ready })}>
          {t('ready')}
        </button>
      )}
      {match && (
        <>
          <p class="dice" data-testid="dice" aria-live="polite">
            {last && `${last[0]} + ${last[1]}`}
          </p>
          <button type="button" class="primary" disabled={!myTurn || match.step.type !== 'roll'} onClick={() => act({ type: 'roll' })}>
            {t('roll')}
          </button>
        </>
      )}
    </>
  );
}

export function App() {
  return (
    <main>
      <h1>Juragan</h1>
      <Cube />
      <section class="panel">
        {status.value === 'open' ? <Table /> : <Entrance />}
        <p class="notice" role="status">
          {status.value === 'connecting' ? t('connecting') : problem.value && t(problem.value)}
        </p>
      </section>
    </main>
  );
}
