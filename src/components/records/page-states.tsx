"use client";

import Link from "next/link";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/utils";

export function RecordsLoading() {
  const { t } = useI18n();
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4" aria-busy="true">
      <p className="text-sm text-muted-foreground">{t.common.loading}</p>
      <Skeleton className="h-10 w-48" />
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}

export function PageHeading({ title, intro }: { title: string; intro: string }) {
  return (
    <div>
      <h1 className="font-heading text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{intro}</p>
    </div>
  );
}

export function NoAccess({ title }: { title: string }) {
  const { t } = useI18n();
  return (
    <div className="mx-auto w-full max-w-5xl">
      <Alert>
        <AlertTitle>{title}</AlertTitle>
        <AlertDescription>{t.errors.noAccess}</AlertDescription>
      </Alert>
    </div>
  );
}

export function RecordsEmpty({
  title,
  description,
  actionHref,
  actionLabel,
}: {
  title: string;
  description: string;
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {actionHref && actionLabel ? (
        <EmptyContent>
          <Link href={actionHref} className={cn(buttonVariants(), "h-11 px-4")}>
            {actionLabel}
          </Link>
        </EmptyContent>
      ) : null}
    </Empty>
  );
}

export function RecordsError({ title, retry }: { title: string; retry: () => void }) {
  const { t } = useI18n();
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <Alert variant="destructive">
        <AlertTitle>{title}</AlertTitle>
        <AlertDescription>{t.states.pageFailed}</AlertDescription>
      </Alert>
      <Button type="button" className="h-11 w-fit px-4" onClick={retry}>
        {t.common.tryAgain}
      </Button>
    </div>
  );
}
