import { ITEM_ACTIVES, type ItemDamage, type ItemDamageDto } from "@los/shared";
import { FlaskConical } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { BarList } from "../charts/BarList.tsx";
import { useT } from "../i18n/index.tsx";
import { useGames, useItemDamage, useItemGames, useStatic } from "../lib/api.ts";
import { int, one, pct, signed } from "../lib/format.ts";
import { itemImpact, type ItemImpact as Impact } from "../lib/itemImpact.ts";
import { ItemIcon } from "./icons.tsx";
import { ListSkeleton, Loading } from "./Skeleton.tsx";
import { Button, Card, CardHeader, Delta, EmptyState, Segmented } from "./ui.tsx";

const ROWS = 12;
/** An average over fewer kills moves too much. */
const MIN_TOLD = 10;
/** Items held in this many kills without an estimate are named, so nobody looks for them. */
const MIN_HELD = 30;

/**
 * What the finished items seem to change: the games with each next to similar ones without it, and the damage each deals
 * in kills. Neither comes from Riot, and the page says so first.
 */
export function ItemImpact({ query }: { query: string }) {
  const t = useT();
  const items = useItemGames(query);
  const games = useGames(query);
  const damage = useItemDamage(query);
  const { data: statics } = useStatic();
  const kindOf = (id: number) => statics?.items[id]?.kind;
  // Both lists change together: comparing one filter's games with another's would leave most of them out for a moment.
  const rows = useMemo(() => (items.data && games.data && statics ? itemImpact(items.data, games.data, kindOf) : null), [items.data, games.data, statics]);

  return (
    <>
      <Card className="flex items-start gap-3 px-4 py-3">
        <FlaskConical size={18} aria-hidden className="mt-0.5 shrink-0 text-accent" />
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-ink">{t.impact.noteTitle}</h2>
          <p className="mt-0.5 max-w-3xl text-sm text-ink-2">{t.impact.note}</p>
        </div>
      </Card>
      {!rows || !damage.data ? (
        <Loading className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
          <ListSkeleton rows={12} />
          <ListSkeleton rows={8} />
        </Loading>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
          <WithAndWithout rows={rows} />
          <KillItems items={damage.data.filter((i) => kindOf(i.itemId) === "legendary")} />
        </div>
      )}
    </>
  );
}

function ItemName({ id, sub }: { id: number; sub?: ReactNode }) {
  const t = useT();
  const { data } = useStatic();
  const name = data?.items[id]?.name ?? t.icons.item(id);
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <ItemIcon id={id} size={28} />
      <span className="min-w-0">
        <span className="line-clamp-2 leading-5 text-ink" title={name}>
          {name}
        </span>
        {sub && <span className="block text-xs text-ink-3">{sub}</span>}
      </span>
    </span>
  );
}

type Sort = "most" | "winRate" | "damage";

const gapOf = {
  winRate: (i: Impact) => i.with.winRate - i.without.winRate,
  damage: (i: Impact) => i.with.damagePerMin - i.without.damagePerMin,
};
/** Between the numbers on screen: "56% vs 55%" is not "±0". */
const shownGap = (a: number, b: number) => Math.round(a) - Math.round(b);
const clearOf = { winRate: (i: Impact) => i.clear.winRate, damage: (i: Impact) => i.clear.damagePerMin };
/** 1 or -1 when the gap is clear, 0 when it may be luck. */
const sureGain = (i: Impact, by: "winRate" | "damage") => (clearOf[by](i) ? Math.sign(gapOf[by](i)) : 0);

