// MySQL connection pool (server-only). UTC everywhere (schema: time_zone '+00:00').
// Pass an explicit pool into services in tests; application code uses getPool().
import mysql from "mysql2/promise";
import { DB_CONFIG } from "./env";

let pool: mysql.Pool | undefined;

export function createPool(): mysql.Pool {
  return mysql.createPool({
    ...DB_CONFIG,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    timezone: "+00:00",
    multipleStatements: false, // never; parameterized single statements only
    // Fail in 5s rather than hanging on the default 10s: an unreachable database is an environment
    // problem, and every extra second is a second the caller spends waiting for an answer that cannot
    // come. The DB of record admits connections only from its own host, so a developer machine hits
    // this constantly and `ETIMEDOUT` is the expected outcome there, not a code defect.
    connectTimeout: 5_000,
  });
}

export function getPool(): mysql.Pool {
  if (!pool) pool = createPool();
  return pool;
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = undefined;
  }
}
