import { PLATFORMS, type FollowRequestDto, type Platform } from "@los/shared";
import clsx from "clsx";
import { Check, CheckCircle2, Clock as ClockIcon, Send, Trash2, X, XCircle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Badge, Button, Card, CardHeader } from "../../components/ui.tsx";
import { useT } from "../../i18n/index.tsx";
import { useFollowRequestMutations, useFollowRequests } from "../../lib/api.ts";
import { errorOf } from "../../lib/errors.ts";
import { timeAgo } from "../../lib/format.ts";
import { ServerSelect } from "./ServerSelect.tsx";

const inputClass = "h-8 rounded-lg border border-line bg-surface px-2.5 text-sm outline-none placeholder:text-ink-3 focus-visible:ring-2 focus-visible:ring-accent";

/** A request's state, in words and an icon, never color alone. */
function RequestStatus({ request }: { request: FollowRequestDto }) {
  const t = useT();
  const Icon = request.status === "pending" ? ClockIcon : request.status === "approved" ? CheckCircle2 : XCircle;
  return (
    <Badge className={clsx(request.status === "approved" && "text-good-text", request.status === "declined" && "text-bad-text")}>
      <Icon size={12} aria-hidden /> {t.requests.status[request.status]}
    </Badge>
  );
}

function RequestTitle({ request }: { request: FollowRequestDto }) {
  const [name, tag] = request.riotId.split("#");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="font-medium text-ink">
        {name}
        <span className="text-ink-3">#{tag}</span>
      </span>
      {request.platform !== "auto" && <Badge>{PLATFORMS[request.platform]?.label ?? request.platform}</Badge>}
      <RequestStatus request={request} />
    </div>
  );
}

/** The admin's inbox: approving adds the account (or reuses it if already tracked) and shares it with whoever asked. */
export function FollowRequestsAdmin() {
  const t = useT();
  const requests = useFollowRequests(true);
  const { approve, decline, remove } = useFollowRequestMutations();
  const list = requests.data ?? [];
  const waiting = list.filter((r) => r.status === "pending").length;
  const error = approve.error ?? decline.error ?? remove.error;
  return (
    <Card>
      <CardHeader title={t.requests.title} subtitle={t.requests.adminSubtitle} actions={waiting ? <Badge className="bg-accent-soft text-ink">{t.requests.waiting(waiting)}</Badge> : null} />
      {requests.isSuccess && !list.length && <p className="px-4 pb-4 text-sm text-ink-2">{t.requests.none}</p>}
      {!!list.length && (
        <ul className="divide-y divide-line border-t border-line">
          {list.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
              <div className="min-w-0 flex-1">
                <RequestTitle request={r} />
                <div className="text-xs text-ink-2">{t.requests.from(r.username, timeAgo(r.createdAt))}</div>
                {r.message && <p className="mt-1 text-sm whitespace-pre-wrap text-ink-2">{r.message}</p>}
              </div>
              {r.status === "pending" ? (
                <span className="flex gap-1">
                  <Button variant="primary" disabled={approve.isPending} onClick={() => approve.mutate(r.id)}>
                    <Check size={14} /> {approve.isPending && approve.variables === r.id ? t.requests.approving : t.requests.approve}
                  </Button>
                  <Button variant="ghost" disabled={decline.isPending} onClick={() => decline.mutate(r.id)}>
                    <X size={14} /> {t.requests.decline}
                  </Button>
                </span>
              ) : (
                <Button variant="ghost" onClick={() => remove.mutate(r.id)}>
                  <Trash2 size={14} /> {t.requests.remove}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && <p className="border-t border-line px-4 py-2 text-sm text-bad-text">{errorOf(t, error)}</p>}
    </Card>
  );
}

/** A member asks the admin to follow a player, and sees what became of their requests (even once no longer allowed to ask). */
export function AskToFollow({ allowed }: { allowed: boolean }) {
  const t = useT();
  const requests = useFollowRequests(true);
  const { create, remove } = useFollowRequestMutations();
  const [riotId, setRiotId] = useState("");
  const [platform, setPlatform] = useState<Platform | "auto">("auto");
  const [message, setMessage] = useState("");
  const list = requests.data ?? [];

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!allowed) return;
    create.mutate(
      { riotId, platform, message },
      {
        onSuccess: () => {
          setRiotId("");
          setMessage("");
        },
      },
    );
  };

  if (!allowed && !list.length) return null;
  return (
    <Card>
      <CardHeader title={allowed ? t.requests.askTitle : t.requests.mine} subtitle={allowed ? t.requests.askSubtitle : undefined} />
      {allowed && (
      <form onSubmit={submit} className="space-y-2 px-4 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <input value={riotId} onChange={(e) => setRiotId(e.target.value)} placeholder={t.settings.riotIdPlaceholder} aria-label={t.settings.riotIdPlaceholder} className={clsx(inputClass, "min-w-56 flex-1")} />
          <ServerSelect value={platform} onChange={setPlatform} />
        </div>
        <input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={300} placeholder={t.requests.messagePlaceholder} aria-label={t.requests.message} className={clsx(inputClass, "w-full")} />
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" type="submit" disabled={!riotId.includes("#") || create.isPending}>
            <Send size={14} /> {create.isPending ? t.requests.sending : t.requests.send}
          </Button>
          {create.error && <span className="text-sm text-bad-text">{errorOf(t, create.error)}</span>}
        </div>
      </form>
      )}
      {!!list.length && (
        <div className={clsx("px-4 py-3", allowed && "border-t border-line")}>
          {allowed && <div className="mb-1.5 text-xs text-ink-2">{t.requests.mine}</div>}
          <ul className="space-y-2">
            {list.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <div className="min-w-0 flex-1">
                  <RequestTitle request={r} />
                  <div className="text-xs text-ink-3">{t.requests.sent(timeAgo(r.createdAt))}</div>
                </div>
                <Button variant="ghost" onClick={() => remove.mutate(r.id)}>
                  {r.status === "pending" ? t.requests.withdraw : t.requests.remove}
                </Button>
              </li>
            ))}
          </ul>
          {remove.error && <p className="mt-1 text-sm text-bad-text">{errorOf(t, remove.error)}</p>}
        </div>
      )}
    </Card>
  );
}
