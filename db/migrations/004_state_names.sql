-- 004: location reference data for query-aware search
--
-- Why this exists: a search for a ZIP, a city, or a state must show a DIFFERENT set of fields.
--   * ZIP query   -> "40202, Louisville, KY, United States"
--   * city query  -> "Louisville, KY, United States"          (no ZIP on the card)
--   * state query -> "Kentucky, United States"                (full state name, no abbreviation)
-- That needs the state's full name alongside its code, which the existing tables do not carry:
-- `postal_codes` stores only `state_code` ('KY').
--
-- Kept as its own lookup table rather than a column on `postal_codes` so one row per state serves
-- every ZIP, and so the display name can be corrected without touching 2,756 location rows.
--
-- Additive only: no existing table or column is altered, so this is safe to re-run and to roll back
-- by dropping the one new table.

CREATE TABLE IF NOT EXISTS `state_names` (
  `state_code` char(2) NOT NULL,
  `state_name` varchar(64) NOT NULL,
  `slug` varchar(64) NOT NULL,
  `updated_at` datetime(6) NOT NULL DEFAULT current_timestamp(6) ON UPDATE current_timestamp(6),
  PRIMARY KEY (`state_code`),
  UNIQUE KEY `uq_state_names_slug` (`slug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The 50 states + DC, keyed by the codes actually present in `postal_codes`.
-- `slug` lets a state page be addressed without repeating the name in a URL.
INSERT INTO `state_names` (`state_code`, `state_name`, `slug`) VALUES
  ('AL','Alabama','alabama'),
  ('AK','Alaska','alaska'),
  ('AZ','Arizona','arizona'),
  ('AR','Arkansas','arkansas'),
  ('CA','California','california'),
  ('CO','Colorado','colorado'),
  ('CT','Connecticut','connecticut'),
  ('DE','Delaware','delaware'),
  ('DC','District of Columbia','district-of-columbia'),
  ('FL','Florida','florida'),
  ('GA','Georgia','georgia'),
  ('HI','Hawaii','hawaii'),
  ('ID','Idaho','idaho'),
  ('IL','Illinois','illinois'),
  ('IN','Indiana','indiana'),
  ('IA','Iowa','iowa'),
  ('KS','Kansas','kansas'),
  ('KY','Kentucky','kentucky'),
  ('LA','Louisiana','louisiana'),
  ('ME','Maine','maine'),
  ('MD','Maryland','maryland'),
  ('MA','Massachusetts','massachusetts'),
  ('MI','Michigan','michigan'),
  ('MN','Minnesota','minnesota'),
  ('MS','Mississippi','mississippi'),
  ('MO','Missouri','missouri'),
  ('MT','Montana','montana'),
  ('NE','Nebraska','nebraska'),
  ('NV','Nevada','nevada'),
  ('NH','New Hampshire','new-hampshire'),
  ('NJ','New Jersey','new-jersey'),
  ('NM','New Mexico','new-mexico'),
  ('NY','New York','new-york'),
  ('NC','North Carolina','north-carolina'),
  ('ND','North Dakota','north-dakota'),
  ('OH','Ohio','ohio'),
  ('OK','Oklahoma','oklahoma'),
  ('OR','Oregon','oregon'),
  ('PA','Pennsylvania','pennsylvania'),
  ('RI','Rhode Island','rhode-island'),
  ('SC','South Carolina','south-carolina'),
  ('SD','South Dakota','south-dakota'),
  ('TN','Tennessee','tennessee'),
  ('TX','Texas','texas'),
  ('UT','Utah','utah'),
  ('VT','Vermont','vermont'),
  ('VA','Virginia','virginia'),
  ('WA','Washington','washington'),
  ('WV','West Virginia','west-virginia'),
  ('WI','Wisconsin','wisconsin'),
  ('WY','Wyoming','wyoming')
ON DUPLICATE KEY UPDATE
  `state_name` = VALUES(`state_name`),
  `slug` = VALUES(`slug`);

-- NOTE on ZIP leading zeros: `postal_codes.zip` is char(5), which is correct -- 246 rows begin with
-- '0' (MA, NJ, CT, ...) and must stay zero-padded strings. Anything that reads a ZIP must treat it as
-- text end to end (no CAST to int, no JSON number coercion), or '01001' silently becomes 1001.
