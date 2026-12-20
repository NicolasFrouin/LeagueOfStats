import {
  DEFAULT_PERMISSIONS,
  INVITE_DAYS,
  PERMISSIONS,
  PLATFORMS,
  RESET_HOURS,
  type AccountDto,
  type FollowRequestDto,
  type InviteLinkDto,
  type ManagedUserDto,
  type Permission,
  type Platform,
  type StatusDto,
  type UserDto,
} from "@los/shared";
import clsx from "clsx";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CircleUser,
  Clock as ClockIcon,
  Copy,
  Gamepad2,
  Inbox,
  KeyRound,
  Link2,
  Lock,
  LogOut,
  RefreshCw,
  Send,
  Server,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Navigate, NavLink, useLocation, useParams } from "react-router";
import { AccountNote, ColorPicker, LockToggle, NoteButton } from "../components/AccountControls.tsx";
import { ProfileIcon } from "../components/icons.tsx";
import { AccountDot, Badge, Button, Card, CardHeader, Field, PageTitle, Select, Spinner } from "../components/ui.tsx";
import { LanguageSelect } from "../components/Layout.tsx";
import { useI18n, useT } from "../i18n/index.tsx";
import { linkUrl, useAccountMutations, useAccounts, useAuth, useCan, useFollowRequestMutations, useFollowRequests, useInvites, useMe, useStatus, useUserMutations, useUsers } from "../lib/api.ts";
import { errorOf, errorText } from "../lib/errors.ts";
import { CLOCKS, DATE_FORMATS, int, sampleDate, timeAgo, type Clock, type DateFormat } from "../lib/format.ts";

type Tab = "accounts" | "requests" | "users" | "invite" | "permissions" | "server" | "profile";

interface TabDef {
  key: Tab;
  icon: LucideIcon;
  count?: number;
}

/**
 * Settings, one tab per subject, each at its own address (/settings/users…) so a reload or a link keeps it. Only
 * the tabs this person can use are shown; another one in the address falls back to the accounts.
 */
export function Settings() {
  const t = useT();
  const { tab = "accounts" } = useParams();
  const { search } = useLocation();
  const status = useStatus(5_000);
  const accounts = useAccounts();
  const me = useMe().data?.user ?? null;
  const can = useCan();
  const s = status.data;
  if (!s || !me) return <Spinner />;

  const isAdmin = me.role === "admin";
  const writable = !s.demo;
  const canEdit = isAdmin && writable;
  const list = accounts.data ?? [];
  const tabs: TabDef[] = [{ key: "accounts", icon: Gamepad2 }];
  if (canEdit) tabs.push({ key: "requests", icon: Inbox, count: s.followRequests });
  else if (writable && can("requestFollow")) tabs.push({ key: "requests", icon: Send });
  if (canEdit) tabs.push({ key: "users", icon: Users }, { key: "permissions", icon: ShieldCheck });
  else if (writable && can("invite")) tabs.push({ key: "invite", icon: UserPlus });
  if (canEdit) tabs.push({ key: "server", icon: Server });
  tabs.push({ key: "profile", icon: CircleUser });
  if (!tabs.some((x) => x.key === tab)) return <Navigate to={{ pathname: "/settings", search }} replace />;

  return (
    <div className="max-w-4xl space-y-4">
      <PageTitle title={t.settings.title} />

      {s.demo && (
        <Card className="border-l-4 px-4 py-3 text-sm">
          <div className="font-medium">{t.settings.demoTitle}</div>
          <p className="mt-0.5 text-ink-2">{t.settings.demoBody}</p>
        </Card>
      )}

      <SettingsTabs tabs={tabs} active={tab} />

      {tab === "accounts" && <AccountsTab isAdmin={isAdmin} writable={writable} />}
      {tab === "requests" && (canEdit ? <FollowRequestsAdmin /> : <AskToFollow allowed={can("requestFollow")} />)}
      {tab === "users" && (
        <>
          <UsersSettings me={me} accounts={list} />
          <Card>
            <CardHeader title={t.users.inviteTitle} subtitle={t.users.inviteBody} />
            <Invitations me={me} accounts={list} />
          </Card>
        </>
      )}
      {tab === "invite" && (
        <Card>
          <CardHeader title={t.users.inviteTitle} subtitle={t.users.memberInviteBody} />
          <Invitations me={me} accounts={list} />
        </Card>
      )}
      {tab === "permissions" && <PermissionsMatrix />}
      {tab === "server" && <ServerStatus status={s} />}
      {tab === "profile" && (
        <>
          {!s.demo && <OwnAccount me={me} />}
          <DisplaySettings />
        </>
      )}
    </div>
  );
}

