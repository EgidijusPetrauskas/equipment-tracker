export const AUTH_ERROR_CODES = [
  "UNAUTHENTICATED",
  "DISABLED",
  "PASSWORD_CHANGE_REQUIRED",
  "TWO_FACTOR_SETUP_REQUIRED",
  "FORBIDDEN",
] as const;

export type AuthErrorCode = (typeof AUTH_ERROR_CODES)[number];

export class AuthError extends Error {
  readonly code: AuthErrorCode;

  constructor(code: AuthErrorCode, message: string) {
    super(message);
    this.name = "AuthError";
    this.code = code;
  }
}

export function isAuthError(error: unknown): error is AuthError {
  return error instanceof AuthError;
}
