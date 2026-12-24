/**
 * Makes a piece of music go round without a click, in place. The file starts a little before the first mark, so the last
 * 10 milliseconds before the second mark can turn into the 10 milliseconds before the first.
 */
export function closeLoop(channels: Float32Array[], rate: number, loop: readonly [from: number, to: number]): void {
  const [from, to] = [Math.round(loop[0] * rate), Math.round(loop[1] * rate)];
  const length = Math.round(rate / 100);
  for (const wave of channels)
    for (let i = 1; i <= length; i++) {
      const old = (i - 1) / length;
      wave[to - i] = wave[to - i]! * old + wave[from - i]! * (1 - old);
    }
}
