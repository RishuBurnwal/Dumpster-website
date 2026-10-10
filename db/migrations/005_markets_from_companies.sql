-- 005_markets_from_companies.sql — derive the markets we actually serve.
--
-- WHY THIS EXISTS
--   A quote request must record the market it belongs to (`leads.market_id` is NOT NULL with a
--   foreign key), but `markets` held no rows. The form therefore could not store anything: every
--   submission was refused with "we are not taking requests in that area yet", which was true in
--   the most useless possible way -- no area was configured at all.
--
--   001_synthetic_foundation.sql deliberately does NOT seed markets, because inventing coverage the
--   business has not agreed to would be a lie told in the database. This file invents nothing: it
--   reads the cities already present in `companies` (each company has a `business_zip`, which joins
--   to `postal_codes` for its city and state) and records exactly those as the served markets. The
--   coverage claim therefore comes from data already on file, not from a guess.
--
--   `intake_enabled` is left FALSE on purpose. Turning intake on for a market is a business decision
--   with a real consequence (who receives the lead), and it belongs to the owner, not to a migration.
--   The API treats a request in a market with intake disabled as accepted-but-held, which is the
--   honest state for "we serve here and a human will look at it".
--
-- IDEMPOTENT: re-running changes nothing.

INSERT INTO markets (state_code, state_slug, city, city_slug, timezone, public_enabled, intake_enabled)
SELECT DISTINCT
       p.state_code,
       LOWER(p.state_code),
       p.city,
       LOWER(REPLACE(REPLACE(REPLACE(p.city, ' ', '-'), '.', ''), '''', '')),
       -- One timezone per state is close enough for a request timestamp; a request carries no local
       -- time of its own, so a finer split would add a column nobody reads.
       'America/Chicago',
       TRUE,
       FALSE
  FROM companies c
  JOIN postal_codes p ON p.zip = c.business_zip
 WHERE c.business_zip IS NOT NULL
   AND p.city IS NOT NULL
   AND p.city <> ''
   -- MySQL 5.7 has no INSERT IGNORE on a unique key inside a SELECT ... ON DUPLICATE, so the
   -- presence check is written out against the table's own unique key (state_slug, city_slug).
   AND NOT EXISTS (
         SELECT 1 FROM markets m
          WHERE m.state_slug = LOWER(p.state_code)
            AND m.city_slug  = LOWER(REPLACE(REPLACE(REPLACE(p.city, ' ', '-'), '.', ''), '''', ''))
       );

-- Link each served ZIP to its market, so `market_zips` can answer "where does this request go?".
INSERT INTO market_zips (market_id, zip)
SELECT DISTINCT m.id, p.zip
  FROM companies c
  JOIN postal_codes p ON p.zip = c.business_zip
  JOIN markets m
    ON m.state_slug = LOWER(p.state_code)
   AND m.city_slug  = LOWER(REPLACE(REPLACE(REPLACE(p.city, ' ', '-'), '.', ''), '''', ''))
 WHERE c.business_zip IS NOT NULL
   AND NOT EXISTS (
         SELECT 1 FROM market_zips mz WHERE mz.market_id = m.id AND mz.zip = p.zip
       );

-- The real vocabulary the form offers, so `leads.project_code` and friends match `reference_codes`.
-- These are the plain names of the choices on the form -- no `syn_` stand-ins, which exist only so
-- they can never ship by accident.
INSERT INTO reference_codes (kind, code, label, active, sort_order) VALUES
  ('project','cleanout','Home cleanout',TRUE,10),
  ('project','construction','Construction / renovation',TRUE,20),
  ('project','yard','Yard waste',TRUE,30),
  ('project','other','Other',TRUE,40),
  ('debris','household','Household items',TRUE,10),
  ('debris','construction','Construction debris',TRUE,20),
  ('debris','yard','Yard waste',TRUE,30),
  ('debris','mixed','Mixed / not sure',TRUE,40),
  ('size','10','10 yard',TRUE,10),
  ('size','15','15 yard',TRUE,20),
  ('size','20','20 yard',TRUE,30),
  ('size','30','30 yard',TRUE,40),
  ('size','40','40 yard',TRUE,50)
ON DUPLICATE KEY UPDATE
  label = VALUES(label),
  active = VALUES(active),
  sort_order = VALUES(sort_order);
