-- 009_usernames.sql
--
-- Additive only: optional unique username on customers and staff_users.
-- No DROP. Existing rows stay valid with NULL username until they set one.
-- The default administrator is given username `admin` so the login box accepts
-- either  admin  or  admin@yardrelay.local.
SET NAMES utf8mb4;
SET time_zone = '+00:00';

ALTER TABLE `staff_users`
  ADD COLUMN `username` VARCHAR(32) NULL DEFAULT NULL
    COMMENT 'Optional login handle; unique when set. Lowercase [a-z0-9._].'
    AFTER `email`;

ALTER TABLE `customers`
  ADD COLUMN `username` VARCHAR(32) NULL DEFAULT NULL
    COMMENT 'Optional login handle; unique when set. Lowercase [a-z0-9._].'
    AFTER `email`;

ALTER TABLE `staff_users`
  ADD UNIQUE KEY `uq_staff_username` (`username`);

ALTER TABLE `customers`
  ADD UNIQUE KEY `uq_customers_username` (`username`);

UPDATE `staff_users`
  SET `username` = 'admin'
  WHERE `email` = 'admin@yardrelay.local' AND (`username` IS NULL OR `username` = '');
