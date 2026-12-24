import { accountRegion, isPlatform, PLATFORMS, type Platform } from "@los/shared";
import { parseLimitHeader, RateLimiter } from "./rateLimiter.ts";
import type {
  AccountDto,
  AccountRegionDto,
  ChampionMasteryDto,
  CurrentGameInfo,
  LeagueEntryDto,
  MatchDto,
  SummonerDto,
  TimelineDto,
} from "./types.ts";

export class RiotApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** The key is missing, expired or revoked: stop calling until it is replaced. */
export class RiotAuthError extends RiotApiError {
  constructor(
    message: string,
    status: number,
    readonly code: "keyMissing" | "keyRejected",
  ) {
    super(message, status);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class RiotClient {
  readonly limiter = new RateLimiter();
  /** null until a call answers; false after a 401/403. */
  keyValid: boolean | null = null;

  constructor(private apiKey: string) {}

  get configured() {
    return this.apiKey.length > 0;
  }

  /** Whether Riot can be asked `calls` more things right now while leaving the sync a fifth of the limit. */
  hasRoom(platform: Platform, calls: number) {
    return this.limiter.hasRoom(platform, calls, 0.8);
  }

  private async request<T>(host: string, path: string, { allow404 = false } = {}): Promise<T | null> {
    if (!this.configured) throw new RiotAuthError("RIOT_API_KEY is not set", 401, "keyMissing");
    for (let attempt = 0; ; attempt++) {
      await this.limiter.acquire(host);
      let response: Response;
      try {
        response = await fetch(`https://${host}.api.riotgames.com${path}`, {
          headers: { "X-Riot-Token": this.apiKey },
        });
      } catch (error) {
        if (attempt >= 3) throw error;
        await sleep(2000 * (attempt + 1));
        continue;
      }

      const limits = parseLimitHeader(response.headers.get("X-App-Rate-Limit"));
      if (limits) this.limiter.setLimits(host, limits);

      if (response.ok) {
        this.keyValid = true;
        return (await response.json()) as T;
      }
      if (response.status === 404 && allow404) {
        this.keyValid = true;
        return null;
      }
      if (response.status === 401 || response.status === 403) {
        this.keyValid = false;
        throw new RiotAuthError(`Riot rejected the API key (${response.status}). Development keys expire every 24h.`, response.status, "keyRejected");
      }
      if (response.status === 429) {
        const retryAfter = Number(response.headers.get("Retry-After") ?? 5);
        this.limiter.block(host, retryAfter * 1000);
        if (attempt >= 5) throw new RiotApiError("Rate limited by Riot", 429);
        continue;
      }
      if (response.status >= 500 && attempt < 3) {
        await sleep(2000 * (attempt + 1));
        continue;
      }
      throw new RiotApiError(`${response.status} on ${path}`, response.status);
    }
  }

  private required<T>(value: T | null, what: string): T {
    if (value === null) throw new RiotApiError(`${what} not found`, 404);
    return value;
  }

  async accountByRiotId(platform: Platform, gameName: string, tagLine: string) {
    const path = `/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`;
    return this.request<AccountDto>(accountRegion(platform), path, { allow404: true });
  }

  async accountByPuuid(platform: Platform, puuid: string) {
    return this.required(
      await this.request<AccountDto>(accountRegion(platform), `/riot/account/v1/accounts/by-puuid/${puuid}`),
      "Account",
    );
  }

  /** The League server an account plays on, e.g. "euw1". */
  async activePlatform(puuid: string): Promise<Platform | null> {
    const result = await this.request<AccountRegionDto>("europe", `/riot/account/v1/region/by-game/lol/by-puuid/${puuid}`, {
      allow404: true,
    });
    const region = result?.region?.toLowerCase();
    return region && isPlatform(region) ? region : null;
  }

  async summoner(platform: Platform, puuid: string) {
    return this.request<SummonerDto>(platform, `/lol/summoner/v4/summoners/by-puuid/${puuid}`, { allow404: true });
  }

  async matchIds(platform: Platform, puuid: string, { start = 0, count = 100 } = {}) {
    const path = `/lol/match/v5/matches/by-puuid/${puuid}/ids?start=${start}&count=${count}`;
    return (await this.request<string[]>(PLATFORMS[platform].region, path)) ?? [];
  }

  async match(platform: Platform, matchId: string) {
    return this.request<MatchDto>(PLATFORMS[platform].region, `/lol/match/v5/matches/${matchId}`, { allow404: true });
  }

  async timeline(platform: Platform, matchId: string) {
    return this.request<TimelineDto>(PLATFORMS[platform].region, `/lol/match/v5/matches/${matchId}/timeline`, {
      allow404: true,
    });
  }

  async leagueEntries(platform: Platform, puuid: string) {
    return (await this.request<LeagueEntryDto[]>(platform, `/lol/league/v4/entries/by-puuid/${puuid}`)) ?? [];
  }

  async masteries(platform: Platform, puuid: string) {
    return (
      (await this.request<ChampionMasteryDto[]>(platform, `/lol/champion-mastery/v4/champion-masteries/by-puuid/${puuid}`)) ?? []
    );
  }

  /** null when the player is not in a game. */
  /** null when the player never played the champion. */
  async championMastery(platform: Platform, puuid: string, championId: number) {
    return this.request<ChampionMasteryDto>(platform, `/lol/champion-mastery/v4/champion-masteries/by-puuid/${puuid}/by-champion/${championId}`, { allow404: true });
  }

  async activeGame(platform: Platform, puuid: string) {
    return this.request<CurrentGameInfo>(platform, `/lol/spectator/v5/active-games/by-summoner/${puuid}`, { allow404: true });
  }
}
