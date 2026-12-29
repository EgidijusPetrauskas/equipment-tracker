"use client";

import { useState, useTransition } from "react";
import { correctMovementAction } from "@/app/equipment/actions";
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

export function CorrectMovementDialog({
  movementId,
  itemId,
  locationId,
  employeeId,
  summary,
}: {
  movementId: string;
  itemId?: string;
  locationId?: string;
  employeeId?: string;
  summary: string;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit() {
    setError(null);
    const formData = new FormData();
    formData.set("movementId", movementId);
    if (itemId) formData.set("itemId", itemId);
    if (locationId) formData.set("locationId", locationId);
    if (employeeId) formData.set("employeeId", employeeId);
    if (note.trim()) formData.set("note", note.trim());
    startTransition(async () => {
      const result = await correctMovementAction(formData);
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
        Correct
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Correct this movement?</DialogTitle>
          <DialogDescription>
            {summary}. The original stays in the history. A correction reverses
            it from the original date. This cannot be edited later.
          </DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor={`note-${movementId}`}>Note (optional)</FieldLabel>
          <Textarea
            id={`note-${movementId}`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Why is this being corrected?"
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
            Keep original
          </Button>
          <Button
            type="button"
            className="h-11 px-4"
            disabled={pending}
            onClick={submit}
          >
            {pending ? "Saving…" : "Confirm correction"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
