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
import { cn } from "@/lib/utils";

export function RecordsLoading({ label }: { label: string }) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4" aria-busy="true">
      <p className="text-sm text-muted-foreground">Loading {label}…</p>
      <Skeleton className="h-10 w-48" />
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}

export function RecordsSignIn({
  message,
  title = "Sign in to continue",
}: {
  message: string;
  title?: string;
}) {
  return (
    <div className="mx-auto w-full max-w-5xl">
      <Alert>
        <AlertTitle>{title}</AlertTitle>
        <AlertDescription>{message}</AlertDescription>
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
          <Link
            href={actionHref}
            className={cn(buttonVariants(), "h-11 px-4")}
          >
            {actionLabel}
          </Link>
        </EmptyContent>
      ) : null}
    </Empty>
  );
}

export function RecordsError({
  title,
  retry,
}: {
  title: string;
  retry: () => void;
}) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <Alert variant="destructive">
        <AlertTitle>{title}</AlertTitle>
        <AlertDescription>
          The page could not be loaded. Try again, or go back to the list.
        </AlertDescription>
      </Alert>
      <Button type="button" className="h-11 w-fit px-4" onClick={retry}>
        Try again
      </Button>
    </div>
  );
}
