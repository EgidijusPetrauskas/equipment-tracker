import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  datetime,
  decimal,
  foreignKey,
  index,
  int,
  mysqlEnum,
  mysqlTable,
  text,
  tinyint,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";
import { DEFAULT_LOCALE, LOCALES } from "../i18n/locale";

const utcDateTime = (name: string) =>
  datetime(name, { fsp: 3, mode: "date" });

export const user = mysqlTable(
  "user",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    name: varchar("name", { length: 255 }).notNull(),
    email: varchar("email", { length: 255 }).notNull(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    createdAt: utcDateTime("created_at").notNull(),
    updatedAt: utcDateTime("updated_at").notNull(),
    role: varchar("role", { length: 32 }).notNull().default("manager"),
    banned: boolean("banned").notNull().default(false),
    banReason: text("ban_reason"),
    banExpires: utcDateTime("ban_expires"),
    twoFactorEnabled: boolean("two_factor_enabled").notNull().default(false),
    mustChangePassword: boolean("must_change_password").notNull().default(false),
    lastLoginAt: utcDateTime("last_login_at"),
    language: mysqlEnum("language", LOCALES).notNull().default(DEFAULT_LOCALE),
  },
  (table) => [
    uniqueIndex("user_email_uidx").on(table.email),
    index("user_role_idx").on(table.role),
    check(
      "user_role_allowed",
      sql`${table.role} in ('admin', 'manager', 'accountant')`,
    ),
  ],
);

export const session = mysqlTable(
  "session",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    expiresAt: utcDateTime("expires_at").notNull(),
    token: varchar("token", { length: 255 }).notNull(),
    createdAt: utcDateTime("created_at").notNull(),
    updatedAt: utcDateTime("updated_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    impersonatedBy: varchar("impersonated_by", { length: 36 }),
  },
  (table) => [
    uniqueIndex("session_token_uidx").on(table.token),
    index("session_user_id_idx").on(table.userId),
    index("session_expires_at_idx").on(table.expiresAt),
  ],
);

