Rev1 — Explicit publication and server master

Deploy in this order
1. Replace the Cloudflare Worker code with deployment/SCS-Worker-match-sync.js from the ZIP, then deploy.
2. Upload these eight app files, retaining their directory paths: tournament-local.js, tournament-rev1.css, sw.js, index.html, badminton/index.html, pickleball/index.html, scoreboard/index.html and tournaments/index.html. The deployment and validation folders are not app assets.
3. Reopen/reload the installed app so the updated service worker takes effect. Do not clear local app data.

Keep existing Worker settings and secrets:
  SCS_TOURNAMENT_DB = separate
  SCS_TOURNAMENT_WRITES_PAUSED = 0
  Existing SCSTDB URL and service-role secret, plus existing SCSDB credentials.
No new database, keys, SQL migration, data import or deletion is required.
This package does not deploy the Worker or app automatically.

Behavior
- New setup saves durably on the device as a local draft; background retries do not publish it.
- Publish tournament explicitly queues and confirms the selected parent and child events. Another unrelated local draft is excluded.
- After a server receipt the header says Save changes. Confirmed records use field deltas, an exact server timestamp and existing three-way conflict checks.
- A new device loads published server records. Reads do not create upload jobs. Unchanged records need only an ID/timestamp comparison; only changed records are downloaded in full.
- On entering the standalone Tournament module, the app checks the server master. Ordinary club login and Scoreboard do not acquire this setup-download step.
- Refresh from server downloads the opened tournament family, including newly added child events. It does not publish drafts. Existing local pending edits remain available for review.
- Inside a tournament, the sync panel and its retry action select that tournament's pending setup/match/court work. Background delivery can still send other previously authorized pending work.
- Offline publication/edits remain Not sent. The app does not claim a server save from a local ID alone. A missing or conflicting server copy is not silently recreated or overwritten.
- Existing already-queued publications from earlier app versions are retained; this update does not discard queues or reset server data.
- Assigned matches remain an independent match-only path. Tournament setup publication is not a prerequisite for Scoreboard match delivery.
- Scoreboard reads tournament matches only from the match API; approved scores stay locked. Ordinary rounds keep their existing session path.

Scope of incremental transfer
The browser uploads changed JSON fields for existing setup records. The Worker applies them to the exact version and conditionally updates the affected database columns. Postgres JSON columns are updated as columns internally. Structural array changes can send that changed array; the whole database is never uploaded. Initial publication and a changed record's server download still transfer that record's full snapshot. Match delivery uses its existing separate revision-based protocol.

Validation
npm test --prefix match-sync/tests
Includes isolated SQL/Worker security, actual Group/KO assignment and approval, Team, passwords, immutable approval, ordinary rounds, separate SCSTDB, explicit local recovery, and the new two-device server-master regression. The new regression checks offline retention, small deltas, conflicts, no upload on a new device, selected parent/children only, actual header publication and mobile widths 320/375/430.
