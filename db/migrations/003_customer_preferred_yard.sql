-- ---------------------------------------------------------------------------
-- 003_customer_preferred_yard.sql
--
-- Adds an optional preferred dumpster size to customer accounts, so the search
-- page can pre-fill the size filter for a signed-in customer.
--
-- ADDITIVE ONLY. One nullable column with no default: existing rows get NULL,
-- which the app already treats as "no preference" (see `supportsYard()` in
-- src/lib/site-data.ts, which returns true for an empty size).
--
-- The value is stored as a small INT rather than a label like '20 yd' so the
-- search filter compares numbers. This is the same fix as BUG-016 item 3, where
-- comparing the request value "10" against the display label "10 yd" only
-- worked by accident of spelling.
-- ---------------------------------------------------------------------------
ALTER TABLE `customers`
  ADD COLUMN `preferred_yard` SMALLINT UNSIGNED NULL DEFAULT NULL
  COMMENT 'Optional dumpster size in yards (10/15/20/30/40). NULL means no preference.'
  AFTER `display_name`;

-- Mirror the app-side allow-list in src/lib/site-data.ts (YARD_OPTIONS) so a bad
-- client cannot store an unsupported size. NULL is explicitly allowed.
ALTER TABLE `customers`
  ADD CONSTRAINT `ck_customers_preferred_yard`
  CHECK (`preferred_yard` IS NULL OR `preferred_yard` IN (10, 15, 20, 30, 40));
