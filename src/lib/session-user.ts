import type { Locale } from "@/i18n/locale";
import type { AppRole } from "@/lib/roles";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: AppRole;
  twoFactorEnabled: boolean;
  mustChangePassword: boolean;
  language: Locale;
};
