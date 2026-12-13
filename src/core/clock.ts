export type Clock = () => Date;

let clock: Clock = () => new Date();

/** Current time. Tests replace it with `useClock`. */
export function now(): Date {
  return clock();
}

export function useClock(next: Clock): void {
  clock = next;
}

export function resetClock(): void {
  clock = () => new Date();
}
