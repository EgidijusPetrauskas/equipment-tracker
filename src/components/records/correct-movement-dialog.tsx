"use client";

import { useState, useTransition } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/text";
import { correctMovementAction } from "@/lib/subject-actions";

export function CorrectMovementDialog({
  movementId,
  summary,
  undoesCorrection,
}: {
  movementId: string;
  summary: string;
  undoesCorrection: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit() {
    setError(null);
    startTransition(async () => {
      const result = await correctMovementAction(movementId, note);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setOpen(false);
      setNote("");
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" className="h-11 px-4" />}>
        {undoesCorrection ? t.history.undoCorrection : t.history.correct}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t.history.correctTitle}</DialogTitle>
          <DialogDescription>
            {fill(t.history.correctText, { summary })}
          </DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor={`note-${movementId}`}>{t.common.noteOptional}</FieldLabel>
          <Textarea
            id={`note-${movementId}`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={t.history.correctPlaceholder}
          />
        </Field>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className="h-11 px-4"
            onClick={() => setOpen(false)}
          >
            {t.history.keepOriginal}
          </Button>
          <Button
            type="button"
            className="h-11 px-4"
            disabled={pending}
            onClick={submit}
          >
            {pending ? t.common.saving : t.history.confirmCorrection}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
