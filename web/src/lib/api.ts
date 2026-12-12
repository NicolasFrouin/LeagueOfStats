import type {
  AccountDto,
  AddAccountRequest,
  ApiErrorBody,
  ErrorCode,
  GameRow,
  ItemDetailsDto,
  LiveGameDto,
  MapEventDto,
  MasteryDto,
  MatchDetailDto,
  MatchListDto,
  RankedDto,
  StaticDataDto,
  StatusDto,
  TeammatesDto,
} from "@los/shared";
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as ApiErrorBody | null;
    throw new ApiError(body?.error ?? `${response.status} ${response.statusText}`, body?.code, body?.params);
  }
  return response.status === 204 || response.status === 202 ? (undefined as T) : ((await response.json()) as T);
}

const withQuery = (path: string, query: string) => (query ? `${path}?${query}` : path);

/** Champion, item, rune and spell names in the viewer's language. */
export function useStatic() {
  const { ddragonLocale } = useI18n();
  return useQuery({
    queryKey: ["static", ddragonLocale],
    queryFn: () => api<StaticDataDto>(`/static?locale=${ddragonLocale}`),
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

export const useStatus = (refetchInterval = 10_000) =>
  useQuery({ queryKey: ["status"], queryFn: () => api<StatusDto>("/status"), refetchInterval });

export const useAccounts = () =>
  useQuery({ queryKey: ["accounts"], queryFn: () => api<AccountDto[]>("/accounts"), refetchInterval: 20_000 });

export const useLive = () =>
  useQuery({ queryKey: ["live"], queryFn: () => api<LiveGameDto[]>("/live"), refetchInterval: 30_000 });

/** Data that depends on the filter bar keeps showing the previous result while the next one loads. */
const filtered = { placeholderData: keepPreviousData, staleTime: 30_000, refetchInterval: 120_000 } as const;

export const useGames = (query: string) =>
  useQuery({ queryKey: ["games", query], queryFn: () => api<GameRow[]>(withQuery("/games", query)), ...filtered });

export const useRanked = (query: string) =>
  useQuery({ queryKey: ["ranked", query], queryFn: () => api<RankedDto>(withQuery("/ranked", query)), ...filtered });

export const useMastery = (query: string) =>
  useQuery({ queryKey: ["mastery", query], queryFn: () => api<MasteryDto[]>(withQuery("/mastery", query)), ...filtered });

export const useTeammates = (query: string) =>
  useQuery({ queryKey: ["teammates", query], queryFn: () => api<TeammatesDto>(withQuery("/teammates", query)), ...filtered });

export const useMapEvents = (query: string) =>
  useQuery({ queryKey: ["map-events", query], queryFn: () => api<MapEventDto[]>(withQuery("/map-events", query)), ...filtered });

export const useMatch = (matchId: string) =>
  useQuery({ queryKey: ["match", matchId], queryFn: () => api<MatchDetailDto>(`/matches/${matchId}`), staleTime: Infinity });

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
  };
}
