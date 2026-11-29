Rev1 - Shared server master

DATABASE: Applied and verified on SCSTDB on 2026-11-29.
Do not rerun the included reference SQL. The migration asserted that all
existing tournament/session/match/password rows remained unchanged.
Verified: 33 stored tournament records, 30 canonical records, 106 matches.
Gold's original server record remains canonical with 7 teams / 21 fixtures.
Duplicate records are retained, not deleted.

DEPLOY IN THIS ORDER:
1. Replace your existing Cloudflare Worker code with
   deployment/SCS-Worker-match-sync.js and deploy.
   Keep the existing keys, SCS_TOURNAMENT_DB=separate and
   SCS_TOURNAMENT_WRITES_PAUSED=0. Do not create new keys or change databases.
2. Upload the SIX JavaScript files at the ZIP root to your existing app
   directory, replacing files with the same names. Keep repository paths.
   Do not upload deployment/ or validation/ as app scripts.
3. Reload/reopen Tournament on each device so it loads the new app.

BEHAVIOUR:
- Initial publication creates or resolves one permanent server identity.
- Published tournament changes are field edits with server version checks.
  A stale device cannot replace the master with its full local snapshot.
- Received changes refresh an open Tournament automatically, about every
  four seconds while visible; reconnect and resume also catch up.
- Local edits remain durable until acknowledged. Lost-response retries use
  the same request ID. Independent edits merge; same-field conflicts stay
  visible for review rather than silently overwriting another user's work.
- Existing unversioned snapshot queues are retained in a local review
  archive rather than blindly submitted. Keep server version is local-only.
- Scoreboard still reads assigned matches only. Its rounds handling and
  the server lock on approved results are unchanged.
- One Sync button retains per-category Done / Not done status.

VERIFICATION:
Full npm regression suite passed. Includes real Postgres-compatible SQL,
actual Worker handlers, multiple browser devices, offline merge, lost
receipts, permanent identities, legacy records, actual native Group UI,
court authority, match password/final score/approval and ordinary rounds.
Worker and app deployment are still required; they were not deployed here.
