import type {
  AcceptInviteRequest,
  Credentials,
  InviteDto,
  InviteInfoDto,
  ItemDamageDto,
  ItemGameDto,
  RuneGameDto,
  RecapGameDto,
  InviteLinkDto,
  ManagedUserDto,
  Permission,
  MeDto,
  UpdateOwnAccountRequest,
  UpdateUserRequest,
  AccountDto,
  AddAccountRequest,
  ApiErrorBody,
  CreateFollowRequest,
  FollowRequestDto,
  UpdateAccountRequest,
  ErrorCode,
  GameRow,
  FeatsDto,
  GameRanksDto,
  ChampionSpellsDto,
  ItemDetailsDto,
  LiveGameDto,
  LiveScoutDto,
  MapDto,
  MasteryDto,
  MatchDetailDto,
  MatchListDto,
  MatchPerformanceDto,
  PerformanceDto,
  Position,
  RankedDto,
  StaticDataDto,
  StatusDto,
  TeammatesDto,
} from "@los/shared";
import { RANKED_QUEUE_TYPES } from "@los/shared";
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useI18n } from "../i18n/index.tsx";

/** An error the server explained: `code` and `params` let the UI word it in the viewer's language. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly code?: ErrorCode,
    readonly params: Record<string, string | number> = {},
  ) {
    super(message);
  }
}

/** Called when the server says the session is gone (expired, signed out elsewhere, password changed). */
let onSignedOut = () => {};
export const whenSignedOut = (handler: () => void) => {
  onSignedOut = handler;
};

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as ApiErrorBody | null;
    if (response.status === 401 && body?.code === "unauthenticated") onSignedOut();
    throw new ApiError(body?.error ?? `${response.status} ${response.statusText}`, body?.code, body?.params);
  }
  return response.status === 204 || response.status === 202 ? (undefined as T) : ((await response.json()) as T);
}

const withQuery = (path: string, query: string) => (query ? `${path}?${query}` : path);

/** Champion, item, rune and spell names in the viewer's language. */
/** Raise it when StaticDataDto gains a field: browsers keep an answer for an hour, and would go without the new field. */
const STATIC_SHAPE = 2;

export function useStatic() {
  const { ddragonLocale } = useI18n();
  return useQuery({
    queryKey: ["static", ddragonLocale],
    queryFn: () => api<StaticDataDto>(`/static?locale=${ddragonLocale}&shape=${STATIC_SHAPE}`),
    staleTime: Infinity,
    retry: 2,
  });
}

/** Item descriptions as they were on a game's patch; fetched the first time a tooltip opens. */
export function useItemDetails(patch: string | undefined, enabled: boolean) {
  const { ddragonLocale } = useI18n();
  return useQuery({
    queryKey: ["items", patch ?? "latest", ddragonLocale],
    queryFn: () => api<ItemDetailsDto>(`/static/items?locale=${ddragonLocale}${patch ? `&patch=${encodeURIComponent(patch)}` : ""}`),
    staleTime: Infinity,
    retry: 1,
    enabled,
  });
}

/** A champion's Q, W, E and R, and passive, for their names and icons; nothing to ask for champion 0 (a tower, a minion). */
export function useChampionSpells(championId: number) {
  const { ddragonLocale } = useI18n();
  return useQuery({
    queryKey: ["champion-spells", championId, ddragonLocale],
    queryFn: () => api<ChampionSpellsDto>(`/static/champions/${championId}?locale=${ddragonLocale}`),
    staleTime: Infinity,
    retry: 1,
    enabled: championId > 0,
  });
}

export const useStatus = (refetchInterval = 10_000) =>
  useQuery({ queryKey: ["status"], queryFn: () => api<StatusDto>("/status"), refetchInterval });

export const useAccounts = () =>
  useQuery({ queryKey: ["accounts"], queryFn: () => api<AccountDto[]>("/accounts"), refetchInterval: 20_000 });

export const useLive = () =>
  useQuery({ queryKey: ["live"], queryFn: () => api<LiveGameDto[]>("/live"), refetchInterval: 30_000 });

/** Ranks and mastery are cached on the server; once a minute is enough to notice the game ended. */
export const useLiveScout = (puuid: string) =>
  useQuery({ queryKey: ["live-scout", puuid], queryFn: () => api<LiveScoutDto>(`/live/${encodeURIComponent(puuid)}/scout`), refetchInterval: 60_000, retry: false });

/** Data that depends on the filter bar keeps showing the previous result while the next one loads. */
const filtered = { placeholderData: keepPreviousData, staleTime: 30_000, refetchInterval: 120_000 } as const;

export const useGames = (query: string, enabled = true) =>
  useQuery({ queryKey: ["games", query], queryFn: () => api<GameRow[]>(withQuery("/games", query)), ...filtered, enabled });

export const useRanked = (query: string) =>
  useQuery({ queryKey: ["ranked", query], queryFn: () => api<RankedDto>(withQuery("/ranked", query)), ...filtered });

