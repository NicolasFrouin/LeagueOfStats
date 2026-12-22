import { PLATFORMS, type AccountDto, type Platform } from "@los/shared";
import { Lock, RefreshCw, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { AccountNote, ColorPicker, LockToggle, NoteButton } from "../../components/AccountControls.tsx";
import { ProfileIcon } from "../../components/icons.tsx";
import { AccountDot, Badge, Button, Card, CardHeader } from "../../components/ui.tsx";
import { useT } from "../../i18n/index.tsx";
import { useAccountMutations, useAccounts, useCan } from "../../lib/api.ts";
import { errorOf } from "../../lib/errors.ts";
import { timeAgo } from "../../lib/format.ts";
import { ServerSelect } from "./ServerSelect.tsx";

/** The tracked accounts: colors, the admin's lock and notes, removal, and adding one for whoever may. */
export function AccountsTab({ isAdmin, writable }: { isAdmin: boolean; writable: boolean }) {
  const t = useT();
  const accounts = useAccounts();
  const { add, sync } = useAccountMutations();
  const can = useCan();
  const [riotId, setRiotId] = useState("");
  const [platform, setPlatform] = useState<Platform | "auto">("auto");
  const list = accounts.data ?? [];
  const canAdd = writable && can("addAccounts");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    add.mutate({ riotId, platform }, { onSuccess: () => setRiotId("") });
  };
  const addError = errorOf(t, add.error);

  return (
    <Card>
      <CardHeader
        title={isAdmin ? t.settings.accounts(list.length) : t.nav.accounts}
        subtitle={isAdmin ? t.settings.accountsSubtitle : t.settings.sharedSubtitle}
        actions={
          writable &&
          can("sync") && (
            <Button variant="ghost" onClick={() => sync.mutate()} disabled={sync.isPending || !list.length}>
              <RefreshCw size={14} className={sync.isPending ? "animate-spin" : ""} /> {t.settings.syncNow}
            </Button>
          )
        }
      />
      {!isAdmin && accounts.isSuccess && !list.length && <p className="px-4 pb-4 text-sm text-ink-2">{t.settings.noneShared}</p>}
      <ul className="divide-y divide-line">
        {list.map((a) => (
          <AccountRow key={a.puuid} account={a} isAdmin={isAdmin} writable={writable} canColor={writable && can("changeColor")} />
        ))}
      </ul>
      {canAdd && (
        <form onSubmit={submit} className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3">
          <input
            value={riotId}
            onChange={(e) => setRiotId(e.target.value)}
            placeholder={t.settings.riotIdPlaceholder}
            aria-label={t.settings.riotIdPlaceholder}
            className="h-8 min-w-56 flex-1 rounded-lg border border-line bg-surface px-2.5 text-sm outline-none placeholder:text-ink-3 focus-visible:ring-2 focus-visible:ring-accent"
          />
          <ServerSelect value={platform} onChange={setPlatform} />
          <Button variant="primary" type="submit" disabled={!riotId.includes("#") || add.isPending}>
            {add.isPending ? t.settings.adding : t.settings.add}
          </Button>
          {!isAdmin && <span className="w-full text-xs text-ink-2">{t.settings.addShared}</span>}
          {addError && <span className="w-full text-sm text-bad-text">{addError}</span>}
        </form>
      )}
    </Card>
  );
}

/**
 * A tracked account: its color (anyone it is shared with may change it, unless the admin locked it), and for the
 * admin the lock, a private note and removal.
 */
function AccountRow({ account: a, isAdmin, writable, canColor }: { account: AccountDto; isAdmin: boolean; writable: boolean; canColor: boolean }) {
  const t = useT();
  const { remove } = useAccountMutations();
  const [editingNote, setEditingNote] = useState(false);
  const canEdit = isAdmin && writable;
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="relative">
          <ProfileIcon id={a.profileIconId} size={36} />
          <span className="absolute -right-0.5 -bottom-0.5 rounded-full ring-2 ring-surface">
            <AccountDot color={a.color} size={10} />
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
        <div className="flex items-center gap-0.5">
          {canColor && (isAdmin || !a.colorLocked) && <ColorPicker account={a} />}
          {canColor && !isAdmin && a.colorLocked && (
            <span className="flex size-8 items-center justify-center text-ink-3" title={t.settings.colorLockedForYou}>
              <Lock size={15} aria-hidden />
              <span className="sr-only">{t.settings.colorLockedForYou}</span>
            </span>
          )}
          {canEdit && <LockToggle account={a} />}
          {canEdit && <NoteButton account={a} onClick={() => setEditingNote((v) => !v)} />}
          {canEdit && (
            <Button
              variant="danger"
              className="ml-1"
              onClick={() => {
                if (confirm(t.settings.confirmRemove(`${a.gameName}#${a.tagLine}`))) remove.mutate(a.puuid);
              }}
            >
              <Trash2 size={14} /> {t.settings.remove}
            </Button>
          )}
        </div>
      </div>
      {isAdmin && (
        <div className="pl-12">
          <AccountNote account={a} editing={editingNote} onDone={() => setEditingNote(false)} />
        </div>
      )}
    </li>
  );
}
