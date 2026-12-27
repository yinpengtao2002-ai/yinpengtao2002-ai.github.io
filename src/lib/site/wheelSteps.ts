/**
 * 把滚轮事件变成“往下一个 / 往上一个”：拨一下只走一步。
 * 触控板松手后还会靠惯性发一串越来越小的事件，这些不能算新的一步；
 * 一格一格的鼠标滚轮每次给同样大的数，连着拨就连着走。
 */
export function createWheelSteps({ rest = 420, quiet = 150, enough = 24 } = {}) {
  let last = -Infinity;
  let lockedUntil = -Infinity;
  let previous = 0;
  let sum = 0;
  let armed = true;

  /** 返回 1（下一个）、-1（上一个）或 0（不动） */
  return (delta: number, now: number): -1 | 0 | 1 => {
    const size = Math.abs(delta);
    const paused = now - last > quiet;
    const pushedAgain = size > 20 && (size > Math.abs(previous) * 1.6 || Math.sign(delta) !== Math.sign(previous));
    const notch = size >= 90 && size === Math.abs(previous);
    last = now;
    previous = delta;
    if (paused) sum = 0;
    if (now < lockedUntil) return 0;
    if (paused || pushedAgain || notch) armed = true;
    if (!armed) return 0;
    sum += delta;
    if (Math.abs(sum) < enough) return 0;
    lockedUntil = now + rest;
    armed = false;
    const step = sum > 0 ? 1 : -1;
    sum = 0;
    return step;
  };
}
