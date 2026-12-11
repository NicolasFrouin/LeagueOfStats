import type { StaticDataDto } from "@los/shared";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const DDRAGON = "https://ddragon.leagueoflegends.com";
const QUEUES_URL = "https://static.developer.riotgames.com/docs/lol/queues.json";
const ONE_DAY = 24 * 60 * 60 * 1000;

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} on ${url}`);
  return (await response.json()) as T;
}

interface DDragonChampion {
  key: string;
  id: string;
  name: string;
}
interface DDragonItem {
  name: string;
  gold: { total: number };
}
interface DDragonRuneTree {
  id: number;
  key: string;
  name: string;
  icon: string;
  slots: { runes: { id: number; name: string; icon: string }[] }[];
}
interface DDragonSpell {
  key: string;
  id: string;
  name: string;
}

async function download(locale: string): Promise<StaticDataDto> {
  const [version] = await getJson<string[]>(`${DDRAGON}/api/versions.json`);
  const base = `${DDRAGON}/cdn/${version}/data/${locale}`;
  const [champions, items, runes, spells, queues] = await Promise.all([
    getJson<{ data: Record<string, DDragonChampion> }>(`${base}/champion.json`),
    getJson<{ data: Record<string, DDragonItem> }>(`${base}/item.json`),
    getJson<DDragonRuneTree[]>(`${base}/runesReforged.json`),
    getJson<{ data: Record<string, DDragonSpell> }>(`${base}/summoner.json`),
    getJson<{ queueId: number; map: string; description: string | null }[]>(QUEUES_URL).catch(() => []),
  ]);

  const data: StaticDataDto = { version, champions: {}, items: {}, runes: {}, spells: {}, queues: {} };
  for (const c of Object.values(champions.data)) data.champions[Number(c.key)] = { key: c.id, name: c.name };
  for (const [id, item] of Object.entries(items.data)) data.items[Number(id)] = { name: item.name, gold: item.gold.total };
  for (const tree of runes) {
    data.runes[tree.id] = { name: tree.name, icon: tree.icon };
    for (const slot of tree.slots) for (const r of slot.runes) data.runes[r.id] = { name: r.name, icon: r.icon };
  }
  for (const s of Object.values(spells.data)) data.spells[Number(s.key)] = { key: s.id, name: s.name };
  for (const q of queues) {
    if (q.description) data.queues[q.queueId] = q.description.replace(/ games$/, "").replace(/^5v5 /, "");
  }
  return data;
}

/** Champion, item, rune and spell names from Data Dragon, cached on disk and refreshed daily. */
export class StaticData {
  private data: StaticDataDto | null = null;
  private fetchedAt = 0;
  private loading: Promise<StaticDataDto | null> | null = null;
  private dir: string;

  constructor(
    dataDir: string,
    private locale: string,
  ) {
    this.dir = resolve(dataDir, "ddragon");
    mkdirSync(this.dir, { recursive: true });
    this.data = this.readCache();
  }

  private readCache(): StaticDataDto | null {
    const files = readdirSync(this.dir)
      .filter((f) => f.endsWith(`-${this.locale}.json`))
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    if (!files.length) return null;
    return JSON.parse(readFileSync(resolve(this.dir, files[0]), "utf8")) as StaticDataDto;
  }

  get version() {
    return this.data?.version ?? null;
  }

  async get(): Promise<StaticDataDto | null> {
    if (this.data && Date.now() - this.fetchedAt < ONE_DAY) return this.data;
    this.loading ??= download(this.locale)
      .then((fresh) => {
        const file = resolve(this.dir, `${fresh.version}-${this.locale}.json`);
        if (!existsSync(file)) writeFileSync(file, JSON.stringify(fresh));
        this.data = fresh;
        this.fetchedAt = Date.now();
        return fresh;
      })
      .catch((error) => {
        console.warn(`[ddragon] refresh failed, keeping cached data: ${error.message}`);
        this.fetchedAt = Date.now() - ONE_DAY + 10 * 60 * 1000;
        return this.data;
      })
      .finally(() => {
        this.loading = null;
      });
    return this.loading;
  }
}
