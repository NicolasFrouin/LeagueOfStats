import type { StatusDto } from "@los/shared";
import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import { Card, CardHeader } from "../../components/ui.tsx";
import { useT } from "../../i18n/index.tsx";
import { errorText } from "../../lib/errors.ts";

/** The Riot API key, the match queue, the static data and the rate limits: the admin's view of the server. */
export function ServerStatus({ status: s }: { status: StatusDto }) {
  const t = useT();
  return (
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
  );
}
