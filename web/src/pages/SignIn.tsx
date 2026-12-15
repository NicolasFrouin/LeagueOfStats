import { MIN_PASSWORD_LENGTH, type ErrorCode } from "@los/shared";
import { BarChart3 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { LanguageSelect } from "../components/Layout.tsx";
import { LegalNotice } from "../components/LegalNotice.tsx";
import { Button, Card, Field } from "../components/ui.tsx";
import { useT } from "../i18n/index.tsx";
import { ApiError, useAuth } from "../lib/api.ts";

/** Sign in, or, on a fresh instance with no account yet, create the admin. */
export function SignIn({ setup }: { setup: boolean }) {
  const t = useT();
  const { signIn, setup: createAdmin } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [mismatch, setMismatch] = useState(false);
  const action = setup ? createAdmin : signIn;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (setup && password !== confirm) {
      setMismatch(true);
      return;
    }
    setMismatch(false);
    action.mutate({ username, password });
  };
  const error = action.error instanceof ApiError && action.error.code ? t.errors[action.error.code as ErrorCode](action.error.params) : action.error?.message;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-page px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2">
          <BarChart3 size={22} className="text-accent" />
          <span className="text-lg font-semibold tracking-tight">LeagueOfStats</span>
        </div>
        <Card className="px-5 py-5">
          <h1 className="text-base font-semibold text-ink">{setup ? t.auth.setupTitle : t.auth.signInTitle}</h1>
          <p className="mt-1 text-sm text-ink-2">{setup ? t.auth.setupSubtitle : t.auth.signInSubtitle}</p>
          <form onSubmit={submit} className="mt-5 space-y-3">
            <Field label={t.auth.username} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" autoFocus required />
            <Field
              label={t.auth.password}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={setup ? "new-password" : "current-password"}
              hint={setup ? t.auth.passwordHint(MIN_PASSWORD_LENGTH) : undefined}
              required
            />
            {setup && <Field label={t.auth.confirmPassword} type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />}
            {(mismatch || error) && (
              <p role="alert" className="text-sm text-bad-text">
                {mismatch ? t.auth.passwordsDiffer : error}
              </p>
            )}
            <Button variant="primary" type="submit" className="w-full" disabled={action.isPending || !username || !password}>
              {action.isPending ? (setup ? t.auth.creating : t.auth.signingIn) : setup ? t.auth.createAdmin : t.auth.signIn}
            </Button>
          </form>
        </Card>
        <div className="mt-4 flex justify-center">
          <LanguageSelect className="rounded-lg bg-transparent px-2 py-1 text-sm text-ink-2 outline-none hover:bg-surface-2" />
        </div>
        <LegalNotice className="mt-6 text-center" />
      </div>
    </div>
  );
}
