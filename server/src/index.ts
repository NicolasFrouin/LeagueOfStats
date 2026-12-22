import { createApp } from "./api/app.ts";
import { createFirstAdmin, userCount } from "./auth/users.ts";
import { openDb } from "./db/client.ts";
import { demoLiveGame } from "./demo/live.ts";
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

// With ADMIN_USERNAME and ADMIN_PASSWORD set, the admin exists before the site is reachable, and nobody can claim
// it from the browser; without them, the first visitor creates it.
const adminFromEnv = !env.demo && !!env.adminUsername && !!env.adminPassword;
if (adminFromEnv && userCount(db) === 0) {
  try {
    const admin = await createFirstAdmin(db, { username: env.adminUsername, password: env.adminPassword });
    console.log(`[auth] admin account "${admin.username}" created from ADMIN_USERNAME / ADMIN_PASSWORD`);
  } catch (error) {
    console.error(`[auth] could not create the admin account from ADMIN_USERNAME / ADMIN_PASSWORD: ${(error as Error).message}`);
  }
}

const app = createApp({
  db,
  riot,
  engine,
  staticData,
  demo: env.demo,
  pollIntervalSeconds: env.pollIntervalSeconds,
  setupAllowed: !adminFromEnv,
  clientIpHeader: env.clientIpHeader,
  webDist: env.webDist,
});

void staticData.get();
if (env.demo) {
  console.log("[demo] showing generated data; nothing is fetched from Riot.");
  // The first account is always in a made-up game, so the live banner and the scout have something to show.
  const tick = () => {
    const game = demoLiveGame(db);
    if (game) engine.live.set(game.puuid, game);
  };
  tick();
  setInterval(tick, 60_000);
} else engine.start();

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
