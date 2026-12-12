# Flex PET HRMIS

This repository contains the employee HRMIS web application, employee self-service portal, and the Cloudflare passkey service.

## Active application files

- `page.html` — HRMIS application.
- `portal.html` — employee self-service portal (Arabic/English).
- `firebase-messaging-sw.js` — Firebase background notification service worker used by the portal.

## Active passkey service

The maintained Cloudflare Worker project is **`passkey-worker/`**:

- `passkey-worker/worker.js` — Worker API, including registration, authentication, and fresh server-verified clock-in/clock-out challenges.
- `passkey-worker/wrangler.toml` — Worker and D1 binding configuration.
- `passkey-worker/schema.sql` — D1 schema for credentials and challenges.
- `passkey-worker/package.json` — Worker dependencies and deploy script.
- `passkey-worker/migrations/` — D1 migrations.

Cloudflare Builds is configured to use `passkey-worker` as its root directory. Keep Worker source, package, Wrangler configuration, and schema together there. Do not copy secrets into this repository.

## Google Apps Script bridge

The Apps Script backend is maintained separately and is intentionally not committed here. See [GAS_PATCH.md](GAS_PATCH.md) for the private bridge integration and deployment checklist. Keep the Apps Script URL and Worker URL distinct unless the live deployment has been explicitly verified. Never commit `PASSKEY_BRIDGE_SECRET` or `GAS_BRIDGE_SECRET`.

## Deployment and safety notes

- The default Git branch is `main`.
- Keep PIN login available as the fallback to passkey login.
- Mobile clock-in and clock-out must obtain a fresh server-verified WebAuthn assertion and submit the signed punch ticket through `webauthnPunchSubmit`.
- Do not deploy Apps Script, Cloudflare Worker, D1 migrations, or change production secrets as part of a repository-only cleanup.
- Test PIN login, passkey enrollment/login/disable, and both clock-in and clock-out after changes to the portal or Worker.

## Repository maintenance

Keep only the active Worker implementation in `passkey-worker/`. Avoid adding timestamped copies, patch snapshots, or duplicate Worker configuration files at the repository root.
