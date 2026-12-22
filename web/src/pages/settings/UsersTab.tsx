import type { AccountDto, InviteLinkDto, ManagedUserDto, UserDto } from "@los/shared";
import { KeyRound, Trash2 } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, CardHeader } from "../../components/ui.tsx";
import { useT } from "../../i18n/index.tsx";
import { useUserMutations, useUsers } from "../../lib/api.ts";
import { errorOf } from "../../lib/errors.ts";
import { timeAgo } from "../../lib/format.ts";
import { AccountChips, LinkBox, toggle } from "./Invitations.tsx";

/** The admin's list of people: who sees which account, reset links, deletion, invitations and the links not used yet. */
export function UsersSettings({ me, accounts }: { me: UserDto; accounts: AccountDto[] }) {
  const t = useT();
  const users = useUsers(true);
  const { update, remove } = useUserMutations();

  return (
    <Card>
      <CardHeader title={t.users.title} subtitle={t.users.subtitle} />
      <ul className="divide-y divide-line border-t border-line">
        {(users.data ?? []).map((u) => (
          <UserRow key={u.id} user={u} me={me} accounts={accounts} onShare={(puuids) => update.mutate({ id: u.id, puuids })} onRemove={() => remove.mutate(u.id)} />
        ))}
      </ul>
      {(update.error || remove.error) && <p className="px-4 pb-2 text-sm text-bad-text">{errorOf(t, update.error ?? remove.error)}</p>}
    </Card>
  );
}

function UserRow({ user, me, accounts, onShare, onRemove }: { user: ManagedUserDto; me: UserDto; accounts: AccountDto[]; onShare: (puuids: string[]) => void; onRemove: () => void }) {
  const t = useT();
  const { resetLink } = useUserMutations();
  const [made, setMade] = useState<InviteLinkDto | null>(null);
  const self = user.id === me.id;

  return (
    <li className="space-y-2 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium text-ink">{user.username}</span>
        <Badge>{t.auth.roles[user.role]}</Badge>
        {self && <span className="text-xs text-ink-3">({t.users.you})</span>}
        <span className="text-xs text-ink-3">{user.lastSeenAt ? t.users.lastSeen(timeAgo(user.lastSeenAt)) : t.users.neverSeen}</span>
        {!self && (
          <span className="ml-auto flex gap-1">
            <Button variant="ghost" disabled={resetLink.isPending} onClick={() => resetLink.mutate(user.id, { onSuccess: setMade })}>
              <KeyRound size={14} /> {t.users.resetLink}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (confirm(t.users.confirmRemove(user.username))) onRemove();
              }}
            >
              <Trash2 size={14} /> {t.users.remove}
            </Button>
          </span>
        )}
      </div>
      {user.role === "admin" ? (
        <p className="text-sm text-ink-2">{t.users.seesAll}</p>
      ) : accounts.length ? (
        <AccountChips accounts={accounts} selected={user.puuids} onToggle={(puuid) => onShare(toggle(user.puuids, puuid))} />
      ) : (
        <p className="text-sm text-ink-3">{t.users.noAccounts}</p>
      )}
      {resetLink.error && <p className="text-sm text-bad-text">{errorOf(t, resetLink.error)}</p>}
      {made && <LinkBox link={made} />}
    </li>
  );
}
