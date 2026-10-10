-- 007_status_spam_notes.sql — the owner's status set, soft delete, and review comments.
--
-- WHY THIS EXISTS
--   Three things the owner asked for that are all one shape of change -- "let me manage a request
--   after it arrives":
--     1. a short, plain status list instead of the ten-value internal vocabulary;
--     2. deleting a request must NOT destroy it, and the removed ones must stay visible in a Spam
--        tab ("so we can still see the spam queries from there");
--     3. a comment trail on a request so a reviewer can leave a note.
--
-- WHAT THIS DOES NOT DO
--   It does not rename or rewrite a single existing status. The six the owner will see are a
--   *mapping* onto values already stored, so no row changes and no history is lost:
--       New = new | Pending = reviewing | Quoted = quoted
--       Completed = won | Cancelled = withdrawn | Spam = spam
--   The remaining stored values (qualified, handoff_pending, handed_off, closed) keep their CHECK
--   entries so any row already carrying one stays valid; they are simply no longer offered.
--   It also does not touch launch_gates, for the reason given in 006.
--
-- WRITTEN WITHOUT BACKTICKS OR NEWLINES inside statements. The project's runner sends SQL through
-- a single mysql -e argument over SSH; backticks and embedded newlines are consumed by the remote shell
-- before mysql ever sees them, which fails the statement and returns NO error text. Keeping each
-- statement on one line with plain identifiers is what makes it survive the trip.
--
-- IDEMPOTENT: every statement is guarded, so re-running changes nothing.

-- 1. Soft delete. A request the visitor may quote back to us must survive being removed from the
--    working list, so deletion is a timestamp, never a DELETE.
SET @s := IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='leads' AND COLUMN_NAME='deleted_at')=0, 'ALTER TABLE leads ADD COLUMN deleted_at DATETIME(6) NULL DEFAULT NULL', 'DO 0'); PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- The Spam tab lists exactly the deleted rows, newest first.
SET @s := IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='leads' AND INDEX_NAME='ix_lead_deleted')=0, 'CREATE INDEX ix_lead_deleted ON leads (deleted_at, created_at, id)', 'DO 0'); PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- 2. Review comments. A note belongs to the request and to the person who wrote it; if either goes
--    away the note goes with it, which is why the foreign keys cascade rather than restrict.
CREATE TABLE IF NOT EXISTS lead_notes (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT, lead_id BIGINT UNSIGNED NOT NULL, author_id BIGINT UNSIGNED NULL DEFAULT NULL, body VARCHAR(2000) NOT NULL, created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), PRIMARY KEY (id), KEY ix_lead_notes_lead (lead_id, created_at, id), CONSTRAINT fk_lead_notes_lead FOREIGN KEY (lead_id) REFERENCES leads (id) ON DELETE CASCADE ON UPDATE RESTRICT, CONSTRAINT fk_lead_notes_author FOREIGN KEY (author_id) REFERENCES staff_users (id) ON DELETE SET NULL ON UPDATE RESTRICT, CONSTRAINT ck_lead_notes_body CHECK (CHAR_LENGTH(TRIM(body)) > 0)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
