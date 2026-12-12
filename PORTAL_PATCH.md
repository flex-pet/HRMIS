# Portal integration — gated

The published portal currently keeps `bioSupported() { return false; }`. Keep this disabled until the Worker and Apps Script bridge are deployed and tested. The Worker hostname is not known until Cloudflare creates the deployment, so no guessed URL is inserted into the live portal.

After deployment, the portal must:
1. Add the deployed Worker URL as a non-secret configuration value.
2. Replace the old block labelled `fingerprint sign-in (this phone only)`.
3. Registration: POST /register/options with state.token; call navigator.credentials.create with returned options; POST the complete serialized attestation, challengeId, and token to /register/verify.
4. Login: POST /login/options with employee code; call navigator.credentials.get; POST complete serialized assertion and challengeId to /login/verify; pass the returned Apps Script session object to existing startSession().
5. Store only a local non-secret marker {empCode}; never store device secret/private key.
6. Replace old removeDevice use with /credentials/remove and keep PIN login unchanged.
7. Enable bioSupported only after configured Worker URL, exact HTTPS origin, and WebAuthn API availability are confirmed.

Use @simplewebauthn/browser for serialization. Do not hand-roll serialization or use a client-generated challenge.
