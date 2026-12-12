import { INVITE_DAYS, MAX_ACCOUNTS, PLATFORMS, RESET_HOURS, type AccountDto, type ErrorCode, type InviteLinkDto, type ManagedUserDto, type Platform, type UserDto } from "@los/shared";
import clsx from "clsx";
import { AlertTriangle, Check, CheckCircle2, Copy, KeyRound, Link2, LogOut, RefreshCw, Trash2, XCircle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ProfileIcon } from "../components/icons.tsx";
import { AccountDot, Badge, Button, Card, CardHeader, Field, PageTitle, Select } from "../components/ui.tsx";
import { LanguageSelect } from "../components/Layout.tsx";
import { useI18n, useT, type Messages } from "../i18n/index.tsx";
import { ApiError, linkUrl, useAccountMutations, useAccounts, useAuth, useInvites, useMe, useStatus, useUserMutations, useUsers } from "../lib/api.ts";
import { CLOCKS, DATE_FORMATS, int, sampleDate, timeAgo, type Clock, type DateFormat } from "../lib/format.ts";

/** The server's English message, unless it sent a code this language can word. */
function errorText(t: Messages, code: ErrorCode | null | undefined, params: Record<string, string | number> = {}, fallback = "") {
  return code ? t.errors[code](params) : fallback;
}

const errorOf = (t: Messages, error: Error | null) =>
  error instanceof ApiError ? errorText(t, error.code, error.params, error.message) : error?.message;

export function Settings() {
  const t = useT();
  const status = useStatus(5_000);
  const accounts = useAccounts();
  const { add, remove, sync } = useAccountMutations();
  const [riotId, setRiotId] = useState("");
  const [platform, setPlatform] = useState<Platform | "auto">("auto");
  const me = useMe().data?.user ?? null;
  const isAdmin = me?.role === "admin";
  const s = status.data;
  const list = accounts.data ?? [];
  const full = list.length >= MAX_ACCOUNTS;
  const canEdit = isAdmin && !s?.demo;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    add.mutate({ riotId, platform }, { onSuccess: () => setRiotId("") });
  };
  const addError = errorOf(t, add.error);

  return (
    <div className="max-w-4xl space-y-4">
      <PageTitle title={t.settings.title} subtitle={t.settings.subtitle} />

      {s?.demo && (
        <Card className="border-l-4 px-4 py-3 text-sm">
          <div className="font-medium">{t.settings.demoTitle}</div>
          <p className="mt-0.5 text-ink-2">{t.settings.demoBody}</p>
        </Card>
      )}

      {s && !s.demo && isAdmin && (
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
          title={isAdmin ? t.settings.accounts(list.length, MAX_ACCOUNTS) : t.nav.accounts}
          subtitle={isAdmin ? t.settings.accountsSubtitle : t.settings.sharedSubtitle}
          actions={
            !s?.demo && (
              <Button variant="ghost" onClick={() => sync.mutate()} disabled={sync.isPending || !list.length}>
                <RefreshCw size={14} className={sync.isPending ? "animate-spin" : ""} /> {t.settings.syncNow}
              </Button>
            )
          }
        />
        {!isAdmin && accounts.isSuccess && !list.length && <p className="px-4 pb-4 text-sm text-ink-2">{t.settings.noneShared}</p>}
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
              {canEdit && (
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
        {canEdit && (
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

      {canEdit && me && <UsersSettings me={me} accounts={list} />}
      {me && !s?.demo && <OwnAccount me={me} />}
      <DisplaySettings />
    </div>
  );
}

/** Toggle chips, one per tracked account: pressed means shared. */
function AccountChips({ accounts, selected, onToggle, disabled }: { accounts: AccountDto[]; selected: string[]; onToggle: (puuid: string) => void; disabled?: boolean }) {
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
            {on ? <AccountDot slot={a.colorSlot} /> : <span className="size-2 rounded-full border border-ink-3" aria-hidden />}
            {a.gameName}
          </button>
        );
      })}
    </div>
  );
}

