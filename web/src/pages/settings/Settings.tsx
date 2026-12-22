import clsx from "clsx";
import { CircleUser, Gamepad2, Inbox, Send, Server, ShieldCheck, UserPlus, Users, type LucideIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import { Navigate, NavLink, useLocation, useParams } from "react-router";
import { Card, CardHeader, PageTitle, Spinner } from "../../components/ui.tsx";
import { useT } from "../../i18n/index.tsx";
import { useAccounts, useCan, useMe, useStatus } from "../../lib/api.ts";
import { AccountsTab } from "./AccountsTab.tsx";
import { Invitations } from "./Invitations.tsx";
import { PermissionsMatrix } from "./PermissionsTab.tsx";
import { DisplaySettings, OwnAccount } from "./ProfileTab.tsx";
import { AskToFollow, FollowRequestsAdmin } from "./RequestsTab.tsx";
import { ServerStatus } from "./ServerTab.tsx";
import { UsersSettings } from "./UsersTab.tsx";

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
