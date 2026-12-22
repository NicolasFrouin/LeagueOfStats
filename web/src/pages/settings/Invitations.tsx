import { INVITE_DAYS, RESET_HOURS, type AccountDto, type InviteLinkDto, type UserDto } from "@los/shared";
import clsx from "clsx";
import { Check, Copy, Link2 } from "lucide-react";
import { useState } from "react";
import { AccountDot, Button } from "../../components/ui.tsx";
import { useT } from "../../i18n/index.tsx";
import { linkUrl, useInvites, useUserMutations } from "../../lib/api.ts";
import { errorOf } from "../../lib/errors.ts";
import { timeAgo } from "../../lib/format.ts";

/** Toggle chips, one per tracked account: pressed means shared. */
export function AccountChips({ accounts, selected, onToggle, disabled }: { accounts: AccountDto[]; selected: string[]; onToggle: (puuid: string) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {accounts.map((a) => {
        const on = selected.includes(a.puuid);
        return (
          <button
            key={a.puuid}
            type="button"
            aria-pressed={on}
            disabled={disabled}
            onClick={() => onToggle(a.puuid)}
            className={clsx(
              "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs transition disabled:opacity-50",
              on ? "border-accent bg-accent-soft text-ink" : "border-line text-ink-3 hover:bg-surface-2 hover:text-ink-2",
            )}
          >
            {on ? <AccountDot color={a.color} /> : <span className="size-2 rounded-full border border-ink-3" aria-hidden />}
            {a.gameName}
          </button>
        );
      })}
    </div>
  );
}

export const toggle = (list: string[], puuid: string) => (list.includes(puuid) ? list.filter((p) => p !== puuid) : [...list, puuid]);

/**
 * Making invitation links, and the links not used yet: every one (resets too) for the admin, their own invitations
 * for a member allowed to invite, who shares only accounts they see.
 */
export function Invitations({ me, accounts }: { me: UserDto; accounts: AccountDto[] }) {
  const t = useT();
  const invites = useInvites(true);
  const { invite, revoke } = useUserMutations();
  const [shared, setShared] = useState<string[]>([]);
  const [made, setMade] = useState<InviteLinkDto | null>(null);
  const names = new Map(accounts.map((a) => [a.puuid, a.gameName]));
  const isAdmin = me.role === "admin";

  return (
    <>
      <div className="space-y-3 px-4 pt-1 pb-4">
        <div className="space-y-1.5">
          <div className="text-xs text-ink-2">{t.users.sees}</div>
          {accounts.length ? <AccountChips accounts={accounts} selected={shared} onToggle={(puuid) => setShared(toggle(shared, puuid))} /> : <p className="text-sm text-ink-3">{t.users.noAccounts}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="primary"
            disabled={invite.isPending}
            onClick={() =>
              invite.mutate(shared, {
                onSuccess: (link) => {
                  setMade(link);
                  setShared([]);
                },
              })
            }
          >
            <Link2 size={14} /> {invite.isPending ? t.users.making : t.users.makeLink}
          </Button>
          {invite.error && <span className="text-sm text-bad-text">{errorOf(t, invite.error)}</span>}
        </div>
        {made && <LinkBox link={made} />}
      </div>

      {!!invites.data?.length && (
        <div className="border-t border-line px-4 py-3">
          <div className="mb-1.5 text-xs text-ink-2">{isAdmin ? t.users.pending : t.users.yourLinks}</div>
          <ul className="space-y-1">
            {invites.data.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span className="text-ink">{i.kind === "invite" ? t.users.pendingInvite : t.users.pendingReset(i.username ?? "?")}</span>
                {i.kind === "invite" && (
                  <span className="text-xs text-ink-2">
                    {t.users.sees} {i.puuids.length ? i.puuids.map((p) => names.get(p) ?? "?").join(", ") : t.users.nothing}
                  </span>
                )}
                {i.invitedBy && i.invitedBy !== me.username && <span className="text-xs text-ink-2">{t.users.invitedBy(i.invitedBy)}</span>}
                <span className="text-xs text-ink-3">{t.users.expires(timeAgo(i.expiresAt))}</span>
                <Button variant="ghost" className="ml-auto" onClick={() => revoke.mutate(i.id, { onSuccess: () => setMade((m) => (m?.invite.id === i.id ? null : m)) })}>
                  {t.users.revoke}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

/** A freshly made link, with a copy button: only its hash is kept, so it cannot be shown again later. */
export function LinkBox({ link }: { link: InviteLinkDto }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const url = linkUrl(link.token);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Without clipboard access (plain http), the link stays selectable in the field.
    }
  };
  return (
    <div className="space-y-1.5 rounded-lg bg-surface-2 px-3 py-2.5">
      <div className="text-xs text-ink-2">{t.users.linkReady}</div>
      <div className="flex gap-2">
        <input readOnly value={url} onFocus={(e) => e.target.select()} className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent" />
        <Button onClick={copy}>
          {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? t.users.copied : t.users.copy}
        </Button>
      </div>
      <div className="text-xs text-ink-3">{link.invite.kind === "invite" ? t.users.inviteValid(INVITE_DAYS) : t.users.resetValid(RESET_HOURS)}</div>
    </div>
  );
}
