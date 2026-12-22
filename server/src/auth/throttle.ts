/** Longer keys are cut: usernames and addresses are far shorter, and a key someone makes up must not fill the memory. */
const KEY_LENGTH = 64;

/**
 * Tries per key (a username, an address) in a sliding window. Past the limit, that key is refused until the window has
 * moved on, the right password included: accepting it would let someone guessing simply carry on.
 *
 * Count a try before checking its password, then take it back if it was right: tries sent all at once would otherwise
 * each be let in before the first one had failed.
 */
export class Throttle {
  private tries = new Map<string, number[]>();
  private sweptAt = Date.now();

  constructor(
    private limit: number,
    private windowMs: number,
  ) {}

  private recent(key: string, now = Date.now()) {
    return (this.tries.get(key.slice(0, KEY_LENGTH)) ?? []).filter((t) => now - t < this.windowMs);
  }

  blocked(key: string) {
    return this.recent(key).length >= this.limit;
  }

  count(key: string) {
    this.sweep();
    this.tries.set(key.slice(0, KEY_LENGTH), [...this.recent(key), Date.now()]);
  }

  /** The try just counted was a good one. */
  takeBack(key: string) {
    const left = this.recent(key).slice(0, -1);
    if (left.length) this.tries.set(key.slice(0, KEY_LENGTH), left);
    else this.reset(key);
  }

  reset(key: string) {
    this.tries.delete(key.slice(0, KEY_LENGTH));
  }

  /** Once per window, forgets the keys nobody tried since. */
  private sweep(now = Date.now()) {
    if (now - this.sweptAt < this.windowMs) return;
    this.sweptAt = now;
    for (const key of this.tries.keys()) if (!this.recent(key, now).length) this.tries.delete(key);
  }
}
