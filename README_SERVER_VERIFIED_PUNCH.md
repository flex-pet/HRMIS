# Flex PET — Server-verified biometric mobile punch

This branch adds a fresh WebAuthn assertion for every mobile Check In / Check Out. The Worker generates the challenge, D1 stores and atomically consumes it, and SimpleWebAuthn verifies the assertion against the registered public key. The Worker then signs a short-lived HMAC ticket bound to employee + punch direction. Apps Script verifies the ticket and replay protection before invoking the existing mobile punch rules.

## Changed files
- `portal.html` — asks for fresh phone verification on every punch, including a retry after a review reason.
- `worker.js` — adds `/punch/options` and `/punch/verify`.
- `schema.sql` — existing schema is sufficient; no D1 migration is required.
- Apps Script `Code.gs` is supplied separately in the repair ZIP; it is intentionally not committed to this public repository because it contains internal backend configuration and identifiers.

## Security controls
- `userVerification: required` for every punch.
- Fresh D1-backed challenge per employee and In/Out direction.
- One-time challenge consumption.
- Server-side signature, origin, RP ID and credential public-key verification.
- 60-second HMAC ticket bound to employee + punch direction + unique JTI.
- Apps Script validates ticket, session employee, expiry, action, and replay before saving.
- Legacy direct `mpunchSubmit` is rejected by the matching Apps Script code.
- Existing device-secret, eligibility, geofence, accuracy, duplicate-punch, reason and HR-review checks remain in place.

## Deployment order
1. Back up the live portal and Apps Script project.
2. Configure Cloudflare D1 binding `PASSKEYS` and apply `schema.sql`.
3. Set Cloudflare Worker secret `GAS_BRIDGE_SECRET` and `GAS_WEB_APP_URL`. The URL must be the exact Apps Script `/exec` URL used by the portal.
4. Deploy this branch's `worker.js` to Cloudflare over HTTPS.
5. Deploy the supplied `Code.gs` as a new Apps Script Web App version and set Script Property `PASSKEY_BRIDGE_SECRET` to the same random value (at least 32 characters) as `GAS_BRIDGE_SECRET`.
6. Publish this branch's `portal.html` only after both services are ready. Set the HTTPS Worker URL in Portal > Connection settings.
7. Test PIN login, passkey enrollment/login/disable, fresh Check In and Check Out, biometric cancellation, challenge expiry, replay rejection and review-reason retry.

Do not publish the new portal against the old backend. The new Apps Script code deliberately rejects legacy direct punch calls. This branch is source-only: Apps Script, Worker, D1 and secrets have not been deployed from this workspace.
