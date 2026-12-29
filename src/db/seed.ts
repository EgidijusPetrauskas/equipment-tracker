import "dotenv/config";
import { hashPassword, symmetricEncrypt } from "better-auth/crypto";
import mysql from "mysql2/promise";
import { getBetterAuthSecret, getDatabaseUrl } from "../lib/env";
import { replayLedger } from "../lib/ledger";
import { replayRepairs } from "../lib/repairs";

type SampleMovement = {
  id: string;
  type: "receive" | "move" | "return" | "use" | "repair" | "repair_done" | "correction";
  itemId: string | null;
  movedEmployeeId: string | null;
  fromLocationId: string | null;
  toLocationId: string | null;
  employeeId: string | null;
  effectiveAt: Date;
  recordedAt: Date;
  correctsMovementId: string | null;
  note: string | null;
};

function utc(iso: string) {
  return new Date(iso);
}

function minutesAfter(date: Date, minutes: number) {
  return new Date(date.getTime() + minutes * 60_000);
}

/** The sample must follow the same rule as the app: each movement starts where the last one ended. */
function assertSampleHolds(movements: SampleMovement[]) {
  const subjectOf = (row: SampleMovement) => row.itemId ?? row.movedEmployeeId;
  for (const subjectId of new Set(movements.map(subjectOf))) {
    const events = movements.filter((row) => subjectOf(row) === subjectId);
    if (replayLedger(events).failure) {
      throw new Error(`The sample movements of ${subjectId} do not fit together.`);
    }
    if (events.some((row) => row.itemId) && replayRepairs(events).failure) {
      throw new Error(`The sample repairs of ${subjectId} do not fit together.`);
    }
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
    const mantasId = "ffffffff-ffff-4fff-8fff-ffffffffffff";
    const hammerId = "10000000-0000-4000-8000-000000000001";
    const laserId = "10000000-0000-4000-8000-000000000002";
    const grinderId = "10000000-0000-4000-8000-000000000003";
    const vacuumId = "10000000-0000-4000-8000-000000000004";
    const ladderId = "10000000-0000-4000-8000-000000000005";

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
          (?, 'Rūta Vadovė', 'manager@example.local', 1, ?, ?, 'manager', 0, 0, 0),
          (?, 'Petras Buhalteris', 'accountant@example.local', 1, ?, ?, 'accountant', 0, 0, 0),
          (?, 'Pavyzdinis administratorius', 'admin@example.local', 1, ?, ?, 'admin', 0, 1, 0),
          (?, 'Naujas naudotojas', 'pending@example.local', 1, ?, ?, 'manager', 0, 0, 1)`,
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
           set name = 'Pagrindinis sandėlis', address = 'Sandėlių g. 4, Vilnius', updated_at = ?
           where id = ?`,
          [now, warehouseId],
        );
      } else {
        await connection.query(
          `insert into locations (id, kind, name, address, archived, created_at, updated_at)
           values (?, 'warehouse', 'Pagrindinis sandėlis', 'Sandėlių g. 4, Vilnius', 0, ?, ?)`,
          [warehouseId, now, now],
        );
      }
      await connection.query(
        `insert into locations (id, kind, name, address, archived, created_at, updated_at)
         values
          (?, 'site', 'Vilniaus biuro remontas', 'Gedimino pr. 12, Vilnius', 0, ?, ?),
          (?, 'site', 'Kauno parduotuvės įrengimas', 'Laisvės al. 20, Kaunas', 0, ?, ?)`,
        [vilniusId, now, now, kaunasId, now, now],
      );

      await connection.query(
        `insert into employees (id, name, phone, archived, created_at, updated_at)
         values
          (?, 'Jonas Petrauskas', '+37060000001', 0, ?, ?),
          (?, 'Aistė Kazlauskaitė', '+37060000002', 0, ?, ?),
          (?, 'Mantas Žukauskas', '+37060000003', 0, ?, ?)`,
        [jonasId, now, now, aisteId, now, now, mantasId, now, now],
      );

      await connection.query(
        `insert into items
          (id, inventory_number, name, serial_number, purchase_value, archived, created_at, updated_at)
         values
          (?, 'EQ-1001', 'Bosch perforatorius', 'GBH-220-19', 289.00, 0, ?, ?),
          (?, 'EQ-1002', 'Hilti lazerinis nivelyras', 'PM-40MG', 415.50, 0, ?, ?),
          (?, 'EQ-1003', 'Makita kampinis šlifuoklis', 'GA5030-77', 96.00, 0, ?, ?),
          (?, 'EQ-1004', 'Kärcher statybinis siurblys', 'WD6-3312', 179.00, 0, ?, ?),
          (?, 'EQ-1005', 'Aliuminės kopėčios 3 m', null, 120.00, 0, ?, ?)`,
        [
          hammerId, now, now,
          laserId, now, now,
          grinderId, now, now,
          vacuumId, now, now,
          ladderId, now, now,
        ],
      );

      const movements: SampleMovement[] = [];
      const add = (
        type: SampleMovement["type"],
        subject: { item: string } | { employee: string },
        from: string | null,
        to: string | null,
        effectiveAt: string,
        extra: Partial<SampleMovement> = {},
      ) => {
        const happened = utc(effectiveAt);
        const id = `m0000001-0000-4000-8000-${String(movements.length + 1).padStart(12, "0")}`;
        movements.push({
          id,
          type,
          itemId: "item" in subject ? subject.item : null,
          movedEmployeeId: "employee" in subject ? subject.employee : null,
          fromLocationId: from,
          toLocationId: to,
          employeeId: null,
          effectiveAt: happened,
          recordedAt: minutesAfter(happened, 2),
          correctsMovementId: null,
          note: null,
          ...extra,
        });
        return id;
      };

      add("receive", { employee: jonasId }, null, vilniusId, "2026-02-01T06:00:00.000Z");
      add("receive", { employee: aisteId }, null, kaunasId, "2026-02-01T06:10:00.000Z");
      add("receive", { employee: mantasId }, null, warehouseId, "2026-02-01T06:20:00.000Z");

      for (const [index, item] of [hammerId, laserId, grinderId, ladderId].entries()) {
        add("receive", { item }, null, warehouseId, `2026-02-02T09:0${index}:00.000Z`);
      }
      add("receive", { item: vacuumId }, null, kaunasId, "2026-02-03T08:00:00.000Z");

      add("move", { item: grinderId }, warehouseId, vilniusId, "2026-02-10T10:00:00.000Z", {
        employeeId: jonasId,
        recordedAt: utc("2026-02-20T15:00:00.000Z"),
        note: "Įrašyta po dešimties dienų",
      });
      add("move", { item: hammerId }, warehouseId, vilniusId, "2026-02-12T11:10:00.000Z", {
        employeeId: jonasId,
      });
      add("move", { item: laserId }, warehouseId, kaunasId, "2026-02-20T09:30:00.000Z", {
        employeeId: aisteId,
      });
      add("move", { item: ladderId }, warehouseId, kaunasId, "2026-02-20T09:35:00.000Z");
      add("return", { item: grinderId }, vilniusId, warehouseId, "2026-02-25T16:00:00.000Z");
      add("repair", { item: ladderId }, kaunasId, kaunasId, "2026-02-28T10:00:00.000Z", {
        note: "Išklibusi pakopa",
      });
      add("repair_done", { item: ladderId }, kaunasId, kaunasId, "2026-03-04T09:00:00.000Z");
      add("repair", { item: vacuumId }, kaunasId, kaunasId, "2026-03-02T13:00:00.000Z", {
        note: "Varikliui reikia techninės priežiūros",
      });
      add("move", { employee: aisteId }, kaunasId, vilniusId, "2026-03-05T06:00:00.000Z", {
        note: "Lazerinis nivelyras liko Kaune",
      });
      const mistaken = add(
        "move",
        { employee: mantasId },
        warehouseId,
        kaunasId,
        "2026-03-10T08:00:00.000Z",
        { note: "Ne tas darbuotojas" },
      );
      add("correction", { employee: mantasId }, kaunasId, warehouseId, "2026-03-10T08:00:00.000Z", {
        recordedAt: utc("2026-03-12T10:00:00.000Z"),
        correctsMovementId: mistaken,
        note: "Mantas liko sandėlyje",
      });

      assertSampleHolds(movements);
      for (const movement of movements) {
        await connection.query(
          `insert into movements
            (id, type, item_id, moved_employee_id, from_location_id, to_location_id, employee_id,
             effective_at, recorded_at, recorded_by, corrects_movement_id, note)
           values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            movement.id,
            movement.type,
            movement.itemId,
            movement.movedEmployeeId,
            movement.fromLocationId,
            movement.toLocationId,
            movement.employeeId,
            movement.effectiveAt,
            movement.recordedAt,
            managerId,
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
