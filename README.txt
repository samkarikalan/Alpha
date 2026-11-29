Rev1 — One Sync button

This is an app-files update to the previous Rev1 server-master release.
Upload these eight files, keeping their paths:
  tournament-local.js
  tournament-rev1.css
  sw.js
  index.html
  badminton/index.html
  pickleball/index.html
  scoreboard/index.html
  tournaments/index.html
Then reload/reopen the app. Do not clear app data.

No additional Worker deployment, database migration, secrets or settings are needed. Keep the server-master Worker from the preceding release and the current SCSTDB settings. This ZIP does not deploy the app automatically. Files under validation are review material, not app assets.

What changed
- One header Sync action replaces separate Publish/Save changes/Refresh controls.
- One Sync action in the dialog checks the server, sends/retries changes, and safely refreshes stale court allocation data when applicable.
- Tapping Sync explicitly publishes the opened family's new local drafts. Background timers still do not publish drafts. Other local tournaments are excluded.
- Four result cards show Server, Tournament, Scoreboard matches and Court settings. Each shows Done, Not done or In progress, plus an explanation.
- Partial success is explicit, for example: 3 done / 1 not done. A blocked court change does not hide a successful tournament save.
- Match delivery starts independently of setup transfers. Existing passwords, immutable approvals and ordinary rounds retain their existing paths.
- Busy courts, conflicting edits and missing previously confirmed server records are not guessed away or silently overwritten. Their local work is retained and the reason is shown.
- Backup and explicit missing-copy recovery are under collapsed Details, outside the normal Sync flow.
- The panel may be closed during transfer. Reopening follows the same running sync and re-enables the button when it finishes.
- Offline state says Nothing sent. A failed server or match check cannot be shown as Done.

Validation
The full release regression suite passed, including actual Group/KO assignment and approval, Team, passwords, server locks, ordinary rounds, SCSTDB separation, server-master deltas and explicit recovery. The additional browser test checks one visible dialog Sync action, publication, partial failure, offline retention, missing-copy protection and close/reopen during a deliberately stalled request. All 95 inline script blocks across five HTML shells parsed successfully. No production tournament or match data was changed during testing.
