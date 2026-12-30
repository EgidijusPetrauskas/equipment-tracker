"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { ActionResult } from "@/lib/action-result";

export function ConfirmAction({
  label,
  title,
  description,
  action,
}: {
  label: string;
  title: string;
  description: string;
  action: () => Promise<ActionResult>;
}) {
  const router = useRouter();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function setDialogOpen(next: boolean) {
    setOpen(next);
    if (!next) setError(null);
  }

  function submit() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (!result?.ok) {
          setError(result?.error ?? t.errors.unexpected);
          return;
        }
        setDialogOpen(false);
        router.refresh();
      } catch {
        setError(t.errors.unexpected);
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setDialogOpen}>
      <DialogTrigger
        render={<Button variant="outline" className="h-11 px-4" />}
      >
        {label}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {error ? (
          <Alert
            variant="destructive"
            className="border-destructive/40 bg-destructive/10"
          >
            <AlertTitle>{t.common.couldNotSave}</AlertTitle>
            <AlertDescription className="text-destructive">
              {error}
            </AlertDescription>
          </Alert>
        ) : null}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className="h-11 px-4"
            onClick={() => setDialogOpen(false)}
          >
            {t.common.cancel}
          </Button>
          <Button
            type="button"
            className="h-11 px-4"
            disabled={pending}
            onClick={submit}
          >
            {pending ? t.common.saving : label}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
