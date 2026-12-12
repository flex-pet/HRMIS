# Google Apps Script bridge — server-verified mobile punch

The Apps Script source is delivered separately as a private working artifact. It is deliberately not committed to this public repository because the full portal backend contains internal configuration and identifiers.

## Required route changes

The completed source contains these routes in `route_(b)`:

```javascript
case 'mpunchSubmit':
  throw new Error('لازم تأكد البصمة من جديد لكل حركة | A fresh server-verified fingerprint is required for every punch');
case 'webauthnPunchSubmit':
  return webauthnPunchSubmit_(authed_(b.token), b.ticket, b.signature, b.request || {});
```

The `webauthnPunchSubmit_` handler:

- Verifies the HMAC signature using Script Property `PASSKEY_BRIDGE_SECRET`.
- Decodes and validates a Worker-signed ticket with `purpose: "punch"`.
- Requires the ticket employee (`sub`) to equal the employee authenticated by the portal session.
- Accepts only ticket direction `In` or `Out`; the server overwrites the request direction with the signed value.
- Validates `iat`, `exp`, `cid`, and a unique `jti`.
- Consumes the JTI under `LockService` with a separate replay key before calling the existing `mpunchSubmit_(emp, request)`.
- Preserves the existing device, eligibility, geofence, accuracy, duplicate, reason, and HR-review rules.

## Configuration

1. Back up the live Apps Script project.
2. Apply the completed private `Code.gs` source to the intended Apps Script project after comparing it with the live version.
3. Set Script Property `PASSKEY_BRIDGE_SECRET` to a cryptographically random secret of at least 32 characters.
4. Set the exact same value in Cloudflare as Worker secret `GAS_BRIDGE_SECRET`. Never put this value in portal source, GitHub, or chat.
5. Deploy a new Apps Script Web App version only after reviewing the live project and confirming the correct /exec URL.

The separate `webauthnAuthorize` route authorizes an existing portal session; `webauthnIssueSession` validates a session-purpose ticket for passkey sign-in. The punch route is distinct and requires `purpose: "punch"`.

No biometric template or private key is stored in Apps Script.
