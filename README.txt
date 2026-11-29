Rev1 — Match court allocation sync fix

Upload tournament-local.js and sw.js over the current one-smart-sync release. Reopen/reload the app, then tap Sync to retry the retained match.

No Worker deployment, SQL migration, new keys, server reset or app-data clearing is needed. This package does not deploy files automatically.

Fixed
- Match publication uses the current parent event's physical court allocation when available, instead of stale court-session backup metadata.
- Without a shared parent allocation, a live Court Center session keeps its explicit physical court list even if the bracket still has an automatically generated 1..count list.
- Numeric court IDs saved as text are normalized to integers before transmission.
- Session-only legacy fixtures can use the court count stored in the session's tournament state.
- Existing durable failed publication jobs are repaired and saved before retry, including jobs whose event snapshot is no longer cached.
- A Sync run retries an allocation-metadata error once after its server refresh, so the user does not have to choose a separate refresh command.
- Truly unallocated or invalid courts are retained as Not done, with the court number and a reassignment instruction. The app never adds a court to an event just to force a match through.
- Occupied-court guards, exact match identity, passwords, approval locks, independent match delivery and ordinary rounds are unchanged.

The previous "Invalid allocated court" response comes from the Worker's request validation before any Supabase write. The update fixes the browser's publication metadata; it does not weaken that server check.

Validation uses isolated browser/Worker/Postgres fixtures, including nonconsecutive physical courts 5 and 6, stale/empty session metadata, text IDs, count-only legacy sessions, repair of an old persisted failure without an event snapshot, a genuinely unallocated court, and preservation of approved results. The full lifecycle regression suite is also run. No production tournament, match or score is changed during tests.
