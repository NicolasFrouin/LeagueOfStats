import { describe, expect, test } from "bun:test";
import { parseLimitHeader, RateLimiter } from "./rateLimiter.ts";

function fakeClock() {
  let now = 1_000_000;
  return {
    now: () => now,
    sleep: async (ms: number) => {
      now += ms;
    },
  };
}

describe("parseLimitHeader", () => {
  test("reads Riot's count:seconds pairs", () => {
    expect(parseLimitHeader("20:1,100:120")).toEqual([
      { count: 20, windowMs: 1000 },
      { count: 100, windowMs: 120_000 },
    ]);
  });

  test("ignores a missing or malformed header", () => {
    expect(parseLimitHeader(null)).toBeNull();
    expect(parseLimitHeader("nope")).toBeNull();
  });
});

describe("RateLimiter", () => {
  test("lets 20 calls through at once, then waits for the 1 second window", async () => {
    const clock = fakeClock();
    const limiter = new RateLimiter(clock.now, clock.sleep);
    const start = clock.now();
    for (let i = 0; i < 20; i++) await limiter.acquire("euw1");
    expect(clock.now()).toBe(start);
    await limiter.acquire("euw1");
    expect(clock.now() - start).toBeGreaterThanOrEqual(1000);
    expect(clock.now() - start).toBeLessThan(1200);
  });

  test("never sends more than 100 calls in 2 minutes", async () => {
    const clock = fakeClock();
    const limiter = new RateLimiter(clock.now, clock.sleep);
    const sent: number[] = [];
    for (let i = 0; i < 250; i++) {
      await limiter.acquire("europe");
      sent.push(clock.now());
    }
    for (let i = 100; i < sent.length; i++) expect(sent[i] - sent[i - 100]).toBeGreaterThanOrEqual(120_000);
    for (let i = 20; i < sent.length; i++) expect(sent[i] - sent[i - 20]).toBeGreaterThanOrEqual(1000);
  });

  test("counts each routing host separately", async () => {
    const clock = fakeClock();
    const limiter = new RateLimiter(clock.now, clock.sleep);
    const start = clock.now();
    for (let i = 0; i < 20; i++) await limiter.acquire("euw1");
    for (let i = 0; i < 20; i++) await limiter.acquire("europe");
    expect(clock.now()).toBe(start);
  });

  test("tells whether some calls fit while leaving a share to the others", async () => {
    const clock = fakeClock();
    const limiter = new RateLimiter(clock.now, clock.sleep);
    expect(limiter.hasRoom("euw1", 80, 0.8)).toBe(true);
    expect(limiter.hasRoom("euw1", 81, 0.8)).toBe(false);
    for (let i = 0; i < 71; i++) await limiter.acquire("euw1");
    expect(limiter.hasRoom("euw1", 10, 0.8)).toBe(false);
    expect(limiter.hasRoom("euw1", 9, 0.8)).toBe(true);
    // Another server has its own limit.
    expect(limiter.hasRoom("na1", 10, 0.8)).toBe(true);
    await clock.sleep(121_000);
    expect(limiter.hasRoom("euw1", 10, 0.8)).toBe(true);
    limiter.block("euw1", 5000);
    expect(limiter.hasRoom("euw1", 1, 0.8)).toBe(false);
  });

  test("holds every call after a 429 until Retry-After has passed", async () => {
    const clock = fakeClock();
    const limiter = new RateLimiter(clock.now, clock.sleep);
    const start = clock.now();
    limiter.block("euw1", 5000);
    await limiter.acquire("euw1");
    expect(clock.now() - start).toBeGreaterThanOrEqual(5000);
  });
});
