/** Equipment and employees are placed and moved by the same rules. */
export const SUBJECTS = ["equipment", "employee"] as const;
export type Subject = (typeof SUBJECTS)[number];

export const SUBJECT_PATHS: Record<Subject, string> = {
  equipment: "/equipment",
  employee: "/employees",
};

export function isSubject(value: unknown): value is Subject {
  return (SUBJECTS as readonly unknown[]).includes(value);
}

export function subjectHref(subject: Subject, id: string): string {
  return `${SUBJECT_PATHS[subject]}/${id}`;
}

/**
 * Movement types a person can record by hand. A correction has its own action.
 * `use` is kept only so that old write-off records stay readable. Equipment can no longer be written off.
 */
export const RECORDED_TYPES: Record<Subject, readonly RecordedType[]> = {
  equipment: ["receive", "move", "return", "repair", "repair_done"],
  employee: ["receive", "move", "use"],
};
export type RecordedType =
  | "receive"
  | "move"
  | "return"
  | "use"
  | "repair"
  | "repair_done";
export type MovementType = RecordedType | "correction";

/** Repair records leave the equipment where it is. */
export function isRepairType(type: string): type is "repair" | "repair_done" {
  return type === "repair" || type === "repair_done";
}

/**
 * placed: at the warehouse or a site.
 * ended: an old record says the equipment was written off, or an employee has left.
 * unset: no location has been recorded.
 */
export type PlacementStatus = "placed" | "ended" | "unset";
