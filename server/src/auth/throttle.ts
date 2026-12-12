/**
 * Failed sign-ins per key (a username, an address) in a sliding window. Past the limit, sign-ins for that key are
 * refused until the window has moved on, which turns password guessing into a matter of years.
 */
export class Throttle {
  private failures = new Map<string, number[]>();

  constructor(
    private limit: number,
    private windowMs: number,
  ) {}

  private recent(key: string, now = Date.now()) {
    const list = (this.failures.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (list.length) this.failures.set(key, list);
    else this.failures.delete(key);
    return list;
  }

  blocked(key: string) {
    return this.recent(key).length >= this.limit;
  }

  fail(key: string) {
    const list = this.recent(key);
    list.push(Date.now());
    this.failures.set(key, list);
  }

  reset(key: string) {
    this.failures.delete(key);
  }
}
