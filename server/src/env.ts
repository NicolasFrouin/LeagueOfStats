import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

export const ROOT_DIR = resolve(import.meta.dir, "../..");

/** Bun only reads .env from the current directory; the workspace scripts run from server/, so read the root one too. */
function loadRootEnv() {
  const file = resolve(ROOT_DIR, ".env");
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    const [, key, raw] = match;
    if (process.env[key] !== undefined) continue;
    process.env[key] = parseEnvValue(raw);
  }
}

/** `KEY=value # note` drops the note; a quoted value keeps everything between its quotes. */
export function parseEnvValue(raw: string): string {
  const quoted = raw.match(/^(['"])(.*?)\1\s*(?:#.*)?$/);
  if (quoted) return quoted[2];
  return raw.replace(/(^|\s+)#.*$/, "").trim();
}
loadRootEnv();

function bool(value: string | undefined, fallback: boolean) {
  if (value === undefined || value === "") return fallback;
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

const demo = bool(process.env.DEMO, false);
const dataDir = resolve(ROOT_DIR, process.env.DATA_DIR ?? "data");
mkdirSync(dataDir, { recursive: true });

export const env = {
  demo,
  riotApiKey: process.env.RIOT_API_KEY?.trim() ?? "",
  host: process.env.HOST ?? "0.0.0.0",
  port: Number(process.env.PORT ?? 3000),
  pollIntervalSeconds: Math.max(30, Number(process.env.POLL_INTERVAL_SECONDS ?? 120)),
  backfill: bool(process.env.BACKFILL, true),
  backfillTimelines: bool(process.env.BACKFILL_TIMELINES, true),
  /** Creates the admin account on the first start (BASIC_AUTH_* is the name older deployments used). */
  adminUsername: (process.env.ADMIN_USERNAME || process.env.BASIC_AUTH_USER || "").trim(),
  adminPassword: process.env.ADMIN_PASSWORD || process.env.BASIC_AUTH_PASSWORD || "",
  clientIpHeader: process.env.CLIENT_IP_HEADER?.trim().toLowerCase() ?? "",
  dataDir,
  dbPath: process.env.DB_PATH
    ? resolve(ROOT_DIR, process.env.DB_PATH)
    : resolve(dataDir, demo ? "demo.sqlite" : "leagueofstats.sqlite"),
  webDist: resolve(ROOT_DIR, "web/dist"),
};
