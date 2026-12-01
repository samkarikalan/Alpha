REV1 — ATOMIC TOURNAMENT / EVENT DELETION

Deployment
1. SQL is ALREADY applied to SCSTDB (2026-12-01, migration rev1_atomic_tournament_deletion). Do not run the reference SQL again on this project.
2. Upload deployment/SCS-Worker-match-sync.js to your EXISTING application Worker using the Worker uploader.
3. Replace the SEVEN JavaScript files at the archive root in the existing app repository and publish GitHub Pages. Reload Tournament and Scoreboard on every device.
4. Keep SCS_TOURNAMENT_DB = separate, SCS_TOURNAMENT_WRITES_PAUSED = 0 and SCS_EVENT_EDITOR_LOCKS = 1. Existing SCSTDB URL/service-role secret remain unchanged. No new key or database is required.

The complete Worker and app updates have not been uploaded by the assistant. SQL installation alone does not deliver the new deletion endpoint and incremental Scoreboard cleanup.

Behavior
- Explicit event deletion removes that logical event's Group and KO stages, all assigned/playing/submitted/approved match rows and score payloads, private match passwords, event court allocation and matching tournament session rounds.
- Explicit whole-tournament deletion covers every child event, including independently published matches with no backup/setup row. Sessions containing other events retain their other rounds. Other tournaments and clubs remain intact.
- Deletion is a fenced organizer operation, uses a durable local intent and requires a server receipt. It is not an exception allowing scoring users to edit approved results. Whole-parent deletion refuses an active event editor on another device rather than partially deleting that tournament.
- Tournament and Scoreboard use the shared normalized match store. Hard-deleting those matches cleans both server-facing apps. Passwords are deleted with their match. A small ID/revision-only notice remains so devices can learn about deletion; deleted players, scores and passwords are not stored in that notice.
- On receiving deletion notices, Scoreboard removes assigned cards and matching finished history on that device. An already-open deleted match stops accepting points. Offline/closed devices catch up when next connected and refreshed. Friendly standalone history remains intact.
- Local pending publication/score/action records and old court requests for confirmed deleted resources are retired. Unrelated work is preserved. Deleted setup caches retain only minimal identity metadata. A delayed older score response cannot replace a newer deletion notice.
- Permanent scope/ID markers reject stale backup uploads, new match publication and session retries that would recreate a deleted resource. Request receipts make a retry after a lost response safe.
- This applies to new explicit deletions. No historical mass cleanup was performed: a missing backup is not enough to prove a match was deleted because independent publication deliberately supports matches without backups.

Database preservation and permissions
The migration locked the business tables and compared before/after row counts and content digests for tournaments, sessions, normalized matches and private passwords. The checks passed; existing data were not deleted by installation. No production event was deleted for testing. New tables and the feed are RLS/service-role only; anonymous read/execute access was verified denied. Supabase's INFO "RLS enabled, no policy" is intentional for this Worker-only design. Reference: https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy

Tests
The existing full regression suite passed. Follow-up regressions cover independent publication, actual scoring receipts and organizer match actions. Isolated deletion tests cover assigned and approved matches, Group/KO siblings, independent publication without setup, parent cascade, passwords, mixed sessions, descriptor removal, occupied editor protection, wrong proof, retry receipts, stale resurrection, cross-club preservation and anonymous denial. The browser test uses the actual Worker store/live handlers and Postgres-compatible database, confirms the server deletion receipt, removes Scoreboard history while preserving a friendly match, locks an active scorer, retires pending court work, rejects unauthorized deletion and rejects a delayed older score reply after deletion. Source and logs are under validation.

The earlier main-account authentication/security audit is separate from this feature.
