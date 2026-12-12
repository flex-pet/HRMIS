# Google Apps Script bridge

The patched full source is supplied separately as `Code.gs` in the implementation ZIP. It is based on the uploaded Code(4).gs and adds two routes plus HMAC verification helpers.

1. Back up the current Apps Script project.
2. Merge the additions or replace the source only after reviewing whether the live project has changed since the supplied upload.
3. Add Script Property `WEBAUTHN_BRIDGE_SECRET` with a cryptographically random secret of at least 32 bytes. Set the exact same value as Cloudflare secret `GAS_BRIDGE_SECRET`. Never place it in portal.html or send it in chat.
4. Deploy a new Apps Script Web App version and configure its /exec URL in the Worker.

Added routes:
- `webauthnAuthorize`: requires a current portal session token and returns only employee code and display name.
- `webauthnIssueSession`: validates the Worker HMAC ticket, expiry, replay protection, active employee, lock status, and PIN setup before calling the existing `startSession_()`.

No private key or biometric template is stored in Apps Script.
