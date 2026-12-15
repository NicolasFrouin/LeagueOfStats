import { MIN_PASSWORD_LENGTH } from "@los/shared";
import { BarChart3 } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { LanguageSelect } from "../components/Layout.tsx";
import { LegalNotice } from "../components/LegalNotice.tsx";
import { Button, Card, Field, Spinner } from "../components/ui.tsx";
import { useT } from "../i18n/index.tsx";
import { ApiError, useAcceptLink, useLinkInfo } from "../lib/api.ts";

/** Where an invitation or a password reset link lands: choose a username (invitation) and a password, then you are in. */
export function AcceptInvite({ token }: { token: string }) {
  const t = useT();
  const info = useLinkInfo(token);
  const accept = useAcceptLink(token);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [mismatch, setMismatch] = useState(false);

  if (info.isPending) return <Spinner />;
  const link = info.data;
  if (!link) {
    return (
      <Frame>
        <h1 className="text-base font-semibold text-ink">{t.invite.invalidTitle}</h1>
        <p className="mt-1 text-sm text-ink-2">{t.invite.invalidBody}</p>
        <a href="/" className="mt-4 inline-block text-sm text-accent underline">
          {t.invite.goSignIn}
        </a>
      </Frame>
    );
  }

  const joining = link.kind === "invite";
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      setMismatch(true);
      return;
    }
    setMismatch(false);
    accept.mutate(joining ? { username, password } : { password });
  };
  const error = accept.error instanceof ApiError && accept.error.code ? t.errors[accept.error.code](accept.error.params) : accept.error?.message;

  return (
    <Frame>
      <h1 className="text-base font-semibold text-ink">{joining ? t.invite.joinTitle : t.invite.resetTitle}</h1>
      <p className="mt-1 text-sm text-ink-2">{joining ? t.invite.joinSubtitle : t.invite.resetSubtitle(link.username ?? "")}</p>
      <form onSubmit={submit} className="mt-5 space-y-3">
        {joining ? (
          <Field label={t.auth.username} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" autoFocus required />
        ) : (
          // Lets the browser's password manager file the new password under the right name.
          <input type="text" name="username" value={link.username ?? ""} autoComplete="username" readOnly hidden />
        )}
        <Field
          label={t.auth.password}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          hint={t.auth.passwordHint(MIN_PASSWORD_LENGTH)}
          autoFocus={!joining}
          required
        />
        <Field label={t.auth.confirmPassword} type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
        {(mismatch || error) && (
          <p role="alert" className="text-sm text-bad-text">
            {mismatch ? t.auth.passwordsDiffer : error}
          </p>
        )}
        <Button variant="primary" type="submit" className="w-full" disabled={accept.isPending || !password || (joining && !username)}>
          {joining ? (accept.isPending ? t.invite.joining : t.invite.join) : accept.isPending ? t.invite.resetting : t.invite.reset}
        </Button>
      </form>
    </Frame>
  );
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-page px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2">
          <BarChart3 size={22} className="text-accent" />
          <span className="text-lg font-semibold tracking-tight">LeagueOfStats</span>
        </div>
        <Card className="px-5 py-5">{children}</Card>
        <div className="mt-4 flex justify-center">
          <LanguageSelect className="rounded-lg bg-transparent px-2 py-1 text-sm text-ink-2 outline-none hover:bg-surface-2" />
        </div>
        <LegalNotice className="mt-6 text-center" />
      </div>
    </div>
  );
}
