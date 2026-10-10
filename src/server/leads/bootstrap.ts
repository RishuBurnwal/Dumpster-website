// First-administrator bootstrap (server-only).
//
// The panel is useless without an account to open it with, and a password hash can only be produced
// by the running server (argon2 is a native binding, so no SQL migration can compute one).
//
// The guard is the point: this runs ONLY while the system has no active administrator. Once one
// exists the endpoint refuses, so it cannot be used later to mint a second way in.
import type { PoolLike } from "../identity/service";
import { hashPassword } from "../crypto";

export type BootstrapResult =
  | { created: true; email: string; password: string }
  | { created: false; reason: "already_provisioned" };

/** How many active administrators exist right now. */
async function activeAdminCount(db: PoolLike): Promise<number> {
  const [rows] = (await db.query(
    "SELECT COUNT(*) AS n FROM staff_users WHERE role = 'admin' AND status = 'active'",
  )) as [{ n: number }[], unknown];
  return Number(rows[0]?.n ?? 0);
}

/**
 * Create the first administrator when none exists, and never afterwards.
 *
 * The password is a well-known default, which is acceptable exactly once, on a system nobody can
 * reach yet. It is long enough to satisfy `checkPasswordPolicy` (15 characters), so the account can
 * immediately change it to something only its owner knows -- a shorter default would be rejected by
 * the very policy the panel enforces, leaving the administrator unable to set a real password.
 */
export async function bootstrapAdmin(db: PoolLike): Promise<BootstrapResult> {
  if ((await activeAdminCount(db)) > 0) {
    return { created: false, reason: "already_provisioned" };
  }

  const email = "admin@yardrelay.local";
  const password = "change-this-admin-password";
  const hash = await hashPassword(password);

  // `mfa_secret_ciphertext` stays NULL on purpose: this account has no authenticator enrolled, so the
  // session logic treats it as MFA-exempt. Enrolling one later automatically re-enables the demand.
  await db.query(
    `INSERT INTO staff_users (email, username, display_name, role, status, password_hash)
     VALUES (?, 'admin', ?, 'admin', 'active', ?)
     ON DUPLICATE KEY UPDATE
       username     = COALESCE(username, 'admin'),
       display_name = VALUES(display_name),
       role         = VALUES(role),
       status       = 'active',
       password_hash = VALUES(password_hash),
       version      = version + 1`,
    [email, "Administrator", hash],
  );

  return { created: true, email, password };
}
