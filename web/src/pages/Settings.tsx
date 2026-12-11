import { MAX_ACCOUNTS, PLATFORMS, type Platform } from "@los/shared";
import { CheckCircle2, AlertTriangle, RefreshCw, Trash2, XCircle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ProfileIcon } from "../components/icons.tsx";
import { AccountDot, Badge, Button, Card, CardHeader, PageTitle, Select } from "../components/ui.tsx";
import { useAccountMutations, useAccounts, useStatus } from "../lib/api.ts";
import { int, timeAgo } from "../lib/format.ts";

export function Settings() {
  const status = useStatus(5_000);
  const accounts = useAccounts();
  const { add, remove, sync } = useAccountMutations();
  const [riotId, setRiotId] = useState("");
  const [platform, setPlatform] = useState<Platform | "auto">("auto");
  const s = status.data;
  const list = accounts.data ?? [];
  const full = list.length >= MAX_ACCOUNTS;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    add.mutate({ riotId, platform }, { onSuccess: () => setRiotId("") });
  };

  return (
    <div className="max-w-4xl space-y-4">
      <PageTitle title="Settings" subtitle="Accounts, Riot API key and sync progress" />

      {s?.demo && (
        <Card className="border-l-4 px-4 py-3 text-sm" >
          <div className="font-medium">Demo mode</div>
          <p className="mt-0.5 text-ink-2">
            You are looking at generated data from <code>data/demo.sqlite</code>. Stop it, put your key in <code>.env</code>, then run <code>bun run dev</code> to track real accounts.
          </p>
        </Card>
      )}

      {!s?.demo && (
      <Card>
        <CardHeader title="Riot API" subtitle="A Personal API Key never expires; a development key lasts 24 hours" />
        <div className="grid gap-4 px-4 pb-4 text-sm md:grid-cols-3">
          <div>
            <div className="text-xs text-ink-2">API key</div>
            <div className="mt-1 flex items-center gap-1.5">
              {!s?.apiKeyConfigured ? (
                <>
                  <XCircle size={16} className="text-bad" /> Not set
                </>
              ) : s.apiKeyValid === false ? (
                <>
                  <XCircle size={16} className="text-bad" /> Rejected by Riot
                </>
              ) : s.apiKeyValid ? (
                <>
                  <CheckCircle2 size={16} className="text-good" /> Working
                </>
              ) : (
                <>
                  <AlertTriangle size={16} className="text-ink-2" /> Not checked yet
                </>
              )}
            </div>
            {!s?.apiKeyConfigured && !s?.demo && <p className="mt-1 text-xs text-ink-2">Set RIOT_API_KEY in .env and restart the server.</p>}
          </div>
          <div>
            <div className="text-xs text-ink-2">Match queue</div>
            <div className="tnum mt-1">
              {int(s?.queue.pending ?? 0)} to fetch · {int(s?.queue.done ?? 0)} fetched
              {s?.queue.missing ? ` · ${int(s.queue.missing)} unavailable` : ""}
            </div>
            <p className="mt-1 text-xs text-ink-2">New games are checked every {Math.round((s?.pollIntervalSeconds ?? 120) / 60)} min.</p>
          </div>
          <div>
            <div className="text-xs text-ink-2">Data Dragon</div>
            <div className="mt-1">{s?.ddragonVersion ? `Patch data ${s.ddragonVersion}` : "Not loaded"}</div>
          </div>
        </div>
        {s?.lastError && (
          <div className="mx-4 mb-4 flex items-start gap-2 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad-text">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            {s.lastError}
          </div>
        )}
        {!!s?.rateLimits.length && (
          <div className="border-t border-line px-4 py-3">
            <div className="mb-2 text-xs text-ink-2">Rate limit use, per routing host</div>
            <div className="grid gap-2 sm:grid-cols-2">
              {s.rateLimits.map((r) => (
                <div key={`${r.host}-${r.windowSeconds}`} className="flex items-center gap-2 text-xs">
                  <span className="w-28 text-ink-2">
                    {r.host} · {r.windowSeconds}s
                  </span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
                    <span className="block h-full rounded-full bg-accent" style={{ width: `${(r.used / r.limit) * 100}%` }} />
                  </span>
                  <span className="tnum w-14 text-right text-ink-2">
                    {r.used}/{r.limit}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>
      )}

      <Card>
        <CardHeader
          title={`Accounts (${list.length}/${MAX_ACCOUNTS})`}
          subtitle="Each account keeps its color everywhere in the app"
          actions={
            !s?.demo && (
              <Button variant="ghost" onClick={() => sync.mutate()} disabled={sync.isPending || !list.length}>
                <RefreshCw size={14} className={sync.isPending ? "animate-spin" : ""} /> Sync now
              </Button>
            )
          }
        />
        <ul className="divide-y divide-line">
          {list.map((a) => (
            <li key={a.puuid} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="relative">
                <ProfileIcon id={a.profileIconId} size={36} />
                <span className="absolute -right-0.5 -bottom-0.5 rounded-full ring-2 ring-surface">
                  <AccountDot slot={a.colorSlot} size={10} />
                </span>
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-medium">
                  {a.gameName}
                  <span className="text-ink-3">#{a.tagLine}</span>
                  <Badge className="ml-2">{PLATFORMS[a.platform]?.label ?? a.platform}</Badge>
                  <span className="ml-2 text-xs text-ink-3">level {a.summonerLevel}</span>
                </div>
                <div className="tnum text-xs text-ink-2">
                  {int(a.matchesStored)} games stored
                  {a.matchesPending ? ` · ${int(a.matchesPending)} to fetch` : ""}
                  {a.backfillDone ? " · history complete" : " · fetching history"}
                  {a.lastSyncAt ? ` · checked ${timeAgo(a.lastSyncAt)}` : ""}
                </div>
                {a.lastError && <div className="mt-0.5 text-xs text-bad-text">{a.lastError}</div>}
              </div>
              {!s?.demo && (
                <Button
                  variant="danger"
                  onClick={() => {
                    if (confirm(`Stop tracking ${a.gameName}#${a.tagLine}? Stored games are kept.`)) remove.mutate(a.puuid);
                  }}
                >
                  <Trash2 size={14} /> Remove
                </Button>
              )}
            </li>
          ))}
        </ul>
        {!s?.demo && (
          <form onSubmit={submit} className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3">
            <input
              value={riotId}
              onChange={(e) => setRiotId(e.target.value)}
              placeholder="Riot ID, e.g. Faker#KR1"
              disabled={full}
              className="h-8 min-w-56 flex-1 rounded-lg border border-line bg-surface px-2.5 text-sm outline-none placeholder:text-ink-3 focus-visible:ring-2 focus-visible:ring-accent"
            />
            <Select aria-label="Server" value={platform} onChange={(e) => setPlatform(e.target.value as Platform | "auto")} disabled={full}>
              <option value="auto">Detect server</option>
              {Object.entries(PLATFORMS).map(([id, p]) => (
                <option key={id} value={id}>
                  {p.label}
                </option>
              ))}
            </Select>
            <Button variant="primary" type="submit" disabled={full || !riotId.includes("#") || add.isPending}>
              {add.isPending ? "Adding…" : "Add account"}
            </Button>
            {full && <span className="text-xs text-ink-2">Remove an account to add another.</span>}
            {add.error && <span className="w-full text-sm text-bad-text">{add.error.message}</span>}
          </form>
        )}
      </Card>
    </div>
  );
}
