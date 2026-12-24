// Where the board can be seen: the part of the screen that no panel covers.
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const within = (values: number[], size: number): number[] => values.filter((value) => value >= 0 && value <= size);

/** The best empty rectangle. The board is about as wide as it is high, so what counts is the shorter side. */
export function freeArea(width: number, height: number, panels: readonly Box[]): Box {
  let best: Box = { left: 0, top: 0, right: width, bottom: height };
  let most = 0;
  // Every side of the best one touches the edge of the screen or of a panel. There are a handful of panels, so try them all.
  for (const left of within([0, ...panels.map((panel) => panel.right)], width)) {
    for (const right of within([width, ...panels.map((panel) => panel.left)], width)) {
      for (const top of within([0, ...panels.map((panel) => panel.bottom)], height)) {
        for (const bottom of within([height, ...panels.map((panel) => panel.top)], height)) {
          const [across, down] = [right - left, bottom - top];
          if (across <= 0 || down <= 0) continue;
          const worth = Math.min(across, down) + Math.max(across, down) / 10;
          if (worth <= most || panels.some((panel) => panel.left < right && panel.right > left && panel.top < bottom && panel.bottom > top)) continue;
          most = worth;
          best = { left, top, right, bottom };
        }
      }
    }
  }
  return best;
}
