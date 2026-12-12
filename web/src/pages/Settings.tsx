import { MAX_ACCOUNTS, MIN_PASSWORD_LENGTH, PLATFORMS, type AccountDto, type ErrorCode, type ManagedUserDto, type Platform, type UserDto } from "@los/shared";
import clsx from "clsx";
import { AlertTriangle, CheckCircle2, KeyRound, LogOut, RefreshCw, Trash2, XCircle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ProfileIcon } from "../components/icons.tsx";
import { AccountDot, Badge, Button, Card, CardHeader, Field, PageTitle, Select } from "../components/ui.tsx";
import { LanguageSelect } from "../components/Layout.tsx";
import { useI18n, useT, type Messages } from "../i18n/index.tsx";
import { ApiError, useAccountMutations, useAccounts, useAuth, useMe, useStatus, useUserMutations, useUsers } from "../lib/api.ts";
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

/** The admin's list of people: who sees which account, password resets, deletion, and a form to add someone. */
function UsersSettings({ me, accounts }: { me: UserDto; accounts: AccountDto[] }) {
  const t = useT();
  const users = useUsers(true);
  const { create, update, remove } = useUserMutations();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [shared, setShared] = useState<string[]>([]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate(
      { username, password, puuids: shared },
      {
        onSuccess: () => {
          setUsername("");
          setPassword("");
          setShared([]);
        },
      },
    );
  };

  return (
    <Card>
      <CardHeader title={t.users.title} subtitle={t.users.subtitle} />
      <ul className="divide-y divide-line border-t border-line">
        {(users.data ?? []).map((u) => (
          <UserRow key={u.id} user={u} me={me} accounts={accounts} onShare={(puuids) => update.mutate({ id: u.id, puuids })} onRemove={() => remove.mutate(u.id)} />
        ))}
      </ul>
      {(update.error || remove.error) && <p className="px-4 pb-2 text-sm text-bad-text">{errorOf(t, update.error ?? remove.error)}</p>}
      <form onSubmit={submit} className="space-y-3 border-t border-line px-4 py-4">
        <div className="text-sm font-medium text-ink">{t.users.addTitle}</div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t.auth.username} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" autoCapitalize="none" />
          <Field label={t.auth.password} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" hint={t.auth.passwordHint(MIN_PASSWORD_LENGTH)} />
        </div>
        <div className="space-y-1.5">
          <div className="text-xs text-ink-2">{t.users.sees}</div>
          {accounts.length ? <AccountChips accounts={accounts} selected={shared} onToggle={(puuid) => setShared(toggle(shared, puuid))} /> : <p className="text-sm text-ink-3">{t.users.noAccounts}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" type="submit" disabled={create.isPending || !username || !password}>
            {create.isPending ? t.users.adding : t.users.add}
          </Button>
          {create.error && <span className="text-sm text-bad-text">{errorOf(t, create.error)}</span>}
        </div>
      </form>
    </Card>
  );
}

function UserRow({ user, me, accounts, onShare, onRemove }: { user: ManagedUserDto; me: UserDto; accounts: AccountDto[]; onShare: (puuids: string[]) => void; onRemove: () => void }) {
  const t = useT();
  const { update } = useUserMutations();
  const [resetting, setResetting] = useState(false);
  const [password, setPassword] = useState("");
  const [done, setDone] = useState(false);
  const self = user.id === me.id;

  const reset = (e: FormEvent) => {
    e.preventDefault();
    update.mutate(
      { id: user.id, password },
      {
        onSuccess: () => {
          setResetting(false);
          setPassword("");
          setDone(true);
        },
      },
    );
  };

  return (
    <li className="space-y-2 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium text-ink">{user.username}</span>
        <Badge>{t.auth.roles[user.role]}</Badge>
        {self && <span className="text-xs text-ink-3">({t.users.you})</span>}
        <span className="text-xs text-ink-3">{user.lastSeenAt ? t.users.lastSeen(timeAgo(user.lastSeenAt)) : t.users.neverSeen}</span>
        {!self && (
          <span className="ml-auto flex gap-1">
            <Button variant="ghost" onClick={() => setResetting(!resetting)}>
              <KeyRound size={14} /> {t.users.resetPassword}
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
      {resetting && (
        <form onSubmit={reset} className="flex flex-wrap items-end gap-2">
          <Field
            label={t.users.newPasswordFor(user.username)}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            className="min-w-56 flex-1"
            autoFocus
          />
          <Button variant="primary" type="submit" disabled={update.isPending || !password}>
            {t.users.save}
          </Button>
          <Button variant="ghost" type="button" onClick={() => setResetting(false)}>
            {t.users.cancel}
          </Button>
          {update.error && <span className="w-full text-sm text-bad-text">{errorOf(t, update.error)}</span>}
        </form>
      )}
      {done && !resetting && <p className="text-sm text-good-text">{t.users.passwordReset}</p>}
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
