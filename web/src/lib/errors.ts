import type { ErrorCode } from "@los/shared";
import type { Messages } from "../i18n/index.tsx";
import { ApiError } from "./api.ts";

/** The server's English message, unless it sent a code this language can word. */
export function errorText(t: Messages, code: ErrorCode | null | undefined, params: Record<string, string | number> = {}, fallback = "") {
  return code ? t.errors[code](params) : fallback;
}

export const errorOf = (t: Messages, error: Error | null) => (error instanceof ApiError ? errorText(t, error.code, error.params, error.message) : error?.message);
