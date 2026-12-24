import { isPlatform, type Platform } from "@los/shared";

/** The server a game was played on: match ids start with it ("EUW1_8084971440"). */
export function platformOfMatch(matchId: string): Platform | null {
  const prefix = matchId.split("_")[0]?.toLowerCase() ?? "";
  return isPlatform(prefix) ? prefix : null;
}
