/**
 * Sleep timer that outlives individual videos. It compares against a wall-clock deadline,
 * so throttled background timers can fire late but never lose track of time.
 */

export const SLEEP_OPTIONS_MINUTES = [15, 30, 45, 60, 90];

export function createSleepTimer({ onChange = () => {}, onExpire = () => {}, now = () => Date.now() } = {}) {
  let deadline = null;
  let minutes = 0;
  let interval = null;

  function stop() {
    clearInterval(interval);
    interval = null;
    deadline = null;
    minutes = 0;
  }

  function remainingSeconds() {
    return deadline === null ? 0 : Math.max(0, Math.ceil((deadline - now()) / 1000));
  }

  function tick() {
    if (deadline === null) return;
    const expired = remainingSeconds() === 0;
    if (expired) stop();
    onChange();
    if (expired) onExpire();
  }

  return {
    /** Starts a new countdown; 0 turns the timer off. */
    set(nextMinutes) {
      stop();
      if (nextMinutes > 0) {
        minutes = nextMinutes;
        deadline = now() + nextMinutes * 60000;
        interval = setInterval(tick, 1000);
      }
      onChange();
    },
    get minutes() {
      return minutes;
    },
    remainingSeconds,
    tick
  };
}
