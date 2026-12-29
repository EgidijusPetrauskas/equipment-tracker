import "dotenv/config";
import { hashPassword, symmetricEncrypt } from "better-auth/crypto";
import { getBetterAuthSecret } from "../lib/env";
import mysql from "mysql2/promise";
import { getDatabaseUrl } from "../lib/env";

type MovementInput = {
  id: string;
  type: "receive" | "move" | "return" | "use" | "correction";
  itemId: string;
  quantity: number;
  fromLocationId: string | null;
  toLocationId: string | null;
  employeeId: string | null;
  effectiveAt: Date;
  recordedAt: Date;
  recordedBy: string;
  correctsMovementId: string | null;
  note: string | null;
};

function utc(iso: string) {
  return new Date(iso);
}

function applyMovement(
  balances: Map<string, number>,
  movement: MovementInput,
) {
  const key = (locationId: string) => `${movement.itemId}:${locationId}`;
  if (movement.fromLocationId) {
    const current = balances.get(key(movement.fromLocationId)) ?? 0;
    const next = current - movement.quantity;
    if (next < 0) {
      throw new Error(
        `Seed would make a negative balance for item ${movement.itemId} at ${movement.fromLocationId}`,
      );
    }
    balances.set(key(movement.fromLocationId), next);
  }
  if (movement.toLocationId) {
    const current = balances.get(key(movement.toLocationId)) ?? 0;
    balances.set(key(movement.toLocationId), current + movement.quantity);
  }
}

