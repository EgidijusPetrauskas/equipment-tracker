import { LocalizedError, type ErrorParams, type ErrorReason } from "@/i18n/errors";

export const AUTH_ERROR_CODES = [
  "UNAUTHENTICATED",
  "DISABLED",
  "PASSWORD_CHANGE_REQUIRED",
  "TWO_FACTOR_SETUP_REQUIRED",
  "FORBIDDEN",
] as const;

export type AuthErrorCode = (typeof AUTH_ERROR_CODES)[number];

export class AuthError extends LocalizedError {
  readonly code: AuthErrorCode;

  constructor(code: AuthErrorCode, reason: ErrorReason, params?: ErrorParams) {
    super(reason, params);
    this.name = "AuthError";
    this.code = code;
  }
}

export function isAuthError(error: unknown): error is AuthError {
  return error instanceof AuthError;
}
