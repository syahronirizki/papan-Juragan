// Knows what lies over the board, so that the camera can show things beside it.
import { useEffect, useRef } from 'preact/hooks';
import type { Box } from './scene/area';

const panels = new Set<Element>();
let changed: ((boxes: Box[]) => void) | null = null;

const measure = (): void => changed?.([...panels].map((panel) => panel.getBoundingClientRect()));
const observer = globalThis.ResizeObserver && new ResizeObserver(measure);
observer?.observe(document.documentElement); // in another window size a panel may keep its own size and only move

/** Whoever draws the board hears about every change, and about how it is now. */
export function onPanels(tell: ((boxes: Box[]) => void) | null): void {
  changed = tell;
  measure();
}

/** For an element that lies over the board: `<div ref={usePanel()}>`. */
export function usePanel<T extends Element>() {
  const element = useRef<T>(null);
  useEffect(() => {
    const panel = element.current;
    if (!panel) return;
    panels.add(panel);
    observer.observe(panel);
    return () => {
      panels.delete(panel);
      observer.unobserve(panel);
      measure();
    };
  }, []);
  return element;
}
