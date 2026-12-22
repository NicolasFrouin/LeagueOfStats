import type { UserDto } from "@los/shared";
import { LogOut } from "lucide-react";
import { useState, type FormEvent } from "react";
import { LanguageSelect } from "../../components/Layout.tsx";
import { Button, Card, CardHeader, Field, Select } from "../../components/ui.tsx";
import { useI18n, useT } from "../../i18n/index.tsx";
import { useAuth } from "../../lib/api.ts";
import { errorOf } from "../../lib/errors.ts";
import { CLOCKS, DATE_FORMATS, sampleDate, type Clock, type DateFormat } from "../../lib/format.ts";

/** Your username and password, and signing out. */
export function OwnAccount({ me }: { me: UserDto }) {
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
export function DisplaySettings() {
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
