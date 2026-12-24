// What lies over the Plaza: the way back, and for fingers a stick to walk with and a button to jump.
import { useLayoutEffect, useRef } from 'preact/hooks';
import { t } from './i18n';
import { keyName, Notice } from './parts';
import { jump, leavePlaza, strolling, walk } from './room';
import { settings } from './settings';

/** So close to the middle a thumb only rests. A share of the way to the rim. */
const REST = 0.15;

function Stick() {
  const knob = useRef<HTMLSpanElement>(null);
  const go = (side: number, down: number) => {
    knob.current!.style.translate = `${side * 50}% ${down * 50}%`;
    walk(side, -down);
  };
  const follow = ({ currentTarget, pointerId, clientX, clientY }: PointerEvent) => {
    const base = currentTarget as HTMLElement;
    if (!base.hasPointerCapture(pointerId)) return;
    const { left, top, width } = base.getBoundingClientRect();
    const [side, down] = [((clientX - left) / width) * 2 - 1, ((clientY - top) / width) * 2 - 1];
    const far = Math.hypot(side, down);
    if (far < REST) return go(0, 0);
    const share = Math.min(1, 1 / far);
    go(side * share, down * share);
  };
  return (
    <div
      class="stick"
      aria-hidden="true"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        follow(event);
      }}
      onPointerMove={follow}
      onLostPointerCapture={() => go(0, 0)}
    >
      <span ref={knob} />
    </div>
  );
}

export function Plaza() {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => heading.current!.focus(), []);
  return (
    <main class="hud walk" data-testid="plaza">
      <h1 class="spoken" ref={heading} tabIndex={-1}>
        {t('plaza')}
      </h1>
      <button type="button" class="tool" onClick={leavePlaza}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M19 12H5M11 6l-6 6 6 6" />
        </svg>
        {t('back')}
      </button>
      <div class="told">
        <Notice />
        {!strolling.value && <p role="status">{t('loadingPlaza')}</p>}
      </div>
      {strolling.value && (
        <>
          <p class="keyed">{t('walkHelp', { key: keyName(settings.value.keys.main) })}</p>
          <Stick />
          {/* At once under a finger or the mouse; a click without either comes from the keyboard. */}
          <button type="button" class="jump" onPointerDown={jump} onClick={({ detail }) => detail === 0 && jump()}>
            {t('jump')}
          </button>
        </>
      )}
    </main>
  );
}
