REV1 — SCOREBOARD REFERENCE DESIGN

Deploy these THREE files at the archive root to your existing app repository, publish GitHub Pages and reload the app:
  scoring.js
  scoreboard-reference.css   (NEW: upload beside scoring.js, not inside scoreboard/)
  sw.js
No Worker upload, SQL migration, key change or app-data clearing is needed. This is a frontend update on the current Rev1 app. The assistant has not deployed it to GitHub.

Design
The Badminton scoring screen uses the supplied sample's navy surface, sport header, Sets dropdown and Edit Rules toolbar, green serving team, Court bar, blue/red score panels with circular plus controls, Undo button, colored rally table, set-score cards and green Close button.
As requested in the follow-up, the RALLY TABLE STAYS ABOVE THE SCORE BUTTONS. The score buttons are below it, followed by Undo and the set cards. The preview uses sample player names 1/2/3/4; actual matches always display their real player names and scores.
Full player names switch to stacked labels and wider table name cells. The two teams share one name-row height so numbers and plus buttons stay aligned. The rally sheet scrolls horizontally without scrolling the whole scoring screen when a point is added.

Behavior retained
- Point scoring, serving/receiving roles, Undo, Swap and automatic set/match decisions use the existing scoring engine.
- The Sets dropdown and Edit Rules open the existing rule editor. Existing permission checks, completed-set restrictions and confirmation remain. They are disabled when rules cannot be edited.
- First-serving team/player can be chosen only before rallies start. The serving team remains visible as a status after scoring begins, with the selection controls locked.
- Closing an unfinished score uses the existing Close behavior. A finished tournament result still says Save & Close and follows the durable local-save/server-receipt flow; it is not silently labelled as already sent.
- Approved/deleted match protection, scoring passwords, local history and tournament sync remain in place.
- Completed-score views have a Close action. Pickleball keeps its existing sport-specific layout and controls. Setup and match-picker screens keep their existing layouts.
- The scoring component is shared with embedded Badminton scoring; the same live scoring styling appears there too.

Validation
Isolated native browser tests cover the supplied styling at 320/390/590px, the corrected table-before-buttons order, point scoring, Undo, Swap, serving-team selection, rule editing/cancellation/application, locked-rule permissions, one/three-set display, long-name alignment, no horizontal page overflow, closing live and completed views, and returning to Pickleball without style leakage. Screenshots use test data, not production matches. Existing score save/receipt lifecycle, Group/KO publication and approval, independent publication without backups, ordinary rounds and deletion/active-scorer protections passed their regression checks. Details are under validation.
