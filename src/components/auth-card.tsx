import { HardHat } from "lucide-react";
import { LanguageSwitch } from "@/components/language-switch";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getI18n } from "@/i18n/server";

export async function AuthCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  const { t } = await getI18n();
  return (
    <div className="mx-auto flex min-h-[70vh] w-full max-w-md flex-col justify-center px-1">
      <div className="mb-6 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <HardHat className="size-5 shrink-0" />
          <p className="font-heading text-sm font-semibold">{t.app.name}</p>
        </div>
        <LanguageSwitch />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </div>
  );
}
