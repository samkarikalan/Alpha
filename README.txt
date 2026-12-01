Rev1 — automatic free-event access and working inner-page actions

Deploy the FIVE JavaScript files at the archive root to the existing app repository, publish GitHub Pages, then reload all editing devices. This is cumulative with the compact refresh / red-green icon app update. No Worker upload, SQL change or new key is needed. Keep SCS_EVENT_EDITOR_LOCKS = 1 on the existing Worker. Do not clear app data.

Fixes
1. Previously the app defaulted to view-only and only checked lock status, even when no session held the event. The currently selected free event now acquires editing access automatically, downloads the latest server setup and match data, then turns green. On returning after idle or reopening after the previous lease expired, it can resume automatically. Acquisition is atomic; a second device does not silently take over.
2. Inner-page action controls previously looked up editor metadata without the cloud tournament UUID, so a green Home lock could coexist with locked Assign/Start/Approve controls. Both control rendering and click protection now resolve the current editor by its full scoped key. Existing disabled controls for occupied courts, unavailable stages or incomplete results remain disabled.

Active session after force-close
A closed app cannot always release its server lease. If that previous session is still active on the server, it remains protected until expiry (90 seconds since its last renewal), or you tap the refresh icon and confirm takeover. The app cannot safely assume that an active remote session is dead. A free or expired lock needs no confirmation. Takeover always loads the latest confirmed server state first. Unsent work on another device is not available until delivered; old queued local work remains retained for review rather than overwriting the master.

Browsing and safety
Only the currently selected event / Overview is automatically acquired, not every card displayed. Unused owned scopes without pending writes are released during the editing heartbeat (20-second cadence). Group and KO aliases sharing one server scope do not release one another. Hidden pages stop renewing; expiry handles interrupted connections. A failed master read keeps editing disabled. Scoreboard scoring, revision checks, approved-result immutability, durable outboxes and ordinary rounds remain intact.

Validation
Two-device tests cover automatic free acquisition; automatic expired-session restart and same-page idle recovery; the owner entering an inner page and clicking Assign + Start; enabled Approve; occupied controls staying disabled; another device staying locked; declined takeover leaving ownership unchanged; confirmed takeover and fresh server data; stale-owner rejection; independent events; unsent court-request archives; failed server read; native mobile refresh without accidental navigation. Card/destination selection, actual Group/KO assignment with stalled snapshots, independent Scoreboard publication and score receipt lifecycle regressions also passed. Logs are in validation.

This package has not been deployed to GitHub by the assistant.
