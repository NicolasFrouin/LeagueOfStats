import { COMMUNITY_DRAGON, DATA_DRAGON, DEFAULT_DDRAGON_LOCALE, DDRAGON_LOCALES, itemKind, type ChampionSpellsDto, type DDragonItemFields, type ItemDetailsDto, type StaticDataDto } from "@los/shared";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { augmentsOf, type ArenaAugment, type ClientAugment } from "./augments.ts";
import { runeStats, type ClientPerk } from "./runeStats.ts";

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
interface DDragonChampionSpells {
  spells: { name: string; image: { full: string } }[];
  passive?: { name: string; image: { full: string } };
}
interface DDragonItem extends DDragonItemFields {
  name: string;
  description?: string;
}

/** Patches as the games name them ("16.24"); Data Dragon publishes each as "16.24.1". */
export const PATCH_PATTERN = /^\d{1,2}\.\d{1,2}$/;
const ITEM_CACHE_SIZE = 8;
const CHAMPION_CACHE_SIZE = 200;
interface DDragonRuneTree {
  id: number;
  key: string;
  name: string;
  icon: string;
  slots: { runes: { id: number; name: string; icon: string; shortDesc?: string }[] }[];
}

/** Stat shards are not in runesReforged.json: their icons are fixed, their names written here. */
const STAT_SHARDS: Record<number, { icon: string; en: string; fr: string }> = {
  5008: { icon: "perk-images/StatMods/StatModsAdaptiveForceIcon.png", en: "Adaptive Force", fr: "Force adaptative" },
  5005: { icon: "perk-images/StatMods/StatModsAttackSpeedIcon.png", en: "Attack Speed", fr: "Vitesse d'attaque" },
  5007: { icon: "perk-images/StatMods/StatModsCDRScalingIcon.png", en: "Ability Haste", fr: "Accélération de compétence" },
  5010: { icon: "perk-images/StatMods/StatModsMovementSpeedIcon.png", en: "Move Speed", fr: "Vitesse de déplacement" },
  5001: { icon: "perk-images/StatMods/StatModsHealthScalingIcon.png", en: "Health Scaling", fr: "PV croissants" },
  5011: { icon: "perk-images/StatMods/StatModsHealthPlusIcon.png", en: "Health", fr: "PV" },
  5013: { icon: "perk-images/StatMods/StatModsTenacityIcon.png", en: "Tenacity and Slow Resist", fr: "Ténacité et résistance aux ralentissements" },
  5002: { icon: "perk-images/StatMods/StatModsArmorIcon.png", en: "Armor", fr: "Armure" },
  5003: { icon: "perk-images/StatMods/StatModsMagicResIcon.png", en: "Magic Resist", fr: "Résistance magique" },
};
interface DDragonSpell {
  key: string;
  id: string;
  name: string;
}

/** The client's own data in this language: Data Dragon does not say what a rune's numbers count, and has no augments. */
const clientData = (locale: string, file: string) => `${COMMUNITY_DRAGON}/latest/plugins/rcp-be-lol-game-data/global/${locale === DEFAULT_DDRAGON_LOCALE ? "default" : locale.toLowerCase()}/v1/${file}.json`;
const arenaData = (locale: string) => `${COMMUNITY_DRAGON}/latest/cdragon/arena/${locale.toLowerCase()}.json`;

