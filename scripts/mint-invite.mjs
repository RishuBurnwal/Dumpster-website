// Console bootstrap: mint an invite for the FIRST staff member (or any email).
// Physical DB access == root trust; the audit row records actor NULL + via:console.
// Usage: node scripts/mint-invite.mjs ops-1@synthetic.local "Ops One" operations
// Prints the invite token + otpauth URI in DEV only (DEV_EXPOSE_TOKENS); in production
// the secret travels via the outbox email worker (T13) and nothing is printed.
import { getPool, closePool } from "../src/server/db.js";
import { inviteUser } from "../src/server/identity/service.js";

const [email, displayName, role] = process.argv.slice(2);
if (!email || !displayName || !["operations", "editor", "admin"].includes(role ?? "")) {
  console.error("usage: node scripts/mint-invite.mjs <email> <displayName> <operations|editor|admin>");
  process.exit(1);
}
const pool = getPool();
try {
  const out = await inviteUser(
    pool,
    { id: 0, role: "admin", reauthAt: new Date(), sessionId: 0 }, // console bootstrap
    { email, displayName, role },
    `console-${Date.now()}`,
    { ip: "console", requestId: `console-${Date.now()}` },
  );
  console.log(`invited: id=${out.id} status=${out.status} version=${out.version}`);
  if (out.devInvite) {
    console.log(`inviteToken: ${out.devInvite.token}`);
    console.log(`otpauthUri: ${out.devInvite.otpauthUri}`);
  } else {
    console.log("(production mode: invite travels via email worker; nothing printed)");
  }
} finally {
  await closePool();
}
