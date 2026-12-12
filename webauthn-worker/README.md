# Flex PET Passkey Worker

Server-verified WebAuthn using Cloudflare Workers, D1, and @simplewebauthn/server. HR records remain in Google Apps Script; D1 stores only passkey credential public keys, counters, transports, metadata, and short-lived challenges.

- RP ID: flex-pet.github.io
- Allowed origin: https://flex-pet.github.io
- Registration requires a valid Apps Script session.
- Challenges are server-generated, stored in D1, expire after five minutes, and are consumed before verification.
- User verification is required for registration and authentication.
- Successful authentication produces a 60-second, one-time HMAC ticket which Apps Script verifies before creating its existing portal session.
- No biometric template or private key is collected or stored.

## Deploy

1. Create D1: `npx wrangler d1 create flexpet-passkeys`.
2. Apply schema: `npx wrangler d1 execute flexpet-passkeys --remote --file=./schema.sql`.
3. Put the returned database ID in wrangler.toml.
4. Add Apps Script Script Property `PASSKEY_BRIDGE_SECRET` with a new random secret of at least 32 bytes. The value must exactly match the Cloudflare Worker secret `GAS_BRIDGE_SECRET`. Use the same value as Worker secret `GAS_BRIDGE_SECRET`.
5. Set `GAS_WEB_APP_URL` to the deployed Apps Script /exec URL.
6. Run `npm install`, then `npx wrangler secret put GAS_BRIDGE_SECRET`, then `npx wrangler deploy`.
7. Do not enable the portal button until the full registration and authentication flow is tested on the exact GitHub Pages origin.

## API

- POST /register/options {token}
- POST /register/verify {token, challengeId, credential}
- POST /login/options {empCode}
- POST /login/verify {challengeId, credential}
- POST /credentials/list {token}
- POST /credentials/remove {token, credentialId}

The deployed Worker URL must be added to portal configuration after deployment. Keep PIN login enabled as fallback.
