// T01 spike: prove Node -> MySQL connectivity + transactions against the app database.
// Read-only by default: version/identity/table list + a TEMPORARY-table transaction probe
// (session-scoped, vanishes on disconnect — zero footprint on user data).
// Secrets come from .env only. This script NEVER prints the password.
import fs from "node:fs";
import mysql from "mysql2/promise";

function loadEnv(path) {
  const out = {};
  for (const line of fs.readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith("#")) out[m[1]] = m[2];
  }
  return out;
}

const env = loadEnv(new URL("../.env", import.meta.url));
// Local override: .env.local (gitignored) wins over .env when present.
// .env keeps the remote/Cloudways target; .env.local points at local dev MySQL.
try {
  Object.assign(env, loadEnv(new URL("../.env.local", import.meta.url)));
  console.log("env: .env + .env.local (local override active)");
} catch {
  console.log("env: .env only");
}
const cfg = {
  host: env.DB_HOST,
  port: Number(env.DB_PORT || 3306),
  database: env.DB_NAME,
  user: env.DB_USER,
  password: env.DB_PASS,
  connectTimeout: 10000,
};

console.log(`target: ${cfg.user}@${cfg.host}:${cfg.port}/${cfg.database} (password: <REDACTED>)`);

let conn;
try {
  conn = await mysql.createConnection(cfg);
  const [[v]] = await conn.query(
    "SELECT VERSION() AS version, @@version_comment AS comment, CURRENT_USER() AS who, DATABASE() AS db"
  );
  console.log("version:", v.version);
  console.log("comment:", v.comment);
  console.log("user:", v.who, "| database:", v.db);

  const [tables] = await conn.query("SHOW TABLES");
  console.log(`tables in ${cfg.database}: ${tables.length}`);
  for (const t of tables.slice(0, 50)) console.log(" -", Object.values(t)[0]);
  if (tables.length > 50) console.log(` ... and ${tables.length - 50} more`);

  // Transaction probe: TEMPORARY table lives only in this session.
  await conn.beginTransaction();
  await conn.query("CREATE TEMPORARY TABLE spike_probe (id INT PRIMARY KEY, note VARCHAR(50))");
  await conn.query("INSERT INTO spike_probe VALUES (1, 't01-spike')");
  await conn.rollback();
  const [left] = await conn.query("SHOW TABLES LIKE 'spike_probe'");
  console.log("transaction probe: BEGIN+INSERT+ROLLBACK ok, temp table visible after rollback:", left.length === 0 ? "no (clean)" : "YES (dirty!)");
  console.log("SPIKE RESULT: CONNECT + QUERY + TRANSACTION OK");
} catch (err) {
  console.error("SPIKE RESULT: CONNECT FAILED");
  console.error("code:", err.code || "(none)", "| errno:", err.errno ?? "(none)", "| message:", err.message);
  process.exitCode = 2;
} finally {
  await conn?.end().catch(() => {});
}
