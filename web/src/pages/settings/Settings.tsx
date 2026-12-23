import { CircleUser, Gamepad2, Inbox, Send, Server, ShieldCheck, UserPlus, Users } from "lucide-react";
import { Navigate, useLocation, useParams } from "react-router";
import { Bone, ListSkeleton, Loading } from "../../components/Skeleton.tsx";
import { Tabs, type TabDef } from "../../components/Tabs.tsx";
import { Card, CardHeader, PageTitle } from "../../components/ui.tsx";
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
  if (!s || !me) {
    return (
      <div className="max-w-4xl space-y-4">
        <PageTitle title={t.settings.title} />
        <Loading>
          <Bone className="h-10 w-80 max-w-full" />
          <ListSkeleton rows={3} />
        </Loading>
      </div>
    );
  }

  const isAdmin = me.role === "admin";
  const writable = !s.demo;
  const canEdit = isAdmin && writable;
  const list = accounts.data ?? [];
  const define = (key: Tab, icon: TabDef["icon"], badge?: TabDef["badge"]): TabDef<Tab> => ({ key, icon, badge, label: t.settings.tabs[key], pathname: key === "accounts" ? "/settings" : `/settings/${key}` });
  const tabs = [define("accounts", Gamepad2)];
  if (canEdit) tabs.push(define("requests", Inbox, { count: s.followRequests, label: t.requests.waiting(s.followRequests) }));
  else if (writable && can("requestFollow")) tabs.push(define("requests", Send));
  if (canEdit) tabs.push(define("users", Users), define("permissions", ShieldCheck));
  else if (writable && can("invite")) tabs.push(define("invite", UserPlus));
  if (canEdit) tabs.push(define("server", Server));
  tabs.push(define("profile", CircleUser));
  const open = tabs.find((x) => x.key === tab);
  if (!open) return <Navigate to={{ pathname: "/settings", search }} replace />;

  return (
    <div className="max-w-4xl space-y-4">
      <PageTitle title={t.settings.title} />

      {s.demo && (
        <Card className="border-l-4 px-4 py-3 text-sm">
          <div className="font-medium">{t.settings.demoTitle}</div>
          <p className="mt-0.5 text-ink-2">{t.settings.demoBody}</p>
        </Card>
      )}

      <Tabs label={t.settings.sections} tabs={tabs} active={open.key} />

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