export const account = mysqlTable(
  "account",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    accountId: varchar("account_id", { length: 255 }).notNull(),
    providerId: varchar("provider_id", { length: 255 }).notNull(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: utcDateTime("access_token_expires_at"),
    refreshTokenExpiresAt: utcDateTime("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: utcDateTime("created_at").notNull(),
    updatedAt: utcDateTime("updated_at").notNull(),
  },
  (table) => [
    index("account_user_id_idx").on(table.userId),
    uniqueIndex("account_provider_account_uidx").on(
      table.providerId,
      table.accountId,
    ),
  ],
);

export const verification = mysqlTable(
  "verification",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    identifier: varchar("identifier", { length: 255 }).notNull(),
    value: text("value").notNull(),
    expiresAt: utcDateTime("expires_at").notNull(),
    createdAt: utcDateTime("created_at").notNull(),
    updatedAt: utcDateTime("updated_at").notNull(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

export const twoFactor = mysqlTable(
  "two_factor",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    secret: varchar("secret", { length: 255 }).notNull(),
    backupCodes: text("backup_codes").notNull(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    verified: boolean("verified").notNull().default(true),
    failedVerificationCount: int("failed_verification_count").notNull().default(0),
    lockedUntil: utcDateTime("locked_until"),
  },
  (table) => [
    index("two_factor_secret_idx").on(table.secret),
    index("two_factor_user_id_idx").on(table.userId),
  ],
);

export const rateLimit = mysqlTable(
  "rate_limit",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    key: varchar("key", { length: 255 }).notNull(),
    count: int("count").notNull(),
    lastRequest: bigint("last_request", { mode: "number" }).notNull(),
  },
  (table) => [uniqueIndex("rate_limit_key_uidx").on(table.key)],
);

export const locations = mysqlTable(
  "locations",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    kind: mysqlEnum("kind", ["warehouse", "site"]).notNull(),
    name: varchar("name", { length: 255 }).notNull(),
    address: varchar("address", { length: 500 }),
    archived: boolean("archived").notNull().default(false),
    warehouseSlot: tinyint("warehouse_slot").generatedAlwaysAs(
      sql`if(\`kind\` = 'warehouse' and \`archived\` = 0, 1, NULL)`,
      { mode: "stored" },
    ),
    createdAt: utcDateTime("created_at").notNull(),
    updatedAt: utcDateTime("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("locations_name_uidx").on(table.name),
    uniqueIndex("locations_one_active_warehouse_uidx").on(table.warehouseSlot),
    index("locations_kind_archived_idx").on(table.kind, table.archived),
  ],
);

export const employees = mysqlTable(
  "employees",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    name: varchar("name", { length: 255 }).notNull(),
    phone: varchar("phone", { length: 64 }),
    archived: boolean("archived").notNull().default(false),
    createdAt: utcDateTime("created_at").notNull(),
    updatedAt: utcDateTime("updated_at").notNull(),
  },
  (table) => [
    index("employees_name_idx").on(table.name),
    index("employees_archived_idx").on(table.archived),
  ],
);

export const items = mysqlTable(
  "items",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    inventoryNumber: varchar("inventory_number", { length: 64 }).notNull(),
    name: varchar("name", { length: 255 }).notNull(),
    serialNumber: varchar("serial_number", { length: 128 }),
    purchaseValue: decimal("purchase_value", { precision: 12, scale: 2 }),
    archived: boolean("archived").notNull().default(false),
    createdAt: utcDateTime("created_at").notNull(),
    updatedAt: utcDateTime("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("items_inventory_number_uidx").on(table.inventoryNumber),
    index("items_archived_idx").on(table.archived),
    index("items_name_idx").on(table.name),
    check(
      "items_purchase_value_non_negative",
      sql`${table.purchaseValue} is null or ${table.purchaseValue} >= 0`,
    ),
  ],
);

/**
 * One row moves one subject: an item (`itemId`) or an employee (`movedEmployeeId`), never both.
 * `employeeId` is only for items. It is the person who has the item after the movement.
 */
export const movements = mysqlTable(
  "movements",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    type: mysqlEnum("type", [
      "receive",
      "move",
      "return",
      "use",
      "repair",
      "repair_done",
      "correction",
    ]).notNull(),
    itemId: varchar("item_id", { length: 36 }).references(() => items.id, {
      onDelete: "restrict",
    }),
    movedEmployeeId: varchar("moved_employee_id", { length: 36 }),
    fromLocationId: varchar("from_location_id", { length: 36 }).references(
      () => locations.id,
      { onDelete: "restrict" },
    ),
    toLocationId: varchar("to_location_id", { length: 36 }).references(
      () => locations.id,
      { onDelete: "restrict" },
    ),
    employeeId: varchar("employee_id", { length: 36 }).references(
      () => employees.id,
      { onDelete: "restrict" },
    ),
    effectiveAt: utcDateTime("effective_at").notNull(),
    recordedAt: utcDateTime("recorded_at").notNull(),
    recordedBy: varchar("recorded_by", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    correctsMovementId: varchar("corrects_movement_id", { length: 36 }),
    note: text("note"),
  },
  (table) => [
    index("movements_item_effective_idx").on(table.itemId, table.effectiveAt),
    index("movements_item_ledger_idx").on(
      table.itemId,
      table.effectiveAt,
      table.recordedAt,
      table.id,
    ),
    index("movements_moved_employee_ledger_idx").on(
      table.movedEmployeeId,
      table.effectiveAt,
      table.recordedAt,
      table.id,
    ),
    index("movements_effective_at_idx").on(table.effectiveAt),
    index("movements_period_order_idx").on(
      table.effectiveAt,
      table.recordedAt,
      table.id,
    ),
    index("movements_recorded_at_idx").on(table.recordedAt),
    index("movements_from_location_idx").on(table.fromLocationId),
    index("movements_to_location_idx").on(table.toLocationId),
    index("movements_employee_idx").on(table.employeeId),
    uniqueIndex("movements_one_correction_uidx").on(table.correctsMovementId),
    index("movements_type_effective_idx").on(table.type, table.effectiveAt),
    foreignKey({
      name: "movements_corrects_movement_id_movements_id_fk",
      columns: [table.correctsMovementId],
      foreignColumns: [table.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "movements_moved_employee_id_employees_id_fk",
      columns: [table.movedEmployeeId],
      foreignColumns: [employees.id],
    }).onDelete("restrict"),
    check(
      "movements_one_subject",
      sql`(${table.itemId} is null) <> (${table.movedEmployeeId} is null)`,
    ),
    check(
      "movements_holder_only_for_items",
      sql`${table.movedEmployeeId} is null or ${table.employeeId} is null`,
    ),
    check(
      "movements_receive_from_empty",
      sql`${table.type} <> 'receive' or ${table.fromLocationId} is null`,
    ),
    check(
      "movements_use_to_empty",
      sql`${table.type} <> 'use' or ${table.toLocationId} is null`,
    ),
    check(
      "movements_repair_stays_put",
      sql`${table.type} not in ('repair', 'repair_done') or (${table.itemId} is not null and ${table.fromLocationId} is not null and ${table.toLocationId} = ${table.fromLocationId})`,
    ),
    check(
      "movements_correction_has_original",
      sql`${table.type} <> 'correction' or ${table.correctsMovementId} is not null`,
    ),
    check(
      "movements_non_correction_has_no_original",
      sql`${table.type} = 'correction' or ${table.correctsMovementId} is null`,
    ),
  ],
);

export const movementSubmissions = mysqlTable(
  "movement_submissions",
  {
    requestId: varchar("request_id", { length: 36 }).primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    movementId: varchar("movement_id", { length: 36 }),
    createdAt: utcDateTime("created_at").notNull(),
  },
  (table) => [index("movement_submissions_user_id_idx").on(table.userId)],
);

export const activityLog = mysqlTable(
  "activity_log",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    actorUserId: varchar("actor_user_id", { length: 36 }).references(
      () => user.id,
      { onDelete: "set null" },
    ),
    action: varchar("action", { length: 64 }).notNull(),
    entityType: varchar("entity_type", { length: 64 }).notNull(),
    entityId: varchar("entity_id", { length: 36 }),
    details: text("details"),
    createdAt: utcDateTime("created_at").notNull(),
  },
  (table) => [
    index("activity_log_created_at_idx").on(table.createdAt),
    index("activity_log_actor_idx").on(table.actorUserId),
    index("activity_log_entity_idx").on(table.entityType, table.entityId),
  ],
);

export const schema = {
  user,
  session,
  account,
  verification,
  twoFactor,
  rateLimit,
  locations,
  employees,
  items,
  movements,
  movementSubmissions,
  activityLog,
};
