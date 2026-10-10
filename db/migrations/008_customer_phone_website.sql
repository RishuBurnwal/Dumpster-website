-- 008_customer_phone_website.sql
--
-- Additive only: two nullable columns on `customers`. No DROP, no rewrite of existing rows.
-- Owner 2026-10-02 asked for phone + website on the public register form; both are optional.
-- Email remains the only required profile field. Password stays required by the existing
-- NOT NULL password_hash column (an account with no password cannot sign in).
SET NAMES utf8mb4;
SET time_zone = '+00:00';

ALTER TABLE `customers`
  ADD COLUMN `phone` VARCHAR(40) NULL DEFAULT NULL
    COMMENT 'Optional contact phone from self-registration. Not a listing contact.'
    AFTER `preferred_yard`,
  ADD COLUMN `website` VARCHAR(255) NULL DEFAULT NULL
    COMMENT 'Optional personal/business website from self-registration.'
    AFTER `phone`;
