import { createApp } from "./api/app.ts";
import { openDb } from "./db/client.ts";
import { upgradeExtracted } from "./ingest/upgrade.ts";
import { env } from "./env.ts";
import { RiotClient } from "./riot/client.ts";
import { StaticData } from "./riot/ddragon.ts";
import { SyncEngine } from "./sync/engine.ts";

const db = openDb(env.dbPath);
const riot = new RiotClient(env.demo ? "" : env.riotApiKey);
const staticData = new StaticData(env.dataDir);
const engine = new SyncEngine(db, riot, {
  pollIntervalSeconds: env.pollIntervalSeconds,
  backfill: env.backfill,
  backfillTimelines: env.backfillTimelines,
});

const app = createApp({
  db,
  riot,
  engine,
  staticData,
  demo: env.demo,
  pollIntervalSeconds: env.pollIntervalSeconds,
  basicAuth: env.basicAuthUser && env.basicAuthPassword ? { username: env.basicAuthUser, password: env.basicAuthPassword } : undefined,
  webDist: env.webDist,
});

void staticData.get();
if (env.demo) console.log("[demo] showing generated data; nothing is fetched from Riot.");
else engine.start();

const server = Bun.serve({ hostname: env.host, port: env.port, fetch: app.fetch, idleTimeout: 60 });
console.log(`LeagueOfStats on http://localhost:${server.port} (database: ${env.dbPath})`);
void upgradeExtracted(db).catch((error) => console.error("[upgrade] failed", error));

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    engine.stop();
    server.stop();
    db.$client.close();
    process.exit(0);
  });
}
