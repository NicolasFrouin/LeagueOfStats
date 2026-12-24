export interface Limit {
  count: number;
  windowMs: number;
}

/** Riot's default for personal and development keys; replaced by the X-App-Rate-Limit header once a call answers. */
export const DEFAULT_LIMITS: Limit[] = [
  { count: 20, windowMs: 1_000 },
  { count: 100, windowMs: 120_000 },
];

/** Riot counts from when it receives a call; leave a little room for clock and network skew. */
const SAFETY_MS = 75;

export function parseLimitHeader(header: string | null): Limit[] | null {
  if (!header) return null;
  const limits = header
    .split(",")
    .map((part) => part.split(":").map(Number))
    .filter(([count, seconds]) => count > 0 && seconds > 0)
    .map(([count, seconds]) => ({ count, windowMs: seconds * 1000 }));
  return limits.length ? limits : null;
}

/**
 * Sliding-window limiter, one per routing host (euw1, europe, ...): Riot enforces app limits per host.
 * Callers await `acquire` before each request.
 */
export class RateLimiter {
  private hosts = new Map<string, { limits: Limit[]; sent: number[]; blockedUntil: number }>();

  constructor(
    private now: () => number = Date.now,
    private sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  private host(name: string) {
    let state = this.hosts.get(name);
    if (!state) {
      state = { limits: DEFAULT_LIMITS, sent: [], blockedUntil: 0 };
      this.hosts.set(name, state);
    }
    return state;
  }

  /** Milliseconds to wait before one more request fits every window; 0 when it fits now. */
  waitTime(name: string): number {
    const state = this.host(name);
    const now = this.now();
    const longest = Math.max(...state.limits.map((l) => l.windowMs));
    state.sent = state.sent.filter((t) => t > now - longest - SAFETY_MS);
    let wait = Math.max(0, state.blockedUntil - now);
    for (const limit of state.limits) {
      const inWindow = state.sent.filter((t) => t > now - limit.windowMs - SAFETY_MS);
      if (inWindow.length >= limit.count) {
        const oldestThatMustExpire = inWindow[inWindow.length - limit.count];
        wait = Math.max(wait, oldestThatMustExpire + limit.windowMs + SAFETY_MS - now);
      }
    }
    return wait;
  }

  async acquire(name: string): Promise<void> {
    for (;;) {
      const wait = this.waitTime(name);
      if (wait <= 0) {
        this.host(name).sent.push(this.now());
        return;
      }
      await this.sleep(wait);
    }
  }

  /**
   * Whether `calls` more requests would go out without a long wait, using at most `share` of the longest window: what
   * somebody asks for on a page never takes everything from the sync.
   */
  hasRoom(name: string, calls: number, share: number): boolean {
    const state = this.host(name);
    const now = this.now();
    if (state.blockedUntil > now) return false;
    const longest = state.limits.reduce((a, b) => (b.windowMs > a.windowMs ? b : a));
    const used = state.sent.filter((t) => t > now - longest.windowMs - SAFETY_MS).length;
    return used + calls <= longest.count * share;
  }

  setLimits(name: string, limits: Limit[]) {
    this.host(name).limits = limits;
  }

  /** After a 429: nothing goes to this host until the Retry-After delay has passed. */
  block(name: string, ms: number) {
    const state = this.host(name);
    state.blockedUntil = Math.max(state.blockedUntil, this.now() + ms);
  }

  usage() {
    const now = this.now();
    return [...this.hosts.entries()].flatMap(([host, state]) =>
      state.limits.map((limit) => ({
        host,
        used: state.sent.filter((t) => t > now - limit.windowMs).length,
        limit: limit.count,
        windowSeconds: limit.windowMs / 1000,
      })),
    );
  }
}
