Rev1 - Confirmed event courts and editor-token merge fix

WHAT CHANGED
Published parent tournaments now obtain court allocations from the server
court service. They no longer silently calculate an independent local pool.
All existing binding and match transport rules remain unchanged.

Group, Team and Knockout check a selected court against the current
server-confirmed allocation before saving a new assignment. Changed courts
are rejected with an explanation and the displayed court list is updated.
The server still enforces occupancy when the match is published, so another
device winning a simultaneous race cannot create two accepted assignments.
Unpublished drafts remain local and do not need setup records on the server.

The current parent allocation wins over an old localStorage snapshot.
The controller also refreshes its parent reference when a draft receives
its permanent local UUID.

_scsViewToken is an editor-origin value. Three-way merging now ignores its
scalar differences, just as outgoing field changes already exclude it.
Actual user-field conflicts are still retained for review.

INSTALL
Replace these SIX app files, keeping the existing repository paths:
- tournament-local.js
- event-court-pool.js
- group-tournament.js
- team-tournament.js
- tournament-bracket.js
- sw.js

Deploy your app files normally, then reload/reopen the Tournament app.
This update builds on the Rev1 shared-server-master update.

No new database migration, token or database switch is required.
If you already deployed the Worker from the shared-server-master package,
you do not need another Worker deployment. The unchanged current Worker is
included under deployment/ for convenience if that deployment is outstanding.
Upload only deployment/SCS-Worker-match-sync.js through your Worker uploader;
the six app files belong in your website repository, not in the uploader.

AFTER RELOADING
Tap Sync to retry the internal editor-token conflict.
A previously queued match assigned to a court genuinely outside the server
allocation is retained. Open its match menu, choose Reassign and select an
allocated free court, then Sync. The update never guesses a new court,
changes a match identity, discards a score, or edits an approved result.

VALIDATION
The included test log covers the full regression suite, real Worker/SQL
fixtures, native Group/Team/Knockout assignment, ordinary rounds, match
passwords, final score/approval locks, automatic master receiving and
concurrent field edits. New tests reproduce a court changing on another
device while an assignment popup is open, a server outage, stale cached
allocation, unpublished draft UUID changes and internal-token merge conflicts.
Tests use isolated data and simulated network responses, not production edits.

This package is prepared and tested. The app files have not been deployed.
