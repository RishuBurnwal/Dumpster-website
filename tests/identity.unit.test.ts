// Pure-logic identity tests: no database, no network.
import { describe, expect, it } from "vitest";
import { generate } from "otplib";
import { APP_MASTER_KEY } from "../src/server/env";
import {
  checkPasswordPolicy,
  checkTotp,
  consumeRecoveryCode,
  decryptEnvelope,
  encryptEnvelope,
  genRecoveryCodes,
  hashPassword,
  hashRecoveryCodes,
  mfaUri,
  newMfaSecret,
  normalizeEmail,
  verifyPassword,
} from "../src/server/crypto";
import { csrfToken, verifyCsrf } from "../src/server/http";
import { can, permissionsFor, staffTransitionAllowed } from "../src/server/identity/permissions";

describe("RBAC matrix (SOP fixed roles)", () => {
  it("admin can do everything, incl. sensitive groups", () => {
    for (const p of permissionsFor("admin")) expect(can("admin", p)).toBe(true);
    expect(can("admin", "user.revoke")).toBe(true);
    expect(can("admin", "handoff.release")).toBe(true);
  });
  it("operations: leads + handoff prep + quotes + non-privacy triage; nothing else", () => {
    expect(can("operations", "lead.read")).toBe(true);
    expect(can("operations", "lead.update")).toBe(true);
    expect(can("operations", "handoff.prepare")).toBe(true);
    expect(can("operations", "quote.create")).toBe(true);
    expect(can("operations", "inquiry.triage")).toBe(true);
    expect(can("operations", "handoff.release")).toBe(false);
    expect(can("operations", "user.invite")).toBe(false);
    expect(can("operations", "inquiry.privacy")).toBe(false);
    expect(can("operations", "export.request")).toBe(false);
  });
  it("editor: drafts only; no leads, no publish, no contact-adjacent rights", () => {
    expect(can("editor", "content.write")).toBe(true);
    expect(can("editor", "import.stage")).toBe(true);
    expect(can("editor", "lead.read")).toBe(false);
    expect(can("editor", "content.publish")).toBe(false);
    expect(can("editor", "inquiry.read")).toBe(false);
  });
});

describe("staff lifecycle transitions (SOP T6R7)", () => {
  it("allows invited→active→disabled→active only", () => {
    expect(staffTransitionAllowed("invited", "active")).toBe(true);
    expect(staffTransitionAllowed("active", "disabled")).toBe(true);
    expect(staffTransitionAllowed("disabled", "active")).toBe(true);
    expect(staffTransitionAllowed("invited", "disabled")).toBe(false);
    expect(staffTransitionAllowed("active", "invited")).toBe(false);
    expect(staffTransitionAllowed("disabled", "disabled")).toBe(false);
  });
});

describe("V03 password policy", () => {
  it("enforces 15–128 unicode-aware length, never trims", async () => {
    expect(checkPasswordPolicy("short-pass-123")).not.toBeNull(); // 14 chars
    expect(checkPasswordPolicy("exactly-fifteen!")).toBeNull(); // 16 chars
    expect(checkPasswordPolicy("a".repeat(129))).not.toBeNull();
    expect(checkPasswordPolicy("  padded-passphrase-ok  ")).toBeNull(); // spaces kept, counted
    expect(checkPasswordPolicy("password123")).not.toBeNull(); // common
    const h = await hashPassword("a-very-long-test-passphrase-01");
    expect(await verifyPassword(h, "a-very-long-test-passphrase-01")).toBe(true);
    expect(await verifyPassword(h, "a-very-long-test-passphrase-02")).toBe(false);
  });
});

describe("email normalization", () => {
  it("lowercases domain only, caps at 254", () => {
    expect(normalizeEmail("Staff@Example.TEST")).toBe("Staff@example.test");
    expect(normalizeEmail("no-at-sign")).toBeNull();
    expect(normalizeEmail(`a@${"b".repeat(250)}.co`)).toBeNull();
  });
});

describe("CSRF HMAC binding", () => {
  it("verifies only for its own session id", () => {
    const t = csrfToken("abc123");
    expect(verifyCsrf(t, "abc123")).toBe(true);
    expect(verifyCsrf(t, "other")).toBe(false);
    expect(verifyCsrf("", "abc123")).toBe(false);
  });
});

describe("envelopes", () => {
  it("round-trips and rejects tampering", () => {
    expect(APP_MASTER_KEY.length).toBe(32);
    const ct = encryptEnvelope("test-purpose", { secret: "s3cr3t" });
    expect(decryptEnvelope<{ secret: string }>("test-purpose", ct)).toEqual({ secret: "s3cr3t" });
    const parsed = JSON.parse(ct.toString("utf8")) as { ct: string };
    const first = parsed.ct.slice(0, 1);
    parsed.ct = (first === "A" ? "B" : "A") + parsed.ct.slice(1); // flip high bits of byte 0
    expect(() => decryptEnvelope("test-purpose", Buffer.from(JSON.stringify(parsed), "utf8"))).toThrow();
    expect(() => decryptEnvelope("wrong-purpose", ct)).toThrow();
  });
});

describe("TOTP + recovery codes", () => {
  it("accepts current code ±skew, rejects wrong codes; recovery is single-use", async () => {
    const secret = newMfaSecret();
    expect(mfaUri("a@t.t", secret)).toContain("otpauth://totp/");
    const code = await generate({ secret });
    expect(await checkTotp(code, secret)).toBe(true);
    expect(await checkTotp("000000", secret)).toBe(false);
    const codes = genRecoveryCodes(4);
    const hashes = await hashRecoveryCodes(codes);
    const rest = await consumeRecoveryCode(hashes, codes[1] as string);
    expect(rest).not.toBeNull();
    expect(JSON.parse(rest as string)).toHaveLength(3);
    expect(await consumeRecoveryCode(rest, codes[1] as string)).toBeNull(); // consumed
  });
});