/** `before` is what was known: it fills in for CommunityDragon, a volunteers' site, when it does not answer. */
async function download(locale: string, before: StaticDataDto | null): Promise<StaticDataDto> {
  const [version] = await getJson<string[]>(`${DATA_DRAGON}/api/versions.json`);
  const base = `${DATA_DRAGON}/cdn/${version}/data/${locale}`;
  const [champions, items, runes, spells, queues, perks, augments] = await Promise.all([
    getJson<{ data: Record<string, DDragonChampion> }>(`${base}/champion.json`),
    getJson<{ data: Record<string, DDragonItem> }>(`${base}/item.json`),
    getJson<DDragonRuneTree[]>(`${base}/runesReforged.json`),
    getJson<{ data: Record<string, DDragonSpell> }>(`${base}/summoner.json`),
    // Riot publishes queue descriptions in English only; the UI translates the common ones.
    getJson<{ queueId: number; map: string; description: string | null }[]>(QUEUES_URL).catch(() => []),
    getJson<ClientPerk[]>(clientData(locale, "perks")).catch((error) => {
      console.warn(`[ddragon] ${locale} rune numbers failed, keeping the last ones: ${error.message}`);
      return null;
    }),
    Promise.all([
      getJson<ClientAugment[]>(clientData(locale, "cherry-augments")),
      // Without the texts, the names and icons still tell the augments.
      getJson<{ augments: ArenaAugment[] }>(arenaData(locale)).catch(() => ({ augments: [] })),
    ])
      .then(([client, arena]) => augmentsOf(client, arena.augments, locale))
      .catch((error) => {
        console.warn(`[ddragon] ${locale} augments failed, keeping the last ones: ${error.message}`);
        return before?.augments;
      }),
  ]);

  const data: StaticDataDto = { version, champions: {}, items: {}, runes: {}, spells: {}, queues: {}, augments };
  for (const c of Object.values(champions.data)) data.champions[Number(c.key)] = { key: c.id, name: c.name };
  for (const [id, item] of Object.entries(items.data)) {
    data.items[Number(id)] = { name: item.name, gold: item.gold.total, kind: itemKind(Number(id), item, items.data) };
  }
  for (const tree of runes) {
    data.runes[tree.id] = { name: tree.name, icon: tree.icon };
    tree.slots.forEach((slot, row) => {
      for (const r of slot.runes) data.runes[r.id] = { name: r.name, icon: r.icon, desc: r.shortDesc, tree: tree.id, row };
    });
  }
  const counted = new Map(perks?.map((p) => [p.id, runeStats(p)]));
  for (const id of Object.keys(data.runes).map(Number)) {
    const stats = perks ? counted.get(id) : before?.runes[id]?.stats;
    if (stats?.length) data.runes[id].stats = stats;
  }
  for (const [id, shard] of Object.entries(STAT_SHARDS)) data.runes[Number(id)] = { name: locale.startsWith("fr") ? shard.fr : shard.en, icon: shard.icon };
  for (const s of Object.values(spells.data)) data.spells[Number(s.key)] = { key: s.id, name: s.name };
  for (const q of queues) {
    if (q.description) data.queues[q.queueId] = q.description.replace(/ games$/, "").replace(/^5v5 /, "");
  }
  return data;
}

function itemDetails(version: string, json: { data: Record<string, DDragonItem> }): ItemDetailsDto {
  const items: ItemDetailsDto["items"] = {};
  for (const [id, item] of Object.entries(json.data)) {
    items[Number(id)] = { name: item.name, description: item.description ?? "", gold: item.gold.total };
  }
  return { version, items };
}

interface Entry {
  data: StaticDataDto | null;
  fetchedAt: number;
  loading: Promise<StaticDataDto | null> | null;
}

/** Champion, item, rune and spell names from Data Dragon, one set per supported locale, cached on disk and refreshed daily. */
export class StaticData {
  private entries = new Map<string, Entry>();
  /** Item descriptions per patch and locale: a few in memory, all on disk (a patch's data never changes). */
  private itemSets = new Map<string, Promise<ItemDetailsDto | null>>();
  /** Champion abilities, per patch, locale and champion, in memory only. */
  private championSets = new Map<string, Promise<ChampionSpellsDto | null>>();
  private dir: string;

  constructor(dataDir: string) {
    this.dir = resolve(dataDir, "ddragon");
    mkdirSync(this.dir, { recursive: true });
  }

  static isSupported(locale: string) {
    return DDRAGON_LOCALES.includes(locale);
  }

  private entry(locale: string): Entry {
    let entry = this.entries.get(locale);
    if (!entry) {
      entry = { data: this.readCache(locale), fetchedAt: 0, loading: null };
      this.entries.set(locale, entry);
    }
    return entry;
  }

  private readCache(locale: string): StaticDataDto | null {
    const files = readdirSync(this.dir)
      .filter((f) => f.endsWith(`-${locale}.json`))
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    if (!files.length) return null;
    return JSON.parse(readFileSync(resolve(this.dir, files[0]), "utf8")) as StaticDataDto;
  }

  get version() {
    return this.entry(DEFAULT_DDRAGON_LOCALE).data?.version ?? null;
  }

