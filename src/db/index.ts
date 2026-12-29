import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { getDatabaseUrl } from "@/lib/env";
import { schema } from "./schema";

const globalForDb = globalThis as unknown as {
  equipmentTrackerPool?: mysql.Pool;
  equipmentTrackerDb?: ReturnType<typeof createDb>;
};

function createPool() {
  return mysql.createPool({
    uri: getDatabaseUrl(),
    timezone: "Z",
    connectionLimit: 5,
    waitForConnections: true,
    enableKeepAlive: true,
  });
}

export function getPool() {
  if (!globalForDb.equipmentTrackerPool) {
    globalForDb.equipmentTrackerPool = createPool();
  }
  return globalForDb.equipmentTrackerPool;
}

function createDb() {
  return drizzle({
    client: getPool(),
    schema,
    mode: "default",
  });
}

export function getDb() {
  if (!globalForDb.equipmentTrackerDb) {
    globalForDb.equipmentTrackerDb = createDb();
  }
  return globalForDb.equipmentTrackerDb;
}

export const db = new Proxy({} as ReturnType<typeof createDb>, {
  get(_target, property, receiver) {
    return Reflect.get(getDb(), property, receiver);
  },
});

export type Database = ReturnType<typeof createDb>;
