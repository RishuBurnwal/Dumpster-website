-- CUSTOMER ACCOUNTS + ADDRESSES, migration 002, 2026-09-27.
-- Additive only: three NEW tables. No ALTER, no DROP, nothing existing is touched.
--
-- Owner decision (2026-09-27): customer accounts are OPTIONAL -- the guest quote-request flow is
-- unchanged and still needs no account. This migration only adds the storage for customers who do
-- choose to register.
--
-- Conventions copied from 001_baseline.sql so both engines behave the same:
--   * utf8mb4 / utf8mb4_unicode_ci (NOT 0900_ai_ci -- deploy engine is MariaDB 10.11, see BUG-009)
--   * DATETIME(6) timestamps, INT UNSIGNED `version` for optimistic concurrency
--   * opaque sessions stored as BINARY(32) sha256 hashes, never plaintext tokens (mirrors staff_sessions)
--   * CHECK constraints named ck_*, unique keys named uq_*, indexes ix_*
SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- ---------------------------------------------------------------------------
-- Customer accounts. Separate from `staff_users` on purpose: staff are internal
-- operators with roles and MFA; customers are external and have none of that.
-- Keeping them in one table would let a customer row be mistaken for an operator.
-- ---------------------------------------------------------------------------
CREATE TABLE `customers` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `email` VARCHAR(254) NOT NULL,
  `display_name` VARCHAR(120) NULL DEFAULT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'active',
  -- Argon2id/bcrypt output; 255 matches staff_users.password_hash.
  `password_hash` VARCHAR(255) NOT NULL,
  -- Bumped on every password change so older sessions can be invalidated by version.
  `password_changed_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `email_verified_at` DATETIME(6) NULL DEFAULT NULL,
  `last_login_at` DATETIME(6) NULL DEFAULT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `version` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  CONSTRAINT uq_customers_email UNIQUE (email),
  CONSTRAINT ck_customers_status CHECK (status IN ('active','disabled')),
  INDEX ix_customers_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Revocable opaque customer sessions. Mirrors `staff_sessions` minus MFA (customers
-- have no MFA). `token_hash` is the sha256 of a random token held by the client, so a
-- DB leak does not hand over usable sessions.
-- ---------------------------------------------------------------------------
CREATE TABLE `customer_sessions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `customer_id` BIGINT UNSIGNED NOT NULL,
  `token_hash` BINARY(32) NOT NULL,
  `last_seen_at` DATETIME(6) NOT NULL,
  `expires_at` DATETIME(6) NOT NULL,
  `revoked_at` DATETIME(6) NULL DEFAULT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  CONSTRAINT fk_customer_session_customer FOREIGN KEY (customer_id) REFERENCES customers (id)
    ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT uq_customer_session_token UNIQUE (token_hash),
  INDEX ix_customer_session_expiry (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Customer addresses (where a dumpster would be delivered). A customer may have many;
-- `is_default` marks the pre-selected one. One default per customer is enforced in the
-- service layer rather than by a partial index, because MariaDB 10.11 does not support
-- filtered indexes.
-- ---------------------------------------------------------------------------
CREATE TABLE `customer_addresses` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `customer_id` BIGINT UNSIGNED NOT NULL,
  -- Short user-facing label, e.g. "Home" / "Rental property".
  `label` VARCHAR(60) NULL DEFAULT NULL,
  `line1` VARCHAR(255) NOT NULL,
  `line2` VARCHAR(255) NULL DEFAULT NULL,
  `city` VARCHAR(120) NOT NULL,
  `state` CHAR(2) NOT NULL,
  `postal_code` VARCHAR(10) NOT NULL,
  `is_default` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `version` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  CONSTRAINT fk_customer_address_customer FOREIGN KEY (customer_id) REFERENCES customers (id)
    ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT ck_customer_address_state CHECK (CHAR_LENGTH(state) = 2),
  INDEX ix_customer_address_customer (customer_id),
  INDEX ix_customer_address_zip (postal_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
