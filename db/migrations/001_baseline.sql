-- BUG-009 PORTABILITY (owner-directed): default collation utf8mb4_0900_ai_ci -> utf8mb4_unicode_ci. Reason: deploy engine is MariaDB 10.11 (lacks 0900_ai_ci); unicode_ci runs on BOTH MySQL 8.4 and MariaDB 10.11. Per-column utf8mb4_bin overrides (slugs/keys) untouched, so uniqueness/order semantics of machine identifiers are unchanged. Docs/ baseline untouched.
-- PROPOSED FRESH DATABASE BASELINE v0.1, 2026-09-24. NOT ENGINE-TESTED.
-- Do not run against existing production or combine with earlier 01/02 drafts.
-- Select/create a dedicated empty database with MySQL 8.4; migration identity required.
SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- Named internal identity and fixed role
CREATE TABLE `staff_users` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `email` VARCHAR(254) NOT NULL,
  `display_name` VARCHAR(120) NOT NULL,
  `role` VARCHAR(20) NOT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'invited',
  `password_hash` VARCHAR(255) NULL DEFAULT NULL,
  `mfa_secret_ciphertext` VARBINARY(1024) NULL DEFAULT NULL,
  `recovery_codes_hashes` TEXT NULL DEFAULT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `version` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  CONSTRAINT uq_staff_email UNIQUE (email),
  CONSTRAINT ck_staff_role CHECK (role IN ('operations','editor','admin')),
  CONSTRAINT ck_staff_status CHECK (status IN ('invited','active','disabled'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Revocable opaque server sessions
CREATE TABLE `staff_sessions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `staff_user_id` BIGINT UNSIGNED NOT NULL,
  `token_hash` BINARY(32) NOT NULL,
  `mfa_verified_at` DATETIME(6) NULL DEFAULT NULL,
  `reauthenticated_at` DATETIME(6) NULL DEFAULT NULL,
  `last_seen_at` DATETIME(6) NOT NULL,
  `expires_at` DATETIME(6) NOT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  CONSTRAINT fk_session_staff FOREIGN KEY (staff_user_id) REFERENCES staff_users (id) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT uq_session_token UNIQUE (token_hash),
  INDEX ix_session_expiry (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Single-use invite and recovery tokens
CREATE TABLE `staff_tokens` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `staff_user_id` BIGINT UNSIGNED NOT NULL,
  `kind` VARCHAR(16) NOT NULL,
  `token_hash` BINARY(32) NOT NULL,
  `expires_at` DATETIME(6) NOT NULL,
  `consumed_at` DATETIME(6) NULL DEFAULT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  CONSTRAINT fk_token_staff FOREIGN KEY (staff_user_id) REFERENCES staff_users (id) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT uq_staff_token_hash UNIQUE (token_hash),
  CONSTRAINT ck_token_kind CHECK (kind IN ('invite','reset')),
  INDEX ix_token_expiry (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Approved US ZIP reference; no inferred delivery coverage
CREATE TABLE `postal_codes` (
  `zip` CHAR(5) NOT NULL,
  `city` VARCHAR(120) NOT NULL,
  `state_code` CHAR(2) NOT NULL,
  `source_reference` VARCHAR(2048) NOT NULL,
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (zip),
  CONSTRAINT ck_postal_format CHECK (zip REGEXP '^[0-9]{5}$')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Owner-reviewed geographic launch units
CREATE TABLE `markets` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `state_code` CHAR(2) NOT NULL,
  `state_slug` VARCHAR(80) NOT NULL,
  `city` VARCHAR(120) NOT NULL,
  `city_slug` VARCHAR(120) NOT NULL,
  `timezone` VARCHAR(64) NOT NULL,
  `public_enabled` BOOLEAN NOT NULL DEFAULT FALSE,
  `intake_enabled` BOOLEAN NOT NULL DEFAULT FALSE,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `version` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  CONSTRAINT uq_market_route UNIQUE (state_slug,city_slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Explicit market membership; overlap allowed
CREATE TABLE `market_zips` (
  `market_id` BIGINT UNSIGNED NOT NULL,
  `zip` CHAR(5) NOT NULL,
  PRIMARY KEY (market_id,zip),
  CONSTRAINT fk_mz_market FOREIGN KEY (market_id) REFERENCES markets (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_mz_zip FOREIGN KEY (zip) REFERENCES postal_codes (zip) /* BUG-002 FIX (was postal_codes (id); column does not exist, natural key is zip) */ ON DELETE RESTRICT ON UPDATE RESTRICT,
  INDEX ix_mz_zip (zip,market_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Reviewed project/debris/size vocabulary
CREATE TABLE `reference_codes` (
  `kind` VARCHAR(16) NOT NULL,
  `code` VARCHAR(32) NOT NULL,
  `label` VARCHAR(120) NOT NULL,
  `active` BOOLEAN NOT NULL DEFAULT FALSE,
  `sort_order` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (kind,code),
  CONSTRAINT ck_ref_kind CHECK (kind IN ('project','debris','size'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Public listing distinct from recipient participation
CREATE TABLE `companies` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(200) NOT NULL,
  `slug` VARCHAR(160) COLLATE utf8mb4_bin NOT NULL,
  `description` TEXT NULL DEFAULT NULL,
  `website` VARCHAR(2048) NULL DEFAULT NULL,
  `business_zip` CHAR(5) NULL DEFAULT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'draft',
  `participation` VARCHAR(16) NOT NULL DEFAULT 'unknown',
  `participation_evidence` VARCHAR(1000) NULL DEFAULT NULL,
  `participation_verified_at` DATETIME(6) NULL DEFAULT NULL,
  `published_at` DATETIME(6) NULL DEFAULT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `version` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  CONSTRAINT uq_company_slug UNIQUE (slug),
  CONSTRAINT fk_company_zip FOREIGN KEY (business_zip) REFERENCES postal_codes (zip) /* BUG-002 FIX (was postal_codes (id); column does not exist, natural key is zip) */ ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT ck_company_status CHECK (status IN ('draft','published','archived')),
  CONSTRAINT ck_company_participation CHECK (participation IN ('unknown','approved','paused','declined')),
  INDEX ix_company_public (status,name,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Provenance and review for every imported/edited listing
CREATE TABLE `company_sources` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `company_id` BIGINT UNSIGNED NOT NULL,
  `source_key` VARCHAR(191) COLLATE utf8mb4_bin NOT NULL,
  `source_url` VARCHAR(2048) NULL DEFAULT NULL,
  `collected_at` DATETIME(6) NOT NULL,
  `rights_status` VARCHAR(16) NOT NULL DEFAULT 'pending',
  `review_note` VARCHAR(1000) NULL DEFAULT NULL,
  `reviewed_by` BIGINT UNSIGNED NULL DEFAULT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  CONSTRAINT fk_source_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_source_reviewer FOREIGN KEY (reviewed_by) REFERENCES staff_users (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT uq_source_key UNIQUE (source_key),
  CONSTRAINT uq_source_owner UNIQUE (id,company_id),
  CONSTRAINT ck_source_rights CHECK (rights_status IN ('pending','cleared','blocked'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Explicit evidenced ZIP coverage, separate from business address
CREATE TABLE `company_coverage` (
  `company_id` BIGINT UNSIGNED NOT NULL,
  `zip` CHAR(5) NOT NULL,
  `coverage_status` VARCHAR(16) NOT NULL DEFAULT 'unconfirmed',
  `source_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `verified_at` DATETIME(6) NULL DEFAULT NULL,
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (company_id,zip),
  CONSTRAINT fk_coverage_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_coverage_zip FOREIGN KEY (zip) REFERENCES postal_codes (zip) /* BUG-002 FIX (was postal_codes (id); column does not exist, natural key is zip) */ ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_coverage_source FOREIGN KEY (source_id,company_id) REFERENCES company_sources (id,company_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT ck_coverage_status CHECK (coverage_status IN ('unconfirmed','confirmed','excluded')),
  CONSTRAINT ck_coverage_verified CHECK (coverage_status <> 'confirmed' OR verified_at IS NOT NULL),
  INDEX ix_coverage_zip (zip,coverage_status,company_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Normalized reviewed dumpster sizes
CREATE TABLE `company_sizes` (
  `company_id` BIGINT UNSIGNED NOT NULL,
  `size_kind` VARCHAR(16) NOT NULL DEFAULT 'size',
  `size_code` VARCHAR(32) NOT NULL,
  `verified_at` DATETIME(6) NULL DEFAULT NULL,
  `source_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  PRIMARY KEY (company_id,size_code),
  CONSTRAINT fk_size_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_size_ref FOREIGN KEY (size_kind,size_code) REFERENCES reference_codes (kind,code) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_size_source FOREIGN KEY (source_id,company_id) REFERENCES company_sources (id,company_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT ck_size_kind CHECK (size_kind='size')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Private business recipients verified separately from public listing
CREATE TABLE `company_contacts` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `company_id` BIGINT UNSIGNED NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `email` VARCHAR(254) NULL DEFAULT NULL,
  `phone` VARCHAR(16) NULL DEFAULT NULL,
  `active` BOOLEAN NOT NULL DEFAULT FALSE,
  `verified_at` DATETIME(6) NULL DEFAULT NULL,
  `verification_note` VARCHAR(1000) NULL DEFAULT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `version` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  CONSTRAINT fk_contact_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT uq_contact_owner UNIQUE (id,company_id),
  CONSTRAINT ck_business_contact_channel CHECK (email IS NOT NULL OR phone IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Request domain data; no company selection required
CREATE TABLE `leads` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `public_ref` CHAR(26) COLLATE utf8mb4_bin NOT NULL,
  `zip` CHAR(5) NOT NULL,
  `market_id` BIGINT UNSIGNED NOT NULL,
  `project_kind` VARCHAR(16) NOT NULL DEFAULT 'project',
  `project_code` VARCHAR(32) NOT NULL,
  `debris_kind` VARCHAR(16) NOT NULL DEFAULT 'debris',
  `debris_code` VARCHAR(32) NOT NULL,
  `size_kind` VARCHAR(16) NOT NULL DEFAULT 'size',
  `size_code` VARCHAR(32) NULL DEFAULT NULL,
  `timing` VARCHAR(16) NOT NULL,
  `requested_date` DATE NULL DEFAULT NULL,
  `rental_days` SMALLINT UNSIGNED NULL DEFAULT NULL,
  `notes_ciphertext` VARBINARY(12000) NULL DEFAULT NULL,
  `source_company_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'new',
  `owner_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `next_action_at` DATETIME(6) NULL DEFAULT NULL,
  `close_reason` VARCHAR(32) NULL DEFAULT NULL,
  `confirmation_source` VARCHAR(16) NULL DEFAULT NULL,
  `confirmed_at` DATETIME(6) NULL DEFAULT NULL,
  `duplicate_of_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `form_version` VARCHAR(32) NOT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `version` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  CONSTRAINT uq_lead_public_ref UNIQUE (public_ref),
  CONSTRAINT fk_lead_zip FOREIGN KEY (zip) REFERENCES postal_codes (zip) /* BUG-002 FIX (was postal_codes (id); column does not exist, natural key is zip) */ ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_lead_market FOREIGN KEY (market_id) REFERENCES markets (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_lead_project FOREIGN KEY (project_kind,project_code) REFERENCES reference_codes (kind,code) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_lead_debris FOREIGN KEY (debris_kind,debris_code) REFERENCES reference_codes (kind,code) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_lead_size FOREIGN KEY (size_kind,size_code) REFERENCES reference_codes (kind,code) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_lead_source_company FOREIGN KEY (source_company_id) REFERENCES companies (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_lead_owner FOREIGN KEY (owner_id) REFERENCES staff_users (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_lead_duplicate FOREIGN KEY (duplicate_of_id) REFERENCES leads (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT ck_lead_kinds CHECK (project_kind='project' AND debris_kind='debris' AND size_kind='size'),
  CONSTRAINT ck_lead_status CHECK (status IN ('new','reviewing','qualified','handoff_pending','handed_off','quoted','won','closed','spam','withdrawn')),
  CONSTRAINT ck_lead_timing CHECK (timing IN ('asap','date','flexible')),
  CONSTRAINT ck_lead_date CHECK ((timing='date' AND requested_date IS NOT NULL) OR (timing<>'date' AND requested_date IS NULL)),
  CONSTRAINT ck_lead_days CHECK (rental_days IS NULL OR rental_days BETWEEN 1 AND 365),
  CONSTRAINT ck_lead_won CHECK (status<>'won' OR (confirmation_source IS NOT NULL AND confirmed_at IS NOT NULL)),
  CONSTRAINT ck_lead_closed CHECK (status<>'closed' OR close_reason IS NOT NULL),
  INDEX ix_lead_queue (status,created_at,id),
  INDEX ix_lead_due (owner_id,next_action_at,id),
  INDEX ix_lead_market (market_id,created_at,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Encrypted minimal customer contact, removable independently of lead history
CREATE TABLE `lead_contacts` (
  `lead_id` BIGINT UNSIGNED NOT NULL,
  `contact_ciphertext` VARBINARY(8192) NULL DEFAULT NULL,
  `key_version` VARCHAR(32) NOT NULL,
  `contact_fingerprint` BINARY(32) NULL DEFAULT NULL,
  `preferred_contact` VARCHAR(16) NOT NULL,
  `erased_at` DATETIME(6) NULL DEFAULT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (lead_id),
  CONSTRAINT fk_lc_lead FOREIGN KEY (lead_id) REFERENCES leads (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT ck_lc_preference CHECK (preferred_contact IN ('email','phone','either')),
  INDEX ix_lc_fingerprint (contact_fingerprint)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Append-only permission/withdrawal evidence; latest applicable record governs
CREATE TABLE `lead_permissions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `lead_id` BIGINT UNSIGNED NOT NULL,
  `purpose` VARCHAR(24) NOT NULL,
  `company_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `granted` BOOLEAN NOT NULL,
  `disclosure_version` VARCHAR(64) NOT NULL,
  `evidence_ciphertext` VARBINARY(8192) NOT NULL,
  `recorded_by` BIGINT UNSIGNED NULL DEFAULT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  CONSTRAINT fk_permission_lead FOREIGN KEY (lead_id) REFERENCES leads (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_permission_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_permission_actor FOREIGN KEY (recorded_by) REFERENCES staff_users (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT uq_permission_owner UNIQUE (id,lead_id),
  CONSTRAINT ck_permission_purpose CHECK (purpose IN ('service_contact','provider_sharing')),
  CONSTRAINT ck_permission_scope CHECK (purpose<>'provider_sharing' OR company_id IS NOT NULL),
  INDEX ix_permission_latest (lead_id,purpose,company_id,created_at,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Controlled transfer lifecycle and recipient; manual external delivery
CREATE TABLE `handoffs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `lead_id` BIGINT UNSIGNED NOT NULL,
  `company_id` BIGINT UNSIGNED NOT NULL,
  `contact_id` BIGINT UNSIGNED NOT NULL,
  `permission_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'prepared',
  `prepared_by` BIGINT UNSIGNED NOT NULL,
  `released_by` BIGINT UNSIGNED NULL DEFAULT NULL,
  `released_at` DATETIME(6) NULL DEFAULT NULL,
  `sent_at` DATETIME(6) NULL DEFAULT NULL,
  `channel` VARCHAR(16) NULL DEFAULT NULL,
  `recipient_snapshot_ciphertext` VARBINARY(8192) NULL DEFAULT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `version` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  CONSTRAINT fk_handoff_lead FOREIGN KEY (lead_id) REFERENCES leads (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_handoff_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_handoff_recipient FOREIGN KEY (contact_id,company_id) REFERENCES company_contacts (id,company_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_handoff_permission FOREIGN KEY (permission_id,lead_id) REFERENCES lead_permissions (id,lead_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_handoff_preparer FOREIGN KEY (prepared_by) REFERENCES staff_users (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_handoff_releaser FOREIGN KEY (released_by) REFERENCES staff_users (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT uq_handoff_owner UNIQUE (id,lead_id),
  CONSTRAINT ck_handoff_status CHECK (status IN ('prepared','released','sent','failed','uncertain','cancelled')),
  CONSTRAINT ck_handoff_release CHECK (status NOT IN ('released','sent','failed','uncertain') OR (permission_id IS NOT NULL AND released_by IS NOT NULL AND released_at IS NOT NULL)),
  INDEX ix_handoff_lead (lead_id,status,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Append-only externally reported quotes; not platform price/payment
CREATE TABLE `quote_reports` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `lead_id` BIGINT UNSIGNED NOT NULL,
  `handoff_id` BIGINT UNSIGNED NOT NULL,
  `amount` DECIMAL(12,2) NULL DEFAULT NULL,
  `currency` CHAR(3) NOT NULL DEFAULT 'USD',
  `reported_by` VARCHAR(16) NOT NULL,
  `reported_at` DATETIME(6) NOT NULL,
  `details_ciphertext` VARBINARY(12000) NULL DEFAULT NULL,
  `corrects_report_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `recorded_by` BIGINT UNSIGNED NOT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  CONSTRAINT fk_quote_lead FOREIGN KEY (lead_id) REFERENCES leads (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_quote_handoff FOREIGN KEY (handoff_id,lead_id) REFERENCES handoffs (id,lead_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_quote_actor FOREIGN KEY (recorded_by) REFERENCES staff_users (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT uq_quote_owner UNIQUE (id,lead_id),
  CONSTRAINT fk_quote_correction FOREIGN KEY (corrects_report_id,lead_id) REFERENCES quote_reports (id,lead_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT ck_quote_amount CHECK (amount IS NULL OR amount >= 0),
  CONSTRAINT ck_quote_usd CHECK (currency='USD'),
  CONSTRAINT ck_quote_reporter CHECK (reported_by IN ('customer','provider'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Contact, correction and privacy intake with encrypted free text/contact
CREATE TABLE `inquiries` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `kind` VARCHAR(16) NOT NULL,
  `company_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `privacy_type` VARCHAR(16) NULL DEFAULT NULL,
  `payload_ciphertext` VARBINARY(16000) NULL DEFAULT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'new',
  `owner_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `resolution_ciphertext` VARBINARY(12000) NULL DEFAULT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `version` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  CONSTRAINT fk_inquiry_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_inquiry_owner FOREIGN KEY (owner_id) REFERENCES staff_users (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT ck_inquiry_kind CHECK (kind IN ('contact','correction','privacy')),
  CONSTRAINT ck_inquiry_status CHECK (status IN ('new','in_review','resolved','rejected','spam')),
  CONSTRAINT ck_inquiry_correction CHECK (kind<>'correction' OR company_id IS NOT NULL),
  CONSTRAINT ck_inquiry_privacy CHECK (kind<>'privacy' OR privacy_type IS NOT NULL),
  INDEX ix_inquiry_queue (kind,status,created_at,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Private quarantine and approved public derivatives
CREATE TABLE `media_assets` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `storage_key` VARCHAR(255) COLLATE utf8mb4_bin NOT NULL,
  `public_key` VARCHAR(255) COLLATE utf8mb4_bin NULL DEFAULT NULL,
  `mime_type` VARCHAR(64) NOT NULL,
  `size_bytes` BIGINT UNSIGNED NOT NULL,
  `width` INT UNSIGNED NULL DEFAULT NULL,
  `height` INT UNSIGNED NULL DEFAULT NULL,
  `alt_text` VARCHAR(300) NULL DEFAULT NULL,
  `decorative` BOOLEAN NOT NULL DEFAULT FALSE,
  `source_reference` VARCHAR(2048) NOT NULL,
  `rights_status` VARCHAR(16) NOT NULL DEFAULT 'pending',
  `scan_status` VARCHAR(16) NOT NULL DEFAULT 'pending',
  `uploaded_by` BIGINT UNSIGNED NOT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  CONSTRAINT uq_media_key UNIQUE (storage_key),
  CONSTRAINT fk_media_actor FOREIGN KEY (uploaded_by) REFERENCES staff_users (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT ck_media_rights CHECK (rights_status IN ('pending','cleared','blocked')),
  CONSTRAINT ck_media_scan CHECK (scan_status IN ('pending','clean','failed'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Relational company image references
CREATE TABLE `company_media` (
  `company_id` BIGINT UNSIGNED NOT NULL,
  `media_id` BIGINT UNSIGNED NOT NULL,
  `sort_order` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `role` VARCHAR(16) NOT NULL,
  PRIMARY KEY (company_id,media_id),
  CONSTRAINT fk_cm_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_cm_media FOREIGN KEY (media_id) REFERENCES media_assets (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT ck_cm_role CHECK (role IN ('logo','gallery'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Stable approved routes and atomic published revision pointer
CREATE TABLE `cms_pages` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `path` VARCHAR(191) COLLATE utf8mb4_bin NOT NULL,
  `page_type` VARCHAR(32) NOT NULL,
  `market_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'draft',
  `published_revision_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `version` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  CONSTRAINT uq_page_path UNIQUE (path),
  CONSTRAINT fk_page_market FOREIGN KEY (market_id) REFERENCES markets (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT ck_page_status CHECK (status IN ('draft','published','archived'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Append-only versioned editorial content; schema-validated flexible blocks
CREATE TABLE `cms_revisions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `page_id` BIGINT UNSIGNED NOT NULL,
  `title` VARCHAR(70) NOT NULL,
  `meta_description` VARCHAR(160) NOT NULL,
  `heading` VARCHAR(120) NOT NULL,
  `content_blocks` JSON NOT NULL,
  `schema_version` SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  `created_by` BIGINT UNSIGNED NOT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  CONSTRAINT fk_revision_page FOREIGN KEY (page_id) REFERENCES cms_pages (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_revision_author FOREIGN KEY (created_by) REFERENCES staff_users (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT uq_revision_owner UNIQUE (id,page_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Relational media references extracted/validated when saving blocks
CREATE TABLE `cms_revision_media` (
  `revision_id` BIGINT UNSIGNED NOT NULL,
  `media_id` BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (revision_id,media_id),
  CONSTRAINT fk_crm_revision FOREIGN KEY (revision_id) REFERENCES cms_revisions (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_crm_media FOREIGN KEY (media_id) REFERENCES media_assets (id) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Reviewed internal redirects only
CREATE TABLE `url_redirects` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `from_path` VARCHAR(191) COLLATE utf8mb4_bin NOT NULL,
  `to_path` VARCHAR(191) COLLATE utf8mb4_bin NOT NULL,
  `active` BOOLEAN NOT NULL DEFAULT FALSE,
  `updated_by` BIGINT UNSIGNED NOT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `version` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  CONSTRAINT uq_redirect_source UNIQUE (from_path),
  CONSTRAINT fk_redirect_actor FOREIGN KEY (updated_by) REFERENCES staff_users (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT ck_redirect_self CHECK (from_path<>to_path)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Source-approved staged CSV imports with resumable application
CREATE TABLE `import_batches` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `source_reference` VARCHAR(2048) NOT NULL,
  `file_key` VARCHAR(255) NOT NULL,
  `file_sha256` BINARY(32) NOT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'staged',
  `created_by` BIGINT UNSIGNED NOT NULL,
  `approved_by` BIGINT UNSIGNED NULL DEFAULT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `version` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  CONSTRAINT fk_import_actor FOREIGN KEY (created_by) REFERENCES staff_users (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_import_approver FOREIGN KEY (approved_by) REFERENCES staff_users (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT ck_import_status CHECK (status IN ('staged','validated','applying','completed','failed','cancelled'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Flexible staging evidence; applied output is normalized
CREATE TABLE `import_rows` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `batch_id` BIGINT UNSIGNED NOT NULL,
  `row_number` INT UNSIGNED NOT NULL,
  `source_key` VARCHAR(191) COLLATE utf8mb4_bin NOT NULL,
  `staged_data` JSON NOT NULL,
  `validation_errors` JSON NULL DEFAULT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'pending',
  `company_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  CONSTRAINT fk_row_batch FOREIGN KEY (batch_id) REFERENCES import_batches (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_row_result FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT uq_import_row UNIQUE (batch_id,`row_number`) /* BUG-008 FIX: bare row_number is reserved in MySQL 8.4 (ERROR 1064); quoted to match column def at line 480 */,
  CONSTRAINT uq_import_source UNIQUE (batch_id,source_key),
  CONSTRAINT ck_row_status CHECK (status IN ('pending','valid','invalid','applied','skipped','failed')),
  INDEX ix_row_apply (batch_id,status,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Small allowlisted nonsecret configuration; typed values validated in service
CREATE TABLE `app_settings` (
  `setting_key` VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  `value` JSON NOT NULL,
  `updated_by` BIGINT UNSIGNED NOT NULL,
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `version` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (setting_key),
  CONSTRAINT fk_setting_actor FOREIGN KEY (updated_by) REFERENCES staff_users (id) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Recorded owner/reviewer acceptance for gated behavior
CREATE TABLE `launch_gates` (
  `gate_code` VARCHAR(16) COLLATE utf8mb4_bin NOT NULL,
  `approved` BOOLEAN NOT NULL DEFAULT FALSE,
  `decision_reference` VARCHAR(2048) NULL DEFAULT NULL,
  `approved_by` BIGINT UNSIGNED NULL DEFAULT NULL,
  `approved_at` DATETIME(6) NULL DEFAULT NULL,
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `version` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (gate_code),
  CONSTRAINT fk_gate_actor FOREIGN KEY (approved_by) REFERENCES staff_users (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT ck_gate_evidence CHECK (approved=FALSE OR (approved_by IS NOT NULL AND approved_at IS NOT NULL AND decision_reference IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Append-only operational/audit trail; typed references plus safe metadata
CREATE TABLE `domain_events` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `lead_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `actor_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `entity_type` VARCHAR(32) NOT NULL,
  `entity_id` VARCHAR(64) NOT NULL,
  `action` VARCHAR(64) NOT NULL,
  `from_status` VARCHAR(32) NULL DEFAULT NULL,
  `to_status` VARCHAR(32) NULL DEFAULT NULL,
  `reason_code` VARCHAR(64) NULL DEFAULT NULL,
  `note_ciphertext` VARBINARY(12000) NULL DEFAULT NULL,
  `safe_metadata` JSON NULL DEFAULT NULL,
  `request_id` VARCHAR(64) NOT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  CONSTRAINT fk_event_lead FOREIGN KEY (lead_id) REFERENCES leads (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_event_actor FOREIGN KEY (actor_id) REFERENCES staff_users (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  INDEX ix_event_lead (lead_id,created_at,id),
  INDEX ix_event_entity (entity_type,entity_id,created_at,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Durable idempotent notification/job dispatch with bounded leases
CREATE TABLE `outbox` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `event_key` VARCHAR(191) COLLATE utf8mb4_bin NOT NULL,
  `job_type` VARCHAR(64) NOT NULL,
  `template_version` VARCHAR(32) NULL DEFAULT NULL,
  `lead_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `inquiry_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `payload_ciphertext` VARBINARY(16000) NULL DEFAULT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'pending',
  `attempts` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `available_at` DATETIME(6) NOT NULL,
  `lease_token` BINARY(16) NULL DEFAULT NULL,
  `lease_expires_at` DATETIME(6) NULL DEFAULT NULL,
  `external_message_id` VARCHAR(191) NULL DEFAULT NULL,
  `last_error_code` VARCHAR(64) NULL DEFAULT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  CONSTRAINT uq_outbox_event UNIQUE (event_key),
  CONSTRAINT fk_outbox_lead FOREIGN KEY (lead_id) REFERENCES leads (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_outbox_inquiry FOREIGN KEY (inquiry_id) REFERENCES inquiries (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT ck_outbox_status CHECK (status IN ('pending','processing','sent','retry','failed','suppressed')),
  INDEX ix_outbox_claim (status,available_at,id),
  INDEX ix_outbox_lease (lease_expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Durable request-level deduplication, scoped by action and actor
CREATE TABLE `idempotency_keys` (
  `scope` VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  `key_hash` BINARY(32) NOT NULL,
  `request_fingerprint` BINARY(32) NOT NULL,
  `result_entity_type` VARCHAR(32) NOT NULL,
  `result_entity_id` VARCHAR(64) NOT NULL,
  `response_status` SMALLINT UNSIGNED NOT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (scope,key_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Durable bounded abuse counters with pseudonymous keys
CREATE TABLE `rate_limit_buckets` (
  `bucket_key` BINARY(32) NOT NULL,
  `window_start` DATETIME(6) NOT NULL,
  `counter` INT UNSIGNED NOT NULL DEFAULT 0,
  `expires_at` DATETIME(6) NOT NULL,
  PRIMARY KEY (bucket_key,window_start),
  INDEX ix_rate_expiry (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Approved scoped export/erasure workflow; disabled until policy approval
CREATE TABLE `privacy_jobs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `inquiry_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `kind` VARCHAR(16) NOT NULL,
  `scope_ciphertext` VARBINARY(16000) NOT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'prepared',
  `requested_by` BIGINT UNSIGNED NOT NULL,
  `approved_by` BIGINT UNSIGNED NULL DEFAULT NULL,
  `verification_reference` VARCHAR(2048) NULL DEFAULT NULL,
  `output_key` VARCHAR(255) NULL DEFAULT NULL,
  `expires_at` DATETIME(6) NULL DEFAULT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `version` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  CONSTRAINT fk_privacy_inquiry FOREIGN KEY (inquiry_id) REFERENCES inquiries (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_privacy_requester FOREIGN KEY (requested_by) REFERENCES staff_users (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_privacy_approver FOREIGN KEY (approved_by) REFERENCES staff_users (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT ck_privacy_kind CHECK (kind IN ('export','erasure')),
  CONSTRAINT ck_privacy_status CHECK (status IN ('prepared','approved','processing','completed','failed','cancelled'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Protected minimum suppression record for restoration reconciliation
CREATE TABLE `erasure_ledger` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `job_id` BIGINT UNSIGNED NOT NULL,
  `entity_type` VARCHAR(32) NOT NULL,
  `entity_id` VARCHAR(64) NOT NULL,
  `suppression_fingerprint` BINARY(32) NULL DEFAULT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  CONSTRAINT fk_erasure_job FOREIGN KEY (job_id) REFERENCES privacy_jobs (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT uq_erasure_entity UNIQUE (job_id,entity_type,entity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE cms_pages ADD CONSTRAINT fk_page_published_revision FOREIGN KEY (published_revision_id,id) REFERENCES cms_revisions (id,page_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
