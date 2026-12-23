import type { RuneStat } from "@los/shared";

/** The client's own rune data: what it writes under each rune at the end of a game ("Total Healing: @eogvar1@"). */
export interface ClientPerk {
  id: number;
  endOfGameStatDescs?: string[];
}

/**
 * Lines the client gets wrong: Lethal Tempo's "uptime" is its damage printed as a time, and Press the Attack's two lines
 * are the same number.
 */
const WRONG: Record<number, string> = { 8008: "{1}:{2}", 8005: "{2}" };

/** The client's lines as a label and a value to fill in with the rune's three numbers: "Percent of game active", "{1}%". */
export function runeStats({ id, endOfGameStatDescs = [] }: ClientPerk): RuneStat[] {
  return endOfGameStatDescs
    .flatMap((desc) => desc.split(/<br\s*\/?>/i))
    .flatMap((line) => {
      const text = line
        .replace(/<[^>]*>/g, "")
        .replace(/@eogvar([123])@/g, "{$1}")
        .trim()
        .replace(/\.$/, "");
      const cut = text.indexOf(":");
      const value = text.slice(cut + 1).trim();
      // "--" is a rune nothing is counted for.
      if (cut < 1 || !/\{[123]\}/.test(value) || WRONG[id] === value) return [];
      return [{ label: text.slice(0, cut).trim(), value }];
    });
}
