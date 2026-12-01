REV1 — HOME EDIT / VIEW-ONLY MODES

Deploy
Replace the FIVE JavaScript files at this archive's root in your existing app repository and publish GitHub Pages as usual:
  tournament-local.js
  scs-api.js
  tournament-courts.js
  event-court-pool.js
  sw.js
Reload the Tournament app on all devices after publication. No app data should be cleared.

NO Worker upload, SQL migration, database switch or new key is needed. Keep the already deployed single-event-editor Worker and SCS_EVENT_EDITOR_LOCKS = 1. Existing SCSTDB settings remain as they are. This package has not been deployed to GitHub by the assistant.

User flow
- Home is where editing access is chosen. Published events start in View only on a new page/session. Simply opening Home or an event does not acquire its lock.
- Select an event card, then choose Edit mode or View only there. The selected card expands as before; controls in compact event cards stay hidden until selected. Tournament Overview has its own control for shared tournament settings.
- Edit mode acquires the event lease. If someone else owns it, the same action asks for explicit takeover confirmation. There is no separate Try editing button.
- Before enabling changes, the app downloads the latest server setup and match state. A failed download keeps the event locked, even if a lease was acquired. Group and KO stages continue sharing the same event lease.
- Inner event pages show editing/view-only status only. Access-mode buttons appear only on Home.
- View-only inputs and mutation buttons are disabled. Assign, Start, court changes and Approve show a lock icon and accessible locked label. Navigation and reading results remain available. The existing Worker still enforces the lease; hiding/disabling a button is not the only guard.
- Published setup changes, court requests and match actions continue using the durable automatic queues. Visible-page polling also retries safe pending delivery. Home shows Saving changes, Saved to server, or Not saved to server with local retention. A local-only draft still needs its first explicit Sync/publication; it is not labelled Saved to server.
- Takeover continues from the last server-confirmed work. It cannot transfer unsent data from another offline device. Older unsent setup, organizer actions and court requests on the returning device are retained in review archives rather than replayed over the current master. Pending score submissions are not archived or dropped. Details > Download local backup includes the archives.
- View only releases this device's event lease after its current delivery attempt. An interruption still has the existing 90-second expiry/takeover behavior.
- Scoreboard scoring remains separate under the existing password, revision and immutable-approval checks. Ordinary rounds and saved card/destination selection remain intact.

Validation
The full existing regression suite passed, including native Group/KO publication with stalled snapshots, ordinary rounds, score receipts, approval locks, confirmed courts and card selection. The new Home-mode tests cover two devices, default read-only without acquisition, explicit edit, automatic server delivery, takeover with a fresh master, stale-owner rejection, locked controls, release, retained old court requests, failed master download and the actual Home renderer at mobile width. See validation/TEST-RESULTS.txt.

This update addresses editing/sync behavior. It does not resolve the separate main-account security findings from the earlier audit.
