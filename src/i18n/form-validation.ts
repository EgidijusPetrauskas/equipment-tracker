import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/text";

type FormField = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function isFormField(target: EventTarget | null): target is FormField {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement
  );
}

export type FieldProblem = {
  validity: Partial<ValidityState>;
  type: string;
  min?: string;
  max?: string;
  minLength?: number;
  maxLength?: number;
};

export function fieldProblemText(t: Dictionary, field: FieldProblem): string {
  const { validity } = field;
  const isDate = field.type.startsWith("date") || field.type === "time";
  if (validity.valueMissing) {
    return field.type.startsWith("select") ? t.validation.choose : t.validation.required;
  }
  if (validity.typeMismatch && field.type === "email") return t.validation.email;
  if (validity.tooShort) return fill(t.validation.tooShort, { min: field.minLength ?? 0 });
  if (validity.tooLong) return fill(t.validation.tooLong, { max: field.maxLength ?? 0 });
  if (validity.rangeUnderflow) {
    return isDate ? t.validation.tooEarly : fill(t.validation.tooSmall, { min: field.min ?? "" });
  }
  if (validity.rangeOverflow) {
    return isDate ? t.validation.tooLate : fill(t.validation.tooLarge, { max: field.max ?? "" });
  }
  if (validity.badInput || validity.stepMismatch) {
    return isDate ? t.validation.date : t.validation.number;
  }
  return t.validation.invalid;
}

/**
 * Browsers write their own validation bubbles in the browser's language.
 * This replaces that text with the app's language. Returns the cleanup.
 */
export function listenForInvalidFields(root: Document, t: Dictionary): () => void {
  function onInvalid(event: Event) {
    const field = event.target;
    if (!isFormField(field)) return;
    field.setCustomValidity("");
    if (field.validity.valid) return;
    field.setCustomValidity(
      fieldProblemText(t, {
        validity: field.validity,
        type: field.type,
        min: "min" in field ? field.min : undefined,
        max: "max" in field ? field.max : undefined,
        minLength: "minLength" in field ? field.minLength : undefined,
        maxLength: "maxLength" in field ? field.maxLength : undefined,
      }),
    );
  }
  function onEdit(event: Event) {
    if (isFormField(event.target)) event.target.setCustomValidity("");
  }
  root.addEventListener("invalid", onInvalid, true);
  root.addEventListener("input", onEdit, true);
  root.addEventListener("change", onEdit, true);
  return () => {
    root.removeEventListener("invalid", onInvalid, true);
    root.removeEventListener("input", onEdit, true);
    root.removeEventListener("change", onEdit, true);
  };
}
