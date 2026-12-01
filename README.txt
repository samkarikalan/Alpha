Rev1 — red/green editing lock indicators

Replace the five app files at the archive root in your existing repository and publish GitHub Pages. Reload all devices. This includes the preceding Home Edit/View-only update. No Worker upload or SQL change is needed; keep SCS_EVENT_EDITOR_LOCKS = 1.

Red closed padlock: locked/view-only, or a stage that is unavailable.
Green open padlock: editing enabled on this device.
Indicators appear on stage cards in the requested area, Tournament Overview, Home mode status and inner-page access status. Icons are SVGs with explicit colors, so phone emoji rendering cannot change their appearance. They are status indicators, not new toggle buttons. Edit/View-only choices remain on Home.

The displayed state follows actual confirmed editing access. Takeover, view-only selection and lease loss update it. Unavailable Knockout stages stay locked. Navigation remains available in view-only mode.

Tests: two-device Home flow, explicit red and green SVG color/state checks, server-master takeover, automatic save, stale-owner rejection, mobile Home rendering without horizontal overflow and node --check. Existing Home release regression evidence is included. This package has not been deployed to GitHub by the assistant.
