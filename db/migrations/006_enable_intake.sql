-- 006_enable_intake.sql — accept requests in the markets we serve.
--
-- WHY THIS EXISTS
--   005 derived one market per city from the companies already on file, but deliberately left
--   `intake_enabled` FALSE, because turning intake on decides who receives a lead and that belongs to
--   the owner. The owner has now asked for requests to be accepted, so this flips the flag.
--
-- WHAT THIS DOES NOT DO
--   It does not touch `launch_gates`. That table carries `ck_gate_evidence`, which refuses an approval
--   without a real approver, timestamp and decision reference -- and nothing in the application reads
--   it yet. Approving a launch gate is a recorded business decision, not a data migration, so this
--   file leaves it alone rather than fabricating the evidence the constraint exists to require.
--
-- IDEMPOTENT: re-running changes nothing.

UPDATE markets
   SET intake_enabled = TRUE,
       public_enabled = TRUE,
       version = version + 1
 WHERE intake_enabled = FALSE;
