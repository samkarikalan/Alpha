REV1 — ONE EDITING DEVICE PER EVENT

Database is prepared
The additive rev1_event_editor_leases migration was applied to SCSTDB on 2026-12-01. Its transactional before/after checks confirmed that tournaments, sessions, live matches and private match passwords were unchanged. deployment/event-editors-verified.sql is a reference copy; do not run it again for this project.

Deploy this update
1. Replace the eight JavaScript files at the archive root in your existing app repository and publish GitHub Pages as usual. Do not replace the whole repository or remove existing files.
2. Upload deployment/SCS-Worker-match-sync.js to your EXISTING SCS application Worker using your Worker uploader. Do not create another Worker.
3. In that Worker's Settings > Variables and Secrets, add a Text variable:
   SCS_EVENT_EDITOR_LOCKS = 1
   Save and deploy it.
4. Keep SCS_TOURNAMENT_DB = separate and SCS_TOURNAMENT_WRITES_PAUSED = 0, with the existing SCSTDB URL and service-role secret. No new keys are needed. Never put the service-role key in GitHub/app files.
5. Reload the Tournament app on every editing phone/tab after both deployments. Older app versions cannot write while the lock is enabled and must reload.

The database migration alone does not activate the feature. Worker + app + the flag are required. Deployment to Cloudflare/GitHub was not performed by this update.

Behavior
- Opening an event acquires its editing lease. The banner says "Editing on this device".
- Other devices viewing that event show the current holder and are read-only. Group and Knockout stages of the same event share one lease. A different event can have a different editing device.
- Try editing acquires a released/expired lease. Take over editing requires confirmation, invalidates the previous device's fence, reads the server master and retains older unsent event work locally for review. It does not upload the old device's entire snapshot.
- Each editing session has its own fence, even for two phones/tabs signed into the same account. Delayed writes from an old owner are rejected inside the same database transaction as the proposed change.
- The lease renews every 20 seconds and expires after 90 seconds without renewal. Leaving an event releases it when there is no unsent work; closing the page attempts release. Expiry handles interrupted connections. A takeover does not erase unsent work.
- Scoreboard score submission continues separately under the existing match-password, revision and approved-result checks. Assigning/reassigning matches, password changes and result approval require the current event editor.
- Shared court changes still use the server's confirmed allocation, occupancy rules and version checks. Locks do not create missing court allocations or move an old queued match to a guessed court. A genuine unallocated/occupied court still needs the organizer to resolve it.
- The server remains master. Changes use existing deltas and version checks; different devices continue receiving server updates. A lock prevents concurrent editing of one event; it does not replace the existing sync protocol.
- Legacy pending work is retained for explicit Sync/review, rather than silently replayed under a new session. Takeover archives old unsent setup/organizer actions; it never archives or drops a pending score submission. Details > Download local backup includes retained review archives.

Scope
Rev1 only. Earlier module-login routing and card behavior are retained. This change addresses editor concurrency, not the separate main-account authentication/security findings from the prior audit.

Files at archive root are app deployment files. deployment contains the complete Worker and SQL reference. validation contains test evidence and source modules, not additional browser files to upload.