async function main() {
  const pool = mysql.createPool({
    uri: getDatabaseUrl(),
    timezone: "Z",
    connectionLimit: 2,
  });

  try {
    const [itemRows] = await pool.query<mysql.RowDataPacket[]>(
      "select id from items limit 1",
    );
    if (itemRows.length > 0) {
      throw new Error("Sample data is already loaded. db:seed will not overwrite existing items.");
    }

    const now = utc("2026-03-20T12:00:00.000Z");
    const managerId = "11111111-1111-4111-8111-111111111111";
    const accountantId = "22222222-2222-4222-8222-222222222222";
    const sampleAdminId = "33333333-3333-4333-8333-333333333333";
    const pendingId = "44444444-4444-4444-8444-444444444444";
    let warehouseId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const vilniusId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const kaunasId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const jonasId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const aisteId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    const hammerId = "10000000-0000-4000-8000-000000000001";
    const laserId = "10000000-0000-4000-8000-000000000002";
    const helmetId = "10000000-0000-4000-8000-000000000003";
    const cableId = "10000000-0000-4000-8000-000000000004";

    const managerHash = await hashPassword("sample-manager");
    const accountantHash = await hashPassword("sample-accountant");
    const sampleAdminHash = await hashPassword("sample-admin");
    const pendingHash = await hashPassword("sample-temp-pass");
    const sampleAdminTotpSecret = "local-admin-totp-secret-32chars!!";
    const encryptedAdminSecret = await symmetricEncrypt({
      key: getBetterAuthSecret(),
      data: sampleAdminTotpSecret,
    });
    const encryptedAdminBackupCodes = await symmetricEncrypt({
      key: getBetterAuthSecret(),
      data: JSON.stringify(["LOCAL-ADMIN-BACKUP"]),
    });

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      await connection.query(
        `insert into \`user\`
          (id, name, email, email_verified, created_at, updated_at, role, banned, two_factor_enabled, must_change_password)
         values
          (?, 'Ruta Manager', 'manager@example.local', 1, ?, ?, 'manager', 0, 0, 0),
          (?, 'Petras Accountant', 'accountant@example.local', 1, ?, ?, 'accountant', 0, 0, 0),
          (?, 'Sample Admin', 'admin@example.local', 1, ?, ?, 'admin', 0, 1, 0),
          (?, 'Pending User', 'pending@example.local', 1, ?, ?, 'manager', 0, 0, 1)`,
        [
          managerId, now, now,
          accountantId, now, now,
          sampleAdminId, now, now,
          pendingId, now, now,
        ],
      );
      await connection.query(
        `insert into account
          (id, account_id, provider_id, user_id, password, created_at, updated_at)
         values
          (?, ?, 'credential', ?, ?, ?, ?),
          (?, ?, 'credential', ?, ?, ?, ?),
          (?, ?, 'credential', ?, ?, ?, ?),
          (?, ?, 'credential', ?, ?, ?, ?)`,
        [
          "31111111-1111-4111-8111-111111111111",
          managerId,
          managerId,
          managerHash,
          now,
          now,
          "32222222-2222-4222-8222-222222222222",
          accountantId,
          accountantId,
          accountantHash,
          now,
          now,
          "33333333-3333-4333-8333-333333333333",
          sampleAdminId,
          sampleAdminId,
          sampleAdminHash,
          now,
          now,
          "34444444-4444-4444-8444-444444444444",
          pendingId,
          pendingId,
          pendingHash,
          now,
          now,
        ],
      );
      await connection.query(
        `insert into two_factor
          (id, secret, backup_codes, user_id, verified, failed_verification_count)
         values (?, ?, ?, ?, 1, 0)`,
        [
          "35555555-5555-4555-8555-555555555555",
          encryptedAdminSecret,
          encryptedAdminBackupCodes,
          sampleAdminId,
        ],
      );

      const [warehouseRows] = await connection.query<mysql.RowDataPacket[]>(
        "select id from locations where kind = 'warehouse' and archived = 0 limit 1",
      );
      if (warehouseRows[0]?.id) {
        warehouseId = String(warehouseRows[0].id);
        await connection.query(
          `update locations
           set name = 'Main warehouse', address = 'Sandeliu g. 4, Vilnius', updated_at = ?
           where id = ?`,
          [now, warehouseId],
        );
      } else {
        await connection.query(
          `insert into locations (id, kind, name, address, archived, created_at, updated_at)
           values (?, 'warehouse', 'Main warehouse', 'Sandeliu g. 4, Vilnius', 0, ?, ?)`,
          [warehouseId, now, now],
        );
      }
      await connection.query(
        `insert into locations (id, kind, name, address, archived, created_at, updated_at)
         values
          (?, 'site', 'Vilnius office renovation', 'Gedimino pr. 12, Vilnius', 0, ?, ?),
          (?, 'site', 'Kaunas fit-out', 'Laisves al. 20, Kaunas', 0, ?, ?)`,
        [vilniusId, now, now, kaunasId, now, now],
      );

      await connection.query(
        `insert into employees (id, name, phone, archived, created_at, updated_at)
         values
          (?, 'Jonas Petrauskas', '+37060000001', 0, ?, ?),
          (?, 'Aiste Kazlauskaite', '+37060000002', 0, ?, ?)`,
        [jonasId, now, now, aisteId, now, now],
      );

      await connection.query(
        `insert into items
          (id, kind, inventory_number, name, serial_number, unit, purchase_value, archived, created_at, updated_at)
         values
          (?, 'individual', 'EQ-1001', 'Bosch rotary hammer', 'GBH-220-19', 'pcs', 289.00, 0, ?, ?),
          (?, 'individual', 'EQ-1002', 'Hilti laser level', 'PM-40MG', 'pcs', 415.50, 0, ?, ?),
          (?, 'quantity', 'EQ-2001', 'Safety helmet', null, 'pcs', 18.00, 0, ?, ?),
          (?, 'quantity', 'EQ-2002', 'Power cable', null, 'm', 1.40, 0, ?, ?)`,
        [
          hammerId, now, now,
          laserId, now, now,
          helmetId, now, now,
          cableId, now, now,
        ],
      );

      const movements: MovementInput[] = [
        {
          id: "m0000001-0000-4000-8000-000000000001",
          type: "receive",
          itemId: helmetId,
          quantity: 40,
          fromLocationId: null,
          toLocationId: warehouseId,
          employeeId: null,
          effectiveAt: utc("2026-02-01T08:00:00.000Z"),
          recordedAt: utc("2026-02-01T08:05:00.000Z"),
          recordedBy: managerId,
          correctsMovementId: null,
          note: "Opening stock of helmets",
        },
        {
          id: "m0000001-0000-4000-8000-000000000002",
          type: "receive",
          itemId: cableId,
          quantity: 200,
          fromLocationId: null,
          toLocationId: warehouseId,
          employeeId: null,
          effectiveAt: utc("2026-02-01T08:10:00.000Z"),
          recordedAt: utc("2026-02-01T08:12:00.000Z"),
          recordedBy: managerId,
          correctsMovementId: null,
          note: "Opening stock of cable",
        },
        {
          id: "m0000001-0000-4000-8000-000000000003",
          type: "receive",
          itemId: hammerId,
          quantity: 1,
          fromLocationId: null,
          toLocationId: warehouseId,
          employeeId: null,
          effectiveAt: utc("2026-02-02T09:00:00.000Z"),
          recordedAt: utc("2026-02-02T09:01:00.000Z"),
          recordedBy: managerId,
          correctsMovementId: null,
          note: null,
        },
        {
          id: "m0000001-0000-4000-8000-000000000004",
          type: "receive",
          itemId: laserId,
          quantity: 1,
          fromLocationId: null,
          toLocationId: warehouseId,
          employeeId: null,
          effectiveAt: utc("2026-02-02T09:10:00.000Z"),
          recordedAt: utc("2026-02-02T09:11:00.000Z"),
          recordedBy: managerId,
          correctsMovementId: null,
          note: null,
        },
        {
          id: "m0000001-0000-4000-8000-000000000005",
          type: "move",
          itemId: cableId,
          quantity: 10,
          fromLocationId: warehouseId,
          toLocationId: vilniusId,
          employeeId: jonasId,
          effectiveAt: utc("2026-02-10T10:00:00.000Z"),
          recordedAt: utc("2026-03-01T15:00:00.000Z"),
          recordedBy: managerId,
          correctsMovementId: null,
          note: "Backdated move entered after later cable movements",
        },
        {
          id: "m0000001-0000-4000-8000-000000000006",
          type: "move",
          itemId: helmetId,
          quantity: 15,
          fromLocationId: warehouseId,
          toLocationId: vilniusId,
          employeeId: jonasId,
          effectiveAt: utc("2026-02-12T11:00:00.000Z"),
          recordedAt: utc("2026-02-12T11:02:00.000Z"),
          recordedBy: managerId,
          correctsMovementId: null,
          note: "Split quantity: 15 of 40 helmets sent to Vilnius",
        },
        {
          id: "m0000001-0000-4000-8000-000000000007",
          type: "move",
          itemId: hammerId,
          quantity: 1,
          fromLocationId: warehouseId,
          toLocationId: vilniusId,
          employeeId: jonasId,
          effectiveAt: utc("2026-02-12T11:10:00.000Z"),
          recordedAt: utc("2026-02-12T11:11:00.000Z"),
          recordedBy: managerId,
          correctsMovementId: null,
          note: null,
        },
        {
          id: "m0000001-0000-4000-8000-000000000008",
          type: "move",
          itemId: cableId,
          quantity: 50,
          fromLocationId: warehouseId,
          toLocationId: kaunasId,
          employeeId: aisteId,
          effectiveAt: utc("2026-02-20T09:30:00.000Z"),
          recordedAt: utc("2026-02-20T09:31:00.000Z"),
          recordedBy: managerId,
          correctsMovementId: null,
          note: null,
        },
        {
          id: "m0000001-0000-4000-8000-000000000009",
          type: "return",
          itemId: helmetId,
          quantity: 5,
          fromLocationId: vilniusId,
          toLocationId: warehouseId,
          employeeId: jonasId,
          effectiveAt: utc("2026-02-25T16:00:00.000Z"),
          recordedAt: utc("2026-02-25T16:04:00.000Z"),
          recordedBy: managerId,
          correctsMovementId: null,
          note: "Unused helmets returned",
        },
        {
          id: "m0000001-0000-4000-8000-000000000010",
          type: "use",
          itemId: cableId,
          quantity: 10,
          fromLocationId: kaunasId,
          toLocationId: null,
          employeeId: aisteId,
          effectiveAt: utc("2026-03-02T13:00:00.000Z"),
          recordedAt: utc("2026-03-02T13:06:00.000Z"),
          recordedBy: managerId,
          correctsMovementId: null,
          note: "Installed on site",
        },
        {
          id: "m0000001-0000-4000-8000-000000000011",
          type: "move",
          itemId: helmetId,
          quantity: 8,
          fromLocationId: warehouseId,
          toLocationId: kaunasId,
          employeeId: aisteId,
          effectiveAt: utc("2026-03-10T08:00:00.000Z"),
          recordedAt: utc("2026-03-10T08:02:00.000Z"),
          recordedBy: managerId,
          correctsMovementId: null,
          note: "Moved in error",
        },
        {
          id: "m0000001-0000-4000-8000-000000000012",
          type: "correction",
          itemId: helmetId,
          quantity: 8,
          fromLocationId: kaunasId,
          toLocationId: warehouseId,
          employeeId: aisteId,
          effectiveAt: utc("2026-03-10T08:00:00.000Z"),
          recordedAt: utc("2026-03-12T10:00:00.000Z"),
          recordedBy: managerId,
          correctsMovementId: "m0000001-0000-4000-8000-000000000011",
          note: "Correction reverses the mistaken Kaunas helmet move from its original date",
        },
      ];

      const balances = new Map<string, number>();
      const chronological = [...movements].sort((a, b) => {
        const byEffective = a.effectiveAt.getTime() - b.effectiveAt.getTime();
        if (byEffective !== 0) return byEffective;
        return a.recordedAt.getTime() - b.recordedAt.getTime();
      });
      for (const movement of chronological) {
        applyMovement(balances, movement);
      }

      for (const movement of movements) {
        await connection.query(
          `insert into movements
            (id, type, item_id, quantity, from_location_id, to_location_id, employee_id,
             effective_at, recorded_at, recorded_by, corrects_movement_id, note)
           values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            movement.id,
            movement.type,
            movement.itemId,
            movement.quantity,
            movement.fromLocationId,
            movement.toLocationId,
            movement.employeeId,
            movement.effectiveAt,
            movement.recordedAt,
            movement.recordedBy,
            movement.correctsMovementId,
            movement.note,
          ],
        );
      }

      await connection.query(
        `insert into activity_log
          (id, actor_user_id, action, entity_type, entity_id, details, created_at)
         values (?, ?, 'seed', 'system', null, ?, ?)`,
        [
          "99999999-9999-4999-8999-999999999999",
          managerId,
          JSON.stringify({ source: "db:seed" }),
          now,
        ],
      );

      await connection.commit();
      console.log("Sample data loaded.");
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