export const useMastery = (query: string) =>
  useQuery({ queryKey: ["mastery", query], queryFn: () => api<MasteryDto[]>(withQuery("/mastery", query)), ...filtered });

export const useTeammates = (query: string) =>
  useQuery({ queryKey: ["teammates", query], queryFn: () => api<TeammatesDto>(withQuery("/teammates", query)), ...filtered });

export const useItemGames = (query: string) =>
  useQuery({ queryKey: ["item-games", query], queryFn: () => api<ItemGameDto[]>(withQuery("/items", query)), ...filtered });

export const useItemDamage = (query: string) =>
  useQuery({ queryKey: ["item-damage", query], queryFn: () => api<ItemDamageDto[]>(withQuery("/items/damage", query)), ...filtered });

export const useRuneGames = (query: string) =>
  useQuery({ queryKey: ["rune-games", query], queryFn: () => api<RuneGameDto[]>(withQuery("/runes", query)), ...filtered });

export const useRecapGames = (query: string) =>
  useQuery({ queryKey: ["recap-games", query], queryFn: () => api<RecapGameDto[]>(withQuery("/recap", query)), ...filtered });

export const useFeats = (query: string) => useQuery({ queryKey: ["feats", query], queryFn: () => api<FeatsDto>(withQuery("/feats", query)), ...filtered });

export const useMap = (query: string) => useQuery({ queryKey: ["map", query], queryFn: () => api<MapDto>(withQuery("/map", query)), ...filtered });

export const useMatchPerformance = (matchId: string, enabled: boolean) =>
  useQuery({ queryKey: ["match-performance", matchId], queryFn: () => api<MatchPerformanceDto[]>(`/matches/${matchId}/performance`), staleTime: 10 * 60_000, enabled });

/** A champion's last games in one role (the most played when none is given), next to other players'. */
export const useChampionPerformance = (championId: number, query: string, position: Position | null) =>
  useQuery({
    queryKey: ["performance", championId, query, position],
    queryFn: () => api<PerformanceDto>(withQuery(`/performance/${championId}`, [query, position && `position=${position}`].filter(Boolean).join("&"))),
    ...filtered,
  });

/** The ranks of a game that just ended are read a moment after it is stored: look again until they are there. */
const awaitsRanks = (m: MatchDetailDto | undefined) =>
  !!m && m.queueId in RANKED_QUEUE_TYPES && !m.remake && Object.keys(m.ranks?.players ?? {}).length < m.participants.length && Date.now() - (m.start + m.duration * 1000) < 60 * 60_000;

export const useMatch = (matchId: string) =>
  useQuery({
    queryKey: ["match", matchId],
    queryFn: () => api<MatchDetailDto>(`/matches/${matchId}`),
    staleTime: Infinity,
    refetchInterval: (query) => (awaitsRanks(query.state.data) ? 30_000 : false),
  });

/** The players' ranks today: only asked for on a click (`refetch`), then kept while the server would answer the same. */
export const useRanksToday = (matchId: string) =>
  useQuery({ queryKey: ["ranks-today", matchId], queryFn: () => api<GameRanksDto>(`/matches/${matchId}/ranks`), enabled: false, retry: false, gcTime: 15 * 60_000 });

const PAGE = 20;
export const useMatchList = (query: string) =>
  useInfiniteQuery({
    queryKey: ["matches", query],
    queryFn: ({ pageParam }) =>
      api<MatchListDto>(withQuery("/matches", [query, `limit=${PAGE}`, `offset=${pageParam}`].filter(Boolean).join("&"))),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.items.length, 0);
      return loaded < last.total ? loaded : undefined;
    },
    placeholderData: keepPreviousData,
  });

export function useAccountMutations() {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries();
  return {
    add: useMutation({
      mutationFn: (body: AddAccountRequest) => api<{ puuid: string }>("/accounts", { method: "POST", body: JSON.stringify(body) }),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (puuid: string) => api<void>(`/accounts/${puuid}`, { method: "DELETE" }),
      onSuccess: refresh,
    }),
    sync: useMutation({ mutationFn: () => api<void>("/sync", { method: "POST" }), onSuccess: refresh }),
    /** Color, lock or note: only the account list (and the colors it gives every page) changes. */
    update: useMutation({
      mutationFn: ({ puuid, ...body }: UpdateAccountRequest & { puuid: string }) => api<void>(`/accounts/${puuid}`, { method: "PATCH", body: JSON.stringify(body) }),
      onSuccess: () => Promise.all([client.invalidateQueries({ queryKey: ["accounts"] }), client.invalidateQueries({ queryKey: ["match"] })]),
    }),
  };
}

export const useFollowRequests = (enabled = true) =>
  useQuery({ queryKey: ["follow-requests"], queryFn: () => api<FollowRequestDto[]>("/follow-requests"), enabled, refetchInterval: 60_000 });