const toggle = (list: string[], puuid: string) => (list.includes(puuid) ? list.filter((p) => p !== puuid) : [...list, puuid]);

/** The admin's list of people: who sees which account, reset links, deletion, invitations and the links not used yet. */
function UsersSettings({ me, accounts }: { me: UserDto; accounts: AccountDto[] }) {
  const t = useT();
  const users = useUsers(true);
  const invites = useInvites(true);
  const { update, remove, invite, revoke } = useUserMutations();
  const [shared, setShared] = useState<string[]>([]);
  const [made, setMade] = useState<InviteLinkDto | null>(null);
  const names = new Map(accounts.map((a) => [a.puuid, a.gameName]));

  return (
    <Card>
      <CardHeader title={t.users.title} subtitle={t.users.subtitle} />
      <ul className="divide-y divide-line border-t border-line">
        {(users.data ?? []).map((u) => (
          <UserRow key={u.id} user={u} me={me} accounts={accounts} onShare={(puuids) => update.mutate({ id: u.id, puuids })} onRemove={() => remove.mutate(u.id)} />
        ))}
      </ul>
      {(update.error || remove.error) && <p className="px-4 pb-2 text-sm text-bad-text">{errorOf(t, update.error ?? remove.error)}</p>}

      <div className="space-y-3 border-t border-line px-4 py-4">
        <div>
          <div className="text-sm font-medium text-ink">{t.users.inviteTitle}</div>
          <p className="mt-0.5 text-xs text-ink-2">{t.users.inviteBody}</p>
        </div>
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
          <div className="mb-1.5 text-xs text-ink-2">{t.users.pending}</div>
          <ul className="space-y-1">
            {invites.data.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span className="text-ink">{i.kind === "invite" ? t.users.pendingInvite : t.users.pendingReset(i.username ?? "?")}</span>
                {i.kind === "invite" && (
                  <span className="text-xs text-ink-2">
                    {t.users.sees} {i.puuids.length ? i.puuids.map((p) => names.get(p) ?? "?").join(", ") : t.users.nothing}
                  </span>
                )}
                <span className="text-xs text-ink-3">{t.users.expires(timeAgo(i.expiresAt))}</span>
                <Button variant="ghost" className="ml-auto" onClick={() => revoke.mutate(i.id, { onSuccess: () => setMade((m) => (m?.invite.id === i.id ? null : m)) })}>
                  {t.users.revoke}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

/** A freshly made link, with a copy button: only its hash is kept, so it cannot be shown again later. */
function LinkBox({ link }: { link: InviteLinkDto }) {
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

/** Your username and password, and signing out. */
function OwnAccount({ me }: { me: UserDto }) {
  const t = useT();
  const { updateOwn, signOut } = useAuth();
  const [username, setUsername] = useState(me.username);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saved, setSaved] = useState(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSaved(false);
    updateOwn.mutate(
      { currentPassword, username, newPassword: newPassword || undefined },
      {
        onSuccess: () => {
          setCurrentPassword("");
          setNewPassword("");
          setSaved(true);
        },
      },
    );
  };

  return (
    <Card>
      <CardHeader
        title={t.account.title}
        subtitle={t.account.subtitle}
        actions={
          <Button variant="ghost" onClick={() => signOut.mutate()}>
            <LogOut size={14} /> {t.auth.signOut}
          </Button>
        }
      />
      <form onSubmit={submit} className="space-y-3 px-4 pb-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={t.auth.username} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" />
          <Field label={t.account.newPassword} type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" hint={t.account.keepPassword} />
          <Field label={t.account.currentPassword} type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} autoComplete="current-password" required />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" type="submit" disabled={updateOwn.isPending || !currentPassword || (username === me.username && !newPassword)}>
            {updateOwn.isPending ? t.account.saving : t.account.save}
          </Button>
          {updateOwn.error && <span className="text-sm text-bad-text">{errorOf(t, updateOwn.error)}</span>}
          {saved && !updateOwn.error && <span className="text-sm text-good-text">{t.account.saved}</span>}
        </div>
      </form>
    </Card>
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
