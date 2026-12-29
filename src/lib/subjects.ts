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

/** Movement types a person can record by hand. A correction has its own action. */
export const RECORDED_TYPES: Record<Subject, readonly RecordedType[]> = {
  equipment: ["receive", "move", "return", "use"],
  employee: ["receive", "move", "use"],
};
export type RecordedType = "receive" | "move" | "return" | "use";
export type MovementType = RecordedType | "correction";

/**
 * placed: at the warehouse or a site.
 * ended: equipment is written off, or an employee has left.
 * unset: no location has been recorded.
 */
export type PlacementStatus = "placed" | "ended" | "unset";
