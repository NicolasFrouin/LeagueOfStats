import { DEFAULT_PERMISSIONS, PERMISSIONS, type Permission } from "@los/shared";
import { useState } from "react";
import { Card, CardHeader } from "../../components/ui.tsx";
import { useT } from "../../i18n/index.tsx";
import { useUserMutations, useUsers } from "../../lib/api.ts";
import { errorOf } from "../../lib/errors.ts";

/** The admin's matrix: one row per member, one checkbox per permission. A change saves at once. */
export function PermissionsMatrix() {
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
