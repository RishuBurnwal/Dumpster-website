// Vitest bootstrap: test-only environment. Runs BEFORE any src/server import
// (env.ts throws without these). The master key below is a throwaway TEST key —
// committed on purpose, never valid outside this suite (prod requires its own).
import fs from "node:fs";

const testKey = "9".repeat(64); // TEST ONLY — see header
process.env["APP_MASTER_KEY"] = testKey;
process.env["APP_ENV"] = "test";
process.env["DEV_EXPOSE_TOKENS"] = "true";

// DB: local test database. Prefer .env.local values for host/port/user/pass,
// but ALWAYS override the database name so tests can never touch dev data.
function loadEnvFile(path: string): void {
  if (!fs.existsSync(path)) return;
  for (const line of fs.readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith("#") && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2];
    }
  }
}
loadEnvFile(".env.local");
loadEnvFile(".env");
process.env["DB_NAME"] = "dumpster_platform_test";