export function useFollowRequestMutations() {
  const client = useQueryClient();
  const refresh = () => Promise.all([client.invalidateQueries({ queryKey: ["follow-requests"] }), client.invalidateQueries({ queryKey: ["status"] })]);
  return {
    create: useMutation({
      mutationFn: (body: CreateFollowRequest) => api<FollowRequestDto>("/follow-requests", { method: "POST", body: JSON.stringify(body) }),
      onSuccess: refresh,
    }),
    // Approving adds an account: everything may change.
    approve: useMutation({ mutationFn: (id: number) => api<{ puuid: string }>(`/follow-requests/${id}/approve`, { method: "POST" }), onSuccess: () => client.invalidateQueries() }),
    decline: useMutation({ mutationFn: (id: number) => api<void>(`/follow-requests/${id}/decline`, { method: "POST" }), onSuccess: refresh }),
    remove: useMutation({ mutationFn: (id: number) => api<void>(`/follow-requests/${id}`, { method: "DELETE" }), onSuccess: refresh }),
  };
}

// Read again when the tab comes back or a page opens after a minute, so a permission the admin changed shows without a reload.
export const useMe = () => useQuery({ queryKey: ["me"], queryFn: () => api<MeDto>("/auth/me"), staleTime: 60_000, refetchOnWindowFocus: true, retry: 1 });

/** Whether the signed-in user may do something: the admin always may, a member when the admin allowed it. */
export function useCan() {
  const user = useMe().data?.user;
  return (permission: Permission) => !!user && (user.role === "admin" || user.permissions.includes(permission));
}

/**
 * Switches who is signed in, and drops everything cached for the previous person. `me` is set, not cleared: the
 * sign-in gate keeps watching that query, and a cleared one would leave it looking at a removed copy.
 */
export function switchUser(client: QueryClient, me: MeDto) {
  client.setQueryData(["me"], me);
  client.removeQueries({ predicate: (query) => query.queryKey[0] !== "me" });
}

export function useAuth() {
  const client = useQueryClient();
  const enter = (me: MeDto) => switchUser(client, me);
  return {
    signIn: useMutation({ mutationFn: (body: Credentials) => api<MeDto>("/auth/login", { method: "POST", body: JSON.stringify(body) }), onSuccess: enter }),
    setup: useMutation({ mutationFn: (body: Credentials) => api<MeDto>("/auth/setup", { method: "POST", body: JSON.stringify(body) }), onSuccess: enter }),
    signOut: useMutation({
      mutationFn: () => api<void>("/auth/logout", { method: "POST" }),
      onSettled: () => enter({ user: null, setupRequired: false }),
    }),
    updateOwn: useMutation({
      mutationFn: (body: UpdateOwnAccountRequest) => api<MeDto>("/auth/account", { method: "PATCH", body: JSON.stringify(body) }),
      onSuccess: (me) => client.setQueryData(["me"], me),
    }),
  };
}

export const useUsers = (enabled: boolean) => useQuery({ queryKey: ["users"], queryFn: () => api<ManagedUserDto[]>("/users"), enabled });

export const useInvites = (enabled: boolean) => useQuery({ queryKey: ["invites"], queryFn: () => api<InviteDto[]>("/invites"), enabled });

export function useUserMutations() {
  const client = useQueryClient();
  const refresh = () => Promise.all([client.invalidateQueries({ queryKey: ["users"] }), client.invalidateQueries({ queryKey: ["invites"] })]);
  return {
    update: useMutation({
      mutationFn: ({ id, ...body }: UpdateUserRequest & { id: number }) => api<void>(`/users/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
      onSuccess: refresh,
    }),
    remove: useMutation({ mutationFn: (id: number) => api<void>(`/users/${id}`, { method: "DELETE" }), onSuccess: refresh }),
    invite: useMutation({ mutationFn: (puuids: string[]) => api<InviteLinkDto>("/invites", { method: "POST", body: JSON.stringify({ puuids }) }), onSuccess: refresh }),
    resetLink: useMutation({ mutationFn: (id: number) => api<InviteLinkDto>(`/users/${id}/reset-link`, { method: "POST" }), onSuccess: refresh }),
    revoke: useMutation({ mutationFn: (id: number) => api<void>(`/invites/${id}`, { method: "DELETE" }), onSuccess: refresh }),
  };
}

/** What a one-time link is for; null when it expired or was used. */
export const useLinkInfo = (token: string) =>
  useQuery({
    queryKey: ["link", token],
    queryFn: () => api<InviteInfoDto>(`/auth/invite/${encodeURIComponent(token)}`).catch((error) => (error instanceof ApiError && error.code === "inviteInvalid" ? null : Promise.reject(error))),
    retry: false,
  });

export function useAcceptLink(token: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: AcceptInviteRequest) => api<MeDto>(`/auth/invite/${encodeURIComponent(token)}`, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: (me) => {
      // Leave the link's address: reloading it would only say it was used.
      window.history.replaceState(null, "", "/");
      switchUser(client, me);
    },
  });
}

/** The address to send for a link. */
export const linkUrl = (token: string) => `${window.location.origin}/invite/${token}`;
