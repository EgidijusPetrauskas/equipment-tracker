import type { I18n } from "@/i18n";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/text";

const SECRET_KEY = /pass(word)?|secret|token|backup|totp|hash|cookie/i;

/** Every action the app writes needs a translated sentence. */
export type ActivityAction = keyof Dictionary["activity"]["actions"];

const SYSTEM_ACTIONS = new Set(["admin.create", "admin.2fa_recovery", "seed"]);

function humanizeAction(action: string): string {
  return action.replaceAll(/[._-]+/g, " ").trim() || "made a change";
}

function lookUp(labels: Record<string, string>, code: string): string {
  return Object.hasOwn(labels, code) ? labels[code] : code;
}

function parseDetails(details: string | null): Record<string, unknown> | null {
  if (!details) {
    return null;
  }
  try {
    const parsed = JSON.parse(details) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return null;
  }
  return null;
}

export function redactActivityDetails(details: string | null): string | null {
  const parsed = parseDetails(details);
  if (!parsed) {
    return details && SECRET_KEY.test(details) ? null : details;
  }
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (SECRET_KEY.test(key)) {
      continue;
    }
    if (typeof value === "string" && SECRET_KEY.test(value)) {
      continue;
    }
    safe[key] = value;
  }
  return Object.keys(safe).length > 0 ? JSON.stringify(safe) : null;
}

export function activityTypeLabel({ t }: I18n, entityType: string): string {
  return lookUp(t.activity.types, entityType);
}

export function describeActivity(
  { t }: I18n,
  input: {
    actorName: string | null;
    action: string;
    entityType: string;
    details: string | null;
  },
): string {
  const text = t.activity;
  const actor =
    input.actorName?.trim() ||
    (SYSTEM_ACTIONS.has(input.action) ? text.systemActor : text.someone);
  const details = parseDetails(redactActivityDetails(input.details));
  const extras: string[] = [];

  if (typeof details?.email === "string") {
    extras.push(details.email);
  } else if (typeof details?.name === "string") {
    extras.push(details.name);
  }
  if (typeof details?.from === "string" && typeof details?.to === "string") {
    extras.push(
      fill(text.roleChange, {
        from: lookUp(text.roleNames, details.from),
        to: lookUp(text.roleNames, details.to),
      }),
    );
  }
  if (typeof details?.role === "string" && input.action === "user.create") {
    extras.push(fill(text.roleAs, { role: lookUp(text.roleNames, details.role) }));
  }
  if (typeof details?.inventoryNumber === "string") {
    extras.push(details.inventoryNumber);
  }
  if (typeof details?.type === "string" && input.entityType === "movement") {
    extras.push(lookUp(text.movementNames, details.type));
  }

  let action: string;
  if (Object.hasOwn(text.actions, input.action)) {
    action = text.actions[input.action as ActivityAction];
  } else if (input.entityType && !["user", "system"].includes(input.entityType)) {
    action = fill(text.unknownAction, {
      action: humanizeAction(input.action),
      type: lookUp(text.types, input.entityType),
    });
  } else {
    action = fill(text.unknownActionPlain, { action: humanizeAction(input.action) });
  }
  return extras.length > 0
    ? fill(text.sentenceWithDetails, { actor, action, details: extras.join(", ") })
    : fill(text.sentence, { actor, action });
}
