import { t } from './i18n';
import { debugScene, Table3D, Trouble } from './table';
import { Match } from './match';
import { createRoom, joinRoom, mySeat, nickname, problem, room, roomCode, send, shown, status } from './room';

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
  const { phase, host, seats } = room.value!;
  const me = seats.find(({ id }) => id === mySeat.value);
  const code = (
    <p class="room">
      {t('room')} <strong data-testid="room-code">{roomCode}</strong>
    </p>
  );
  return (
    <>
      {!shown.value && code}
      {shown.value ? (
        <Match state={shown.value} />
      ) : (
        <ul>
          {seats.map(({ id, name, ready }) => (
            <li key={id}>
              {name} {phase === 'lobby' && (ready || id === host) && '✓'}
            </li>
          ))}
        </ul>
      )}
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
      {shown.value && code}
    </>
  );
}

export function App() {
  return (
    <>
      <Table3D />
      <main class={shown.value ? 'beside' : ''}>
        <Trouble />
        {!debugScene && (
          <section class="panel">
            {!shown.value && <h1>Juragan</h1>}
            {room.value ? <Table /> : <Entrance />}
            <p class="notice" role="status">
              {status.value === 'connecting' ? t('connecting') : status.value === 'lost' ? t('reconnecting') : problem.value && t(problem.value)}
            </p>
          </section>
        )}
      </main>
    </>
  );
}
