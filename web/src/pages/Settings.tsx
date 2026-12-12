import { MAX_ACCOUNTS, PLATFORMS, type ErrorCode, type Platform } from "@los/shared";
import { AlertTriangle, CheckCircle2, RefreshCw, Trash2, XCircle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ProfileIcon } from "../components/icons.tsx";
import { AccountDot, Badge, Button, Card, CardHeader, PageTitle, Select } from "../components/ui.tsx";
import { LanguageSelect } from "../components/Layout.tsx";
import { useI18n, useT, type Messages } from "../i18n/index.tsx";
import { ApiError, useAccountMutations, useAccounts, useStatus } from "../lib/api.ts";
import { CLOCKS, DATE_FORMATS, int, sampleDate, timeAgo, type Clock, type DateFormat } from "../lib/format.ts";

/** The server's English message, unless it sent a code this language can word. */
function errorText(t: Messages, code: ErrorCode | null | undefined, params: Record<string, string | number> = {}, fallback = "") {
  return code ? t.errors[code](params) : fallback;
}

export function Settings() {
  const t = useT();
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
  const addError = add.error instanceof ApiError ? errorText(t, add.error.code, add.error.params, add.error.message) : add.error?.message;

  return (
    <div className="max-w-4xl space-y-4">
      <PageTitle title={t.settings.title} subtitle={t.settings.subtitle} />

      {s?.demo && (
        <Card className="border-l-4 px-4 py-3 text-sm">
          <div className="font-medium">{t.settings.demoTitle}</div>
          <p className="mt-0.5 text-ink-2">{t.settings.demoBody}</p>
        </Card>
      )}

      {s && !s.demo && (
        <Card>
          <CardHeader title={t.settings.riotApi} subtitle={t.settings.riotApiSubtitle} />
          <div className="grid gap-4 px-4 pb-4 text-sm md:grid-cols-3">
            <div>
              <div className="text-xs text-ink-2">{t.settings.apiKey}</div>
              <div className="mt-1 flex items-center gap-1.5">
                {!s.apiKeyConfigured ? (
                  <>
                    <XCircle size={16} className="text-bad" /> {t.settings.keyNotSet}
                  </>
                ) : s.apiKeyValid === false ? (
                  <>
                    <XCircle size={16} className="text-bad" /> {t.settings.keyRejected}
                  </>
                ) : s.apiKeyValid ? (
                  <>
                    <CheckCircle2 size={16} className="text-good" /> {t.settings.keyWorking}
                  </>
                ) : (
                  <>
                    <AlertTriangle size={16} className="text-ink-2" /> {t.settings.keyUnchecked}
                  </>
                )}
              </div>
              {!s.apiKeyConfigured && <p className="mt-1 text-xs text-ink-2">{t.settings.keyHint}</p>}
            </div>
            <div>
              <div className="text-xs text-ink-2">{t.settings.matchQueue}</div>
              <div className="tnum mt-1">
                {t.settings.queueState(s.queue.pending, s.queue.done)}
                {s.queue.missing ? t.settings.unavailable(s.queue.missing) : ""}
              </div>
              <p className="mt-1 text-xs text-ink-2">{t.settings.pollEvery(Math.round(s.pollIntervalSeconds / 60))}</p>
            </div>
            <div>
              <div className="text-xs text-ink-2">{t.settings.dataDragon}</div>
              <div className="mt-1">{s.ddragonVersion ? t.settings.patchData(s.ddragonVersion) : t.settings.notLoaded}</div>
            </div>
          </div>
          {s.lastError && (
            <div className="mx-4 mb-4 flex items-start gap-2 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad-text">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              {errorText(t, s.lastErrorCode, {}, s.lastError)}
            </div>
          )}
          {!!s.rateLimits.length && (
            <div className="border-t border-line px-4 py-3">
              <div className="mb-2 text-xs text-ink-2">{t.settings.rateLimits}</div>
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
          title={t.settings.accounts(list.length, MAX_ACCOUNTS)}
          subtitle={t.settings.accountsSubtitle}
          actions={
            !s?.demo && (
              <Button variant="ghost" onClick={() => sync.mutate()} disabled={sync.isPending || !list.length}>
                <RefreshCw size={14} className={sync.isPending ? "animate-spin" : ""} /> {t.settings.syncNow}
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
                  <span className="ml-2 text-xs text-ink-3">{t.settings.level(a.summonerLevel)}</span>
                </div>
                <div className="tnum text-xs text-ink-2">
                  {t.settings.stored(a.matchesStored)}
                  {a.matchesPending ? t.settings.toFetch(a.matchesPending) : ""}
                  {a.backfillDone ? t.settings.historyComplete : t.settings.fetchingHistory}
                  {a.lastSyncAt ? t.settings.checked(timeAgo(a.lastSyncAt)) : ""}
                </div>
                {a.lastError && <div className="mt-0.5 text-xs text-bad-text">{a.lastError}</div>}
              </div>
              {!s?.demo && (
                <Button
                  variant="danger"
                  onClick={() => {
                    if (confirm(t.settings.confirmRemove(`${a.gameName}#${a.tagLine}`))) remove.mutate(a.puuid);
                  }}
                >
                  <Trash2 size={14} /> {t.settings.remove}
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
              placeholder={t.settings.riotIdPlaceholder}
              disabled={full}
              className="h-8 min-w-56 flex-1 rounded-lg border border-line bg-surface px-2.5 text-sm outline-none placeholder:text-ink-3 focus-visible:ring-2 focus-visible:ring-accent"
            />
            <Select aria-label={t.settings.server} value={platform} onChange={(e) => setPlatform(e.target.value as Platform | "auto")} disabled={full}>
              <option value="auto">{t.settings.detectServer}</option>
              {Object.entries(PLATFORMS).map(([id, p]) => (
                <option key={id} value={id}>
                  {p.label}
                </option>
              ))}
            </Select>
            <Button variant="primary" type="submit" disabled={full || !riotId.includes("#") || add.isPending}>
              {add.isPending ? t.settings.adding : t.settings.add}
            </Button>
            {full && <span className="text-xs text-ink-2">{t.settings.full}</span>}
            {addError && <span className="w-full text-sm text-bad-text">{addError}</span>}
          </form>
        )}
      </Card>

      <DisplaySettings />
    </div>
  );
}

/** Language, date format and clock: per browser, like the theme. Each choice shows how a date would read. */
function DisplaySettings() {
  const { t, intl, prefs, setPrefs } = useI18n();
  const preview = (dateFormat: DateFormat, clock: Clock) => sampleDate(intl, { dateFormat, clock });
  const field = "h-8 rounded-lg border border-line bg-surface px-2.5 text-sm text-ink outline-none hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent";
  return (
    <Card>
      <CardHeader title={t.display.title} subtitle={t.display.subtitle} />
      <div className="grid gap-4 px-4 pb-4 text-sm sm:grid-cols-3">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-ink-2">{t.language.label}</span>
          <LanguageSelect className={field} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-ink-2">{t.display.dateFormat}</span>
          <Select value={prefs.dateFormat} onChange={(e) => setPrefs({ dateFormat: e.target.value as DateFormat })}>
            {DATE_FORMATS.map((f) => (
              <option key={f} value={f}>
                {t.display.dateFormats[f]} — {preview(f, prefs.clock)}
              </option>
            ))}
          </Select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-ink-2">{t.display.clock}</span>
          <Select value={prefs.clock} onChange={(e) => setPrefs({ clock: e.target.value as Clock })}>
            {CLOCKS.map((c) => (
              <option key={c} value={c}>
                {t.display.clocks[c]} — {preview(prefs.dateFormat, c)}
              </option>
            ))}
          </Select>
        </label>
      </div>
    </Card>
  );
}
