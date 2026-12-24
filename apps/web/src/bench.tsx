// What ?bench puts over the stress scene: how long it still takes, five taps to time, and the result to copy.
import { signal } from '@preact/signals';
import { render } from 'preact';
import { t } from './i18n';
import { measure } from './scene/bench';
import type { Table } from './scene/open';
import type { Stage } from './scene/stage';

const TAPS = 5;
const left = signal(0);
const result = signal<Record<string, string> | null>(null);
const taps = signal<number[]>([]);
const isSpoiled = signal(false);
const isCopied = signal(false);

/** From the finger to the picture after the one that shows the change, so rather too long than too short. */
function tap({ timeStamp }: PointerEvent): void {
  requestAnimationFrame(() => requestAnimationFrame((now) => (taps.value = [...taps.value, now - timeStamp])));
}

function Bench() {
  if (isSpoiled.value)
    return (
      <div class="bench" role="alert">
        <p>{t('benchHidden')}</p>
        <button type="button" class="second" onClick={() => location.reload()}>
          {t('benchAgain')}
        </button>
      </div>
    );
  if (!result.value)
    return (
      <div class="bench" role="status">
        {t('benchWait', { n: Math.ceil(left.value) })}
      </div>
    );
  if (taps.value.length < TAPS)
    return (
      <div class="bench">
        <button type="button" class="second" onPointerDown={tap}>
          {t('benchTap', { n: TAPS - taps.value.length })}
        </button>
      </div>
    );
  const text = Object.entries({ ...result.value, tap: `${taps.value.map((time) => time.toFixed(0)).join(', ')} ms` })
    .map(([name, value]) => `${name} ${value}`)
    .join('\n');
  return (
    <div class="bench">
      <pre data-testid="bench-result">{text}</pre>
      {navigator.clipboard && (
        <button type="button" class="second" onClick={() => void navigator.clipboard.writeText(text).then(() => (isCopied.value = true), () => undefined)}>
          <span aria-live="polite">{t(isCopied.value ? 'benchCopied' : 'benchCopy')}</span>
        </button>
      )}
    </div>
  );
}

export async function start(stage: Stage, table: Table, seconds: number): Promise<void> {
  const spoil = () => (isSpoiled.value ||= document.hidden && !result.value);
  document.addEventListener('visibilitychange', spoil);
  spoil();
  render(<Bench />, document.body.appendChild(document.createElement('div')));
  result.value = await measure(stage, table, seconds, (seconds) => (left.value = seconds));
}