/** The tab bar: it stays in reach while a long tab scrolls, and on a narrow screen it scrolls to the open tab. */
function SettingsTabs({ tabs, active }: { tabs: TabDef[]; active: string }) {
  const t = useT();
  const { search } = useLocation();
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const link = row.current?.querySelector<HTMLElement>("[aria-current=page]");
    if (link && row.current) row.current.scrollLeft = link.offsetLeft - (row.current.clientWidth - link.offsetWidth) / 2;
  }, [active]);

  return (
    <nav aria-label={t.settings.sections} className="sticky top-0 z-10 -mt-2 border-b border-line bg-page/90 backdrop-blur">
      <div ref={row} className="flex overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map(({ key, icon: Icon, count }) => (
          <NavLink
            key={key}
            to={{ pathname: key === "accounts" ? "/settings" : `/settings/${key}`, search }}
            end
            className={({ isActive }) =>
              clsx(
                "relative flex shrink-0 items-center gap-2 px-3 py-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset",
                isActive ? "font-medium text-ink after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded-full after:bg-accent" : "text-ink-2 hover:text-ink",
              )
            }
          >
            <Icon size={15} aria-hidden />
            {t.settings.tabs[key]}
            {!!count && (
              <span className="tnum rounded-full bg-accent px-1.5 text-[11px] leading-[18px] font-semibold text-white">
                {count}
                <span className="sr-only"> {t.requests.waiting(count)}</span>
              </span>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

/** The tracked accounts: colors, the admin's lock and notes, removal, and adding one for whoever may. */
function AccountsTab({ isAdmin, writable }: { isAdmin: boolean; writable: boolean }) {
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

/** The Riot API key, the match queue, the static data and the rate limits: the admin's view of the server. */
function ServerStatus({ status: s }: { status: StatusDto }) {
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

const inputClass = "h-8 rounded-lg border border-line bg-surface px-2.5 text-sm outline-none placeholder:text-ink-3 focus-visible:ring-2 focus-visible:ring-accent";

function ServerSelect({ value, onChange }: { value: Platform | "auto"; onChange: (value: Platform | "auto") => void }) {
  const t = useT();
  return (
    <Select aria-label={t.settings.server} value={value} onChange={(e) => onChange(e.target.value as Platform | "auto")}>
      <option value="auto">{t.settings.detectServer}</option>
      {Object.entries(PLATFORMS).map(([id, p]) => (
        <option key={id} value={id}>
          {p.label}
        </option>
      ))}
    </Select>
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
function FollowRequestsAdmin() {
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
function AskToFollow({ allowed }: { allowed: boolean }) {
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
            {on ? <AccountDot color={a.color} /> : <span className="size-2 rounded-full border border-ink-3" aria-hidden />}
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

/**
 * Making invitation links, and the links not used yet: every one (resets too) for the admin, their own invitations
 * for a member allowed to invite, who shares only accounts they see.
 */
function Invitations({ me, accounts }: { me: UserDto; accounts: AccountDto[] }) {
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

/** The admin's matrix: one row per member, one checkbox per permission. A change saves at once. */
function PermissionsMatrix() {
  const t = useT();
  const users = useUsers(true);
  const { update } = useUserMutations();
  // The box shows the new state while it saves, so the click answers at once.
  const [saving, setSaving] = useState<Record<string, boolean>>({});
  const members = (users.data ?? []).filter((u) => u.role === "member");
  const defaults = PERMISSIONS.filter((p) => DEFAULT_PERMISSIONS[p])
    .map((p) => t.permissions.names[p])
    .join(", ");

  const flip = (id: number, permission: Permission, on: boolean) => {
    const key = `${id}:${permission}`;
    setSaving((s) => ({ ...s, [key]: on }));
    update.mutate(
      { id, permissions: { [permission]: on } },
      {
        onSettled: () =>
          setSaving((s) => {
            const { [key]: _, ...rest } = s;
            return rest;
          }),
      },
    );
  };

  return (
    <Card>
      <CardHeader title={t.permissions.title} subtitle={t.permissions.subtitle} />
      {users.isSuccess && !members.length ? (
        <p className="px-4 pb-3 text-sm text-ink-2">{t.permissions.noMembers}</p>
      ) : (
        <div className="overflow-x-auto border-t border-line">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-ink-2">
                <th scope="col" className="px-4 py-2 text-left font-medium">
                  {t.permissions.member}
                </th>
                {PERMISSIONS.map((p) => (
                  <th key={p} scope="col" title={t.permissions.hints[p]} className="px-2 py-2 text-center font-medium whitespace-nowrap">
                    {t.permissions.names[p]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line border-t border-line">
              {members.map((u) => (
                <tr key={u.id} className="hover:bg-surface-2">
                  <th scope="row" className="px-4 py-2 text-left font-medium text-ink">
                    {u.username}
                  </th>
                  {PERMISSIONS.map((p) => {
                    const on = saving[`${u.id}:${p}`] ?? u.permissions.includes(p);
                    return (
                      <td key={p} className="px-2 py-2 text-center">
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() => flip(u.id, p, !on)}
                          aria-label={t.permissions.toggle(t.permissions.names[p], u.username)}
                          className="size-4 cursor-pointer align-middle accent-accent"
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {update.error && <p className="border-t border-line px-4 py-2 text-sm text-bad-text">{errorOf(t, update.error)}</p>}
      <dl className="grid gap-x-6 gap-y-1.5 border-t border-line px-4 py-3 text-xs sm:grid-cols-2">
        {PERMISSIONS.map((p) => (
          <div key={p}>
            <dt className="inline font-medium text-ink">{t.permissions.names[p]}</dt>
            <dd className="inline text-ink-2"> — {t.permissions.hints[p]}</dd>
          </div>
        ))}
      </dl>
      <p className="px-4 pb-3 text-xs text-ink-3">{t.permissions.newMembers(defaults)}</p>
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