function WithAndWithout({ rows }: { rows: Impact[] }) {
  const t = useT();
  const [sort, setSort] = useState<Sort>("most");
  const [all, setAll] = useState(false);
  // The biggest gaps are mostly the smallest samples: the clear gains come first, the clear losses last.
  const sorted = sort === "most" ? rows : [...rows].sort((a, b) => sureGain(b, sort) - sureGain(a, sort) || gapOf[sort](b) - gapOf[sort](a));
  return (
    <Card>
      <CardHeader title={t.impact.compareTitle} subtitle={t.impact.compareSubtitle} />
      {rows.length ? (
        <>
          <div className="px-4 pb-2">
            <Segmented
              label={t.impact.sort}
              value={sort}
              onChange={setSort}
              options={[
                { value: "most", label: t.items.sortMost },
                { value: "winRate", label: t.items.columns.winRate },
                { value: "damage", label: t.impact.damagePerMin },
              ]}
            />
          </div>
          <div className="overflow-x-auto">
            <table className="tnum w-full min-w-[440px] table-fixed text-sm">
              <thead className="text-xs text-ink-2">
                <tr className="border-b border-line">
                  <th className="py-2 pl-4 text-left font-medium">{t.items.columns.item}</th>
                  <th className="w-23 px-2 text-right font-medium">{t.items.columns.winRate}</th>
                  <th className="w-26 px-2 text-right font-medium">{t.impact.damagePerMin}</th>
                  <th className="w-20 pr-4 text-right font-medium">{t.common.kda}</th>
                </tr>
              </thead>
              <tbody>
                {(all ? sorted : sorted.slice(0, ROWS)).map((i) => (
                  <tr key={i.itemId} className="border-b border-line last:border-0">
                    <td className="py-1.5 pl-4">
                      <ItemName id={i.itemId} sub={t.impact.compared(int(i.compared), int(i.others))} />
                    </td>
                    <Versus with={pct(i.with.winRate)} without={pct(i.without.winRate)} gap={shownGap(i.with.winRate * 100, i.without.winRate * 100)} clear={i.clear.winRate} />
                    <Versus with={int(i.with.damagePerMin)} without={int(i.without.damagePerMin)} gap={shownGap(i.with.damagePerMin, i.without.damagePerMin)} clear={i.clear.damagePerMin} />
                    <Versus last with={one(i.with.kda)} without={one(i.without.kda)} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length > ROWS && (
            <div className="border-t border-line px-2 py-1.5">
              <Button variant="ghost" onClick={() => setAll(!all)}>
                {all ? t.items.showLess : t.items.showAll(rows.length)}
              </Button>
            </div>
          )}
          <p className="border-t border-line px-4 py-3 text-xs text-ink-2">{t.impact.luck}</p>
        </>
      ) : (
        <EmptyState title={t.impact.noComparison}>{t.impact.noComparisonBody}</EmptyState>
      )}
    </Card>
  );
}

/** A number with the item over the same without it, and the gap: "≈" when luck alone could make it. */
function Versus({ with: value, without, gap, clear, last }: { with: string; without: string; gap?: number; clear?: boolean; last?: boolean }) {
  const t = useT();
  return (
    <td className={last ? "pr-4 text-right" : "px-2 text-right"}>
      <span className="block whitespace-nowrap">
        {gap !== undefined && (
          <span className="mr-1.5 text-xs">
            {clear ? (
              <b className="font-semibold">
                <Delta value={gap} />
              </b>
            ) : (
              <span className="text-ink-3">≈ {signed(gap)}</span>
            )}
          </span>
        )}
        <span className="font-medium text-ink">{value}</span>
      </span>
      <span className="block text-xs whitespace-nowrap text-ink-3">{t.impact.versus(without)}</span>
    </td>
  );
}

function KillItems({ items }: { items: ItemDamageDto[] }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const told = items.filter((i) => i.told >= MIN_TOLD && i.damage > 0).sort((a, b) => b.damage / b.told - a.damage / a.told);
  const untold = items.filter((i) => i.told < MIN_TOLD && i.held >= MIN_HELD);
  const max = Math.max(1, ...told.map((i) => i.damage / i.told));
  return (
    <Card>
      <CardHeader title={t.impact.killsTitle} subtitle={t.impact.killsSubtitle} />
      {told.length ? (
        <>
          <div className="overflow-x-auto">
            <table className="tnum w-full table-fixed text-sm">
              <thead className="text-xs text-ink-2">
                <tr className="border-b border-line">
                  <th className="py-2 pl-4 text-left font-medium">{t.items.columns.item}</th>
                  <th className="w-[36%] px-2 text-left font-medium">{t.impact.perKill}</th>
                  <th className="w-17 pr-4 text-right font-medium">{t.items.columns.share}</th>
                </tr>
              </thead>
              <tbody>
                {(all ? told : told.slice(0, ROWS)).map((i) => (
                  <tr key={i.itemId} className="border-b border-line last:border-0">
                    <td className="py-1.5 pl-4">
                      <ItemName id={i.itemId} sub={i.itemId in ITEM_ACTIVES ? t.impact.activeOnly : t.impact.toldOf(int(i.told), int(i.held))} />
                    </td>
                    <td className="px-2">
                      <span className="flex items-center gap-2">
                        <span aria-hidden className="h-2 min-w-0.5 shrink-0 rounded-r-[4px] bg-[var(--s1)]" style={{ width: `calc((100% - 2.5rem) * ${i.damage / i.told / max})` }} />
                        <span className="font-medium text-ink">{int(i.damage / i.told)}</span>
                      </span>
                    </td>
                    <td className="pr-4 text-right text-ink-2">{pct(i.damage / i.of)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {told.length > ROWS && (
            <div className="border-t border-line px-2 py-1.5">
              <Button variant="ghost" onClick={() => setAll(!all)}>
                {all ? t.items.showLess : t.items.showAll(told.length)}
              </Button>
            </div>
          )}
        </>
      ) : (
        <EmptyState title={t.impact.noKills}>{t.impact.noKillsBody}</EmptyState>
      )}
      <Untold ids={untold.map((i) => i.itemId)} />
      <p className="border-t border-line px-4 py-3 text-xs text-ink-2">{t.impact.how}</p>
    </Card>
  );
}

/** The items whose damage is always mixed with another's. */
function Untold({ ids }: { ids: number[] }) {
  const t = useT();
  if (!ids.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-line px-4 py-3 text-xs text-ink-2">
      <span>{t.impact.untold}</span>
      {ids.map((id) => (
        <ItemIcon key={id} id={id} size={22} />
      ))}
    </div>
  );
}

/** One player's items in one game: the damage each dealt over their kills and assists, as far as it can be told. */
export function GameItemDamage({ name, items }: { name: string; items: ItemDamage[] }) {
  const t = useT();
  const { data: statics } = useStatic();
  const told = items.filter(([, , told, damage]) => told > 0 && damage > 0).sort((a, b) => b[3] - a[3]);
  const untold = items.filter(([, , told]) => !told);
  if (!told.length && !untold.length) return null;
  return (
    <Card>
      <CardHeader title={t.impact.gameTitle(name)} subtitle={t.impact.gameSubtitle} />
      {told.length > 0 && (
        <div className="pb-3">
          <BarList
            labels="long"
            rows={told.map(([id, held, told, damage]) => ({
              key: id,
              label: (
                <span className="flex items-center gap-2">
                  <ItemIcon id={id} />
                  <span className="truncate" title={statics?.items[id]?.name}>
                    {statics?.items[id]?.name ?? t.icons.item(id)}
                  </span>
                </span>
              ),
              value: damage,
              display: int(damage),
              detail: t.impact.gameToldOf(int(told), int(held)),
            }))}
          />
        </div>
      )}
      <Untold ids={untold.map(([id]) => id)} />
    </Card>
  );
}