  /**
   * Item names, costs and descriptions as they were on a game's patch, so a tooltip describes the item that game had.
   * Falls back to the latest patch when Data Dragon has no data for that one.
   */
  items(patch: string | undefined, locale: string = DEFAULT_DDRAGON_LOCALE): Promise<ItemDetailsDto | null> {
    if (!StaticData.isSupported(locale)) locale = DEFAULT_DDRAGON_LOCALE;
    const version = patch && PATCH_PATTERN.test(patch) ? `${patch}.1` : null;
    const key = `${version ?? "latest"}-${locale}`;
    let set = this.itemSets.get(key);
    if (!set) {
      set = this.loadItems(version, locale).catch((error) => {
        console.warn(`[ddragon] items ${key} failed: ${error.message}`);
        this.itemSets.delete(key);
        return null;
      });
      this.itemSets.set(key, set);
      if (this.itemSets.size > ITEM_CACHE_SIZE) this.itemSets.delete(this.itemSets.keys().next().value!);
    }
    return set;
  }

  private async loadItems(version: string | null, locale: string): Promise<ItemDetailsDto | null> {
    if (version) {
      const file = resolve(this.dir, `items-${version}-${locale}.json`);
      if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8")) as ItemDetailsDto;
      const response = await fetch(`${DATA_DRAGON}/cdn/${version}/data/${locale}/item.json`);
      if (response.ok) {
        const details = itemDetails(version, (await response.json()) as { data: Record<string, DDragonItem> });
        writeFileSync(file, JSON.stringify(details));
        return details;
      }
      if (response.status !== 403 && response.status !== 404) throw new Error(`${response.status} on item.json ${version}`);
    }
    const latest = (await this.get(locale))?.version;
    return latest && latest !== version ? this.items(latest.split(".").slice(0, 2).join("."), locale) : null;
  }

  /** A champion's abilities on the latest patch: their names and icons. */
  async champion(id: number, locale: string = DEFAULT_DDRAGON_LOCALE): Promise<ChampionSpellsDto | null> {
    if (!StaticData.isSupported(locale)) locale = DEFAULT_DDRAGON_LOCALE;
    const data = await this.get(locale);
    const key = data?.champions[id]?.key;
    if (!data || !key) return null;
    const cacheKey = `${data.version}-${locale}-${key}`;
    let set = this.championSets.get(cacheKey);
    if (!set) {
      set = getJson<{ data: Record<string, DDragonChampionSpells> }>(`${DATA_DRAGON}/cdn/${data.version}/data/${locale}/champion/${key}.json`)
        .then((json) => {
          const champion = json.data[key];
          const named = (s: { name: string; image: { full: string } }) => ({ name: s.name, image: s.image.full });
          return { version: data.version, spells: (champion?.spells ?? []).map(named), passive: champion?.passive && named(champion.passive) };
        })
        .catch((error) => {
          console.warn(`[ddragon] champion ${cacheKey} failed: ${error.message}`);
          this.championSets.delete(cacheKey);
          return null;
        });
      this.championSets.set(cacheKey, set);
      if (this.championSets.size > CHAMPION_CACHE_SIZE) this.championSets.delete(this.championSets.keys().next().value!);
    }
    return set;
  }

  async get(locale: string = DEFAULT_DDRAGON_LOCALE): Promise<StaticDataDto | null> {
    if (!StaticData.isSupported(locale)) locale = DEFAULT_DDRAGON_LOCALE;
    const entry = this.entry(locale);
    if (entry.data && Date.now() - entry.fetchedAt < ONE_DAY) return entry.data;
    entry.loading ??= download(locale, entry.data)
      .then((fresh) => {
        // Rewritten each time: a newer server may add fields (item kinds) to the same patch's data.
        writeFileSync(resolve(this.dir, `${fresh.version}-${locale}.json`), JSON.stringify(fresh));
        entry.data = fresh;
        entry.fetchedAt = Date.now();
        return fresh;
      })
      .catch((error) => {
        console.warn(`[ddragon] ${locale} refresh failed, keeping cached data: ${error.message}`);
        entry.fetchedAt = Date.now() - ONE_DAY + 10 * 60 * 1000;
        return entry.data;
      })
      .finally(() => {
        entry.loading = null;
      });
    return entry.loading;
  }
}
