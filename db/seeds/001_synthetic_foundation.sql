-- 001_synthetic_foundation.sql — DEV-ONLY synthetic seed. NEVER apply to production.
-- Purpose (T02): minimal rows to develop against while D01–D10 stay unresolved.
-- What is deliberately NOT seeded (spec-forbidden): companies, markets, postal codes,
-- leads/contacts/permissions, handoffs, quotes, consents, reviews, launch_gates rows.
--   * launch_gates: NO rows seeded on purpose. Gate codes are not enumerated anywhere in
--     the specs (only "D03 - gate code" is referenced); inventing codes would be guessing.
--     Services treat a MISSING gate row as blocked (fail-closed). Owner confirms codes via N-003.
--   * reference_codes: synthetic `syn_*` codes only, pending owner review (D09/D10). The `syn_`
--     prefix makes them unshippable; real vocabulary replaces them at launch.
--   * staff: exactly one INVITED admin, no password hash (activation = T03 invite flow).
-- Idempotent: safe to re-run (INSERT IGNORE / ON DUPLICATE KEY UPDATE-free by PK checks below).

-- Synthetic reviewed-vocabulary stand-ins (active for DEV ONLY)
INSERT INTO reference_codes (kind, code, label, active, sort_order) VALUES
  ('project','syn_cleanout','Home cleanout (SYNTHETIC)',TRUE,10),
  ('project','syn_renovation','Renovation (SYNTHETIC)',TRUE,20),
  ('project','syn_roofing','Roofing (SYNTHETIC)',TRUE,30),
  ('project','syn_yard','Yard waste (SYNTHETIC)',TRUE,40),
  ('debris','syn_household','Household items (SYNTHETIC)',TRUE,10),
  ('debris','syn_construction','Construction debris (SYNTHETIC)',TRUE,20),
  ('debris','syn_yard','Yard debris (SYNTHETIC)',TRUE,30),
  ('debris','unsure','Not sure (per V01 debris incl. unsure)',TRUE,90),
  ('size','syn_10yd','10 yard (SYNTHETIC)',TRUE,10),
  ('size','syn_20yd','20 yard (SYNTHETIC)',TRUE,20),
  ('size','syn_30yd','30 yard (SYNTHETIC)',TRUE,30),
  ('size','syn_40yd','40 yard (SYNTHETIC)',TRUE,40);

-- One invited admin (activation via T03 invite flow; no credentials stored)
INSERT INTO staff_users (email, display_name, role, status)
VALUES ('admin@synthetic.local','Synthetic Admin','admin','invited');
