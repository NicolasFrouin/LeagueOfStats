import { useIsFetching, useQueryClient, type Query } from "@tanstack/react-query";
import clsx from "clsx";
import { useSyncExternalStore, type ReactNode } from "react";
import { useT } from "../i18n/index.tsx";
import { Card, PageTitle } from "./ui.tsx";

/** A gray shape where something will be. */
export function Bone({ className }: { className?: string }) {
  return <span className={clsx("skeleton block rounded", className)} />;
}

/** A line of small text still to come, as tall as the text. */
export function LineSkeleton() {
  if (useFailed()) return null;
  return (
    <span className="loading flex h-5 items-center">
      <Bone className="h-3 w-44 max-w-full" />
    </span>
  );
}

/** Asked for the first time: there is nothing to show for it yet. */
const isNew = (query: Query) => query.state.data === undefined;
const hasFailed = (query: Query) => query.state.status === "error" && query.state.fetchStatus !== "fetching" && isNew(query) && query.isActive();

/** Something on the page could not be fetched, after the usual retries, and nothing is on its way any more. */
function useFailed() {
  const cache = useQueryClient().getQueryCache();
  const failed = useSyncExternalStore(
    (onChange) => cache.subscribe(onChange),
    () => cache.getAll().some(hasFailed),
  );
  return useIsFetching({ predicate: isNew }) === 0 && failed;
}

/**
 * Stands for what is being fetched: the shapes inside are for the eyes, screen readers hear "Loading…". It only shows
 * after a moment (see .loading), so a quick answer does not flash. When the fetch fails, it says so instead of pulsing
 * for ever.
 */
export function Loading({ className = "space-y-4", children }: { className?: string; children: ReactNode }) {
  const t = useT();
  const client = useQueryClient();
  if (useFailed()) {
    return (
      <p role="alert" className="px-4 py-3 text-sm text-ink-2">
        {t.common.loadFailed}{" "}
        <button type="button" onClick={() => client.refetchQueries({ predicate: hasFailed })} className="text-accent underline">
          {t.common.retry}
        </button>
      </p>
    );
  }
  return (
    <div role="status" className="loading">
      <span className="sr-only">{t.common.loading}</span>
      <div aria-hidden className={className}>
        {children}
      </div>
    </div>
  );
}

/** A page being fetched: its title is already there. Without a subtitle, its place is kept for the one the data gives. */
export function PageLoading({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-4">
      <PageTitle title={title} subtitle={subtitle ?? <LineSkeleton />} />
      <Loading>{children}</Loading>
    </div>
  );
}

/** Stat tiles, in the grid they will be in. */
export function TilesSkeleton({ count, className }: { count: number; className: string }) {
  return (
    <div className={clsx("grid gap-3", className)}>
      {Array.from({ length: count }, (_, i) => (
        <Card key={i} className="h-24 px-4 py-3">
          <Bone className="mt-0.5 h-3 w-3/5" />
          <Bone className="mt-3 h-6 w-2/5" />
          <Bone className="mt-3 h-3 w-4/5" />
        </Card>
      ))}
    </div>
  );
}

function HeaderBones() {
  return (
    <div className="px-4 pt-4 pb-2">
      <Bone className="my-0.5 h-3.5 w-36" />
      <Bone className="mt-1.5 h-3 w-1/2" />
    </div>
  );
}

const BARS = [35, 55, 45, 70, 60, 85, 50, 65, 90, 75, 55, 80, 40, 60];

/** A chart's card, as tall as the chart will be. */
export function ChartSkeleton({ height, className }: { height: number; className?: string }) {
  return (
    <Card className={clsx("flex flex-col", className)}>
      <div className="flex flex-col" style={{ height }}>
        <HeaderBones />
        <div className="flex min-h-0 flex-1 items-end gap-2 px-4 pt-3 pb-5">
          {BARS.map((h, i) => (
            <span key={i} className="flex-1" style={{ height: `${h}%` }}>
              <Bone className="h-full rounded-b-none" />
            </span>
          ))}
        </div>
      </div>
    </Card>
  );
}

/** Rows of an icon, a name and numbers: a table or a list. */
export function RowsSkeleton({ rows }: { rows: number }) {
  return Array.from({ length: rows }, (_, i) => (
    <div key={i} className="flex h-9 items-center gap-3 border-t border-line px-4">
      <Bone className="size-5 shrink-0" />
      <Bone className={clsx("h-3", ["w-2/5", "w-1/3", "w-1/2"][i % 3])} />
      <Bone className="ml-auto h-3 w-8" />
      <Bone className="h-3 w-14" />
    </div>
  ));
}

export function ListSkeleton({ rows, className }: { rows: number; className?: string }) {
  return (
    <Card className={clsx("pb-2", className)}>
      <HeaderBones />
      <RowsSkeleton rows={rows} />
    </Card>
  );
}

/** The map's card: a header, then the square. */
export function MapSkeleton() {
  return (
    <Card className="pb-3">
      <HeaderBones />
      <div className="px-4 pt-7">
        <Bone className="mx-auto aspect-square w-full max-w-[504px] rounded-lg" />
      </div>
    </Card>
  );
}

/** Games of the match list. */
export function MatchRowsSkeleton({ count }: { count: number }) {
  return Array.from({ length: count }, (_, i) => (
    <Card key={i} className="flex h-20 items-center gap-4 px-4 md:h-28">
      <Bone className="size-12 shrink-0 rounded-lg" />
      <span className="w-28 space-y-2">
        <Bone className="h-3.5 w-full" />
        <Bone className="h-3 w-2/3" />
      </span>
      <Bone className="ml-auto h-4 w-20" />
      <Bone className="h-7 w-52 max-md:hidden" />
    </Card>
  ));
}

/**
 * A thin bar at the top of the page while something new is on its way, such as another period or account: the page keeps
 * the last answer meanwhile. The quiet refreshes of what is already shown do not count.
 */
export function LoadingBar() {
  const fetching = useIsFetching({ predicate: isNew });
  return fetching > 0 ? <div aria-hidden className="loading loading-bar" /> : null;
}
