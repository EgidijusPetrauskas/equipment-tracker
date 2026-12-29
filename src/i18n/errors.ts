import { createI18n, type I18n } from "@/i18n";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill, type MessageParams } from "@/i18n/text";
import { getAppTimezone } from "@/lib/env";

export type ErrorReason = keyof Dictionary["errors"];
export type FieldName = keyof Dictionary["fields"];

type Counted = { count: number; of: keyof Dictionary["counts"] };

/** Dates and counts are written in the reader's language, so they are kept as values. */
export type ErrorParams = {
  field?: FieldName;
  [name: string]: string | number | Date | Counted | undefined;
};

function reasonText(i18n: I18n, reason: ErrorReason, params: ErrorParams): string {
  const values: MessageParams = {};
  for (const [name, value] of Object.entries(params)) {
    if (value === undefined) continue;
    values[name] =
      value instanceof Date
        ? i18n.dateTime(value)
        : typeof value === "object"
          ? i18n.plural(i18n.t.counts[value.of], value.count)
          : value;
  }
  if (params.field) values.field = i18n.t.fields[params.field];
  return fill(i18n.t.errors[reason], values);
}

/**
 * An error whose text a user may see. `reason` picks the translated message.
 * `message` stays in English for logs.
 */
export class LocalizedError extends Error {
  readonly reason: ErrorReason;
  readonly params: ErrorParams;

  constructor(reason: ErrorReason, params: ErrorParams = {}) {
    super(reasonText(createI18n("en", getAppTimezone()), reason, params));
    this.name = "LocalizedError";
    this.reason = reason;
    this.params = params;
  }
}

/** Text for the user. Anything that is not a LocalizedError gets the fallback. */
export function errorText(
  i18n: I18n,
  error: unknown,
  fallback: ErrorReason = "unexpected",
): string {
  return error instanceof LocalizedError
    ? reasonText(i18n, error.reason, error.params)
    : i18n.t.errors[fallback];
}

type AuthClientError = { code?: string; status?: number };

/** Text for an error returned by the Better Auth client, chosen by its code. */
export function authErrorText(
  t: Dictionary,
  error: AuthClientError | null | undefined,
  fallback: string,
): string {
  const code = error?.code;
  if (code && Object.hasOwn(t.authErrors, code)) {
    return t.authErrors[code as keyof Dictionary["authErrors"]];
  }
  if (error?.status === 429) return t.authErrors.TOO_MANY_REQUESTS;
  if (error?.status === 401) return t.authErrors.SESSION_EXPIRED;
  return fallback;
}
