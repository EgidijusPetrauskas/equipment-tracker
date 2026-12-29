const SECRET_KEY = /pass(word)?|secret|token|backup|totp|hash|cookie/i;

const ACTION_SENTENCES: Record<string, string> = {
  "user.create": "added a user",
  "user.role": "changed a user's role",
  "user.disable": "disabled a user",
  "user.enable": "enabled a user",
  "user.reset_password": "reset a user's password",
  "user.reset_2fa": "reset a user's authenticator",
  "admin.create": "created the first admin",
  "admin.2fa_recovery": "reset an admin authenticator from hosting recovery",
  seed: "loaded sample data",
  "equipment.create": "added equipment",
  "equipment.update": "edited equipment",
  "equipment.archive": "archived equipment",
  "equipment.restore": "restored equipment",
  "equipment.delete": "deleted equipment",
  "equipment.receive": "received equipment",
  "item.create": "added equipment",
  "item.update": "edited equipment",
  "item.archive": "archived equipment",
  "site.create": "added a site",
  "site.update": "edited a site",
  "site.archive": "archived a site",
  "site.restore": "restored a site",
  "site.delete": "deleted a site",
  "location.create": "added a site",
  "location.update": "edited a site",
  "location.archive": "archived a site",
  "employee.create": "added an employee",
  "employee.update": "edited an employee",
  "employee.archive": "archived an employee",
  "employee.restore": "restored an employee",
  "employee.delete": "deleted an employee",
  "movement.record": "recorded a movement",
  "movement.receive": "recorded a receipt",
  "movement.move": "recorded a move",
  "movement.return": "recorded a return",
  "movement.use": "recorded a use",
  "movement.repair": "recorded a repair",
  "movement.repair_done": "recorded a return from repair",
  "movement.correct": "recorded a correction",
  "movement.correction": "recorded a correction",
};

function humanizeAction(action: string): string {
  return action.replaceAll(/[._-]+/g, " ").trim() || "made a change";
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

export function describeActivity(input: {
  actorName: string | null;
  action: string;
  entityType: string;
  details: string | null;
}): string {
  const actor = input.actorName?.trim() || "Someone";
  const known = ACTION_SENTENCES[input.action];
  const verb = known ?? humanizeAction(input.action);
  const details = parseDetails(redactActivityDetails(input.details));
  const extras: string[] = [];

  if (typeof details?.email === "string") {
    extras.push(details.email);
  } else if (typeof details?.name === "string") {
    extras.push(details.name);
  }
  if (typeof details?.from === "string" && typeof details?.to === "string") {
    extras.push(`${details.from} to ${details.to}`);
  }
  if (typeof details?.role === "string" && input.action === "user.create") {
    extras.push(`as ${details.role}`);
  }
  if (typeof details?.inventoryNumber === "string") {
    extras.push(details.inventoryNumber);
  }
  if (typeof details?.type === "string" && input.entityType === "movement") {
    extras.push(details.type);
  }

  const entity =
    input.entityType && input.entityType !== "user" && input.entityType !== "system"
      ? ` (${input.entityType})`
      : "";
  const extra = extras.length > 0 ? `: ${extras.join(", ")}` : "";
  return `${actor} ${verb}${entity}${extra}.`;
}

export const ACTIVITY_TYPE_FILTERS = [
  { value: "all", label: "All types" },
  { value: "user", label: "Users and roles" },
  { value: "item", label: "Equipment" },
  { value: "equipment", label: "Equipment" },
  { value: "location", label: "Sites" },
  { value: "site", label: "Sites" },
  { value: "employee", label: "Employees" },
  { value: "movement", label: "Movements" },
  { value: "system", label: "System" },
] as const;
