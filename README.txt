Rev1 — compact lock refresh

Upload the FIVE JavaScript files at the archive root to your existing app repository, publish GitHub Pages, and reload all devices. These include the preceding Home mode and red/green lock changes. Do not clear app data. No Worker update, SQL migration or new key is needed. Keep SCS_EVENT_EDITOR_LOCKS = 1 on the existing Worker.

The large access panels, Edit mode button and View only button have been removed. A compact refresh button appears beside the red/green lock on Home stage cards and Tournament Overview. It is a separate accessible 44px button, outside the stage navigation button. It does not open or select a stage.

Tap refresh to check editing availability. A free or expired lease is acquired and the latest server setup and match state are loaded before editing becomes green/unlocked. If an active session owns the event, an explicit confirmation is required before takeover. Declining keeps that lock and this device read-only. After force-closing and reopening, refresh can resume through the same confirmation while the previous session lease is still active; if it has expired, no confirmation is needed. The app does not guess whether an active remote session has crashed and does not silently release another editor.

Red closed lock means locked/view-only or an unavailable stage; green open lock means confirmed editing on this device. Unavailable Knockout stages remain disabled and red. Access refresh stays on Home; inner pages retain status and locked actions only. Error/current-editor feedback appears as a small inline message, not an extra card. Save status remains available in Sync and in the refresh tooltip.

Automatic durable updates, latest-master takeover, previous unsent-work archives, scoring passwords, revision checks, immutable approvals and ordinary rounds remain as before. Only last server-confirmed work is shared between devices; unsent offline work remains on its originating device.

Validation: two-device free lock and confirmed takeover; declined takeover leaves ownership unchanged; expired previous session can reacquire without a prompt; automatic edit delivery; old-owner rejection; failed master download stays locked; red/green icon assertions; no access panels or nested buttons; actual mobile Home renderer and refresh click without stage navigation; selected card/destination regression. See validation/TEST-RESULTS.txt.

This package has not been deployed to GitHub by the assistant.
