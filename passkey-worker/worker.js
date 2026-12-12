import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server';

const ORIGIN = 'https://flex-pet.github.io';
const RP_ID = 'flex-pet.github.io';
const RP_NAME = 'Flex PET Employee Portal';
const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' };

function reply(data, status = 200, origin = ORIGIN) {
  return new Response(JSON.stringify(data), { status, headers: {
    ...JSON_HEADERS,
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
    'vary': 'Origin',
    'cache-control': 'no-store',
  }});
}
function b64u(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
function unb64u(value) {
  const s = String(value || '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = s + '='.repeat((4 - s.length % 4) % 4);
  return Uint8Array.from(atob(padded), c => c.charCodeAt(0));
}
function randomId() { return b64u(crypto.getRandomValues(new Uint8Array(24))); }
async function gas(env, body) {
  const response = await fetch(env.GAS_WEB_APP_URL, {
    method: 'POST',
    headers: { 'content-type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok || !data || data.ok !== true) throw new Error(data?.error || 'Google Apps Script request failed');
  return data;
}
async function saveChallenge(db, userId, kind, challenge) {
  const id = randomId();
  const expires = Math.floor(Date.now() / 1000) + 180;
  await db.prepare('DELETE FROM challenges WHERE user_id = ? AND kind = ?').bind(userId, kind).run();
  await db.prepare('INSERT INTO challenges (id,user_id,kind,challenge,expires_at) VALUES (?,?,?,?,?)')
    .bind(id, userId, kind, challenge, expires).run();
}
async function takeChallenge(db, userId, kind) {
  // Atomic consume: only one concurrent request can obtain a challenge.
  const result = await db.prepare(`DELETE FROM challenges
    WHERE id = (SELECT id FROM challenges WHERE user_id=? AND kind=? ORDER BY expires_at DESC LIMIT 1)
      AND expires_at >= ? RETURNING challenge`)
    .bind(userId, kind, Math.floor(Date.now() / 1000)).first();
  if (!result || !result.challenge) throw new Error('انتهت صلاحية الطلب. حاول مرة أخرى | Challenge expired. Please try again');
  return result.challenge;
}
async function signBridgeTicket(env, empCode, credentialId, purpose = 'session', kind = '') {
  const now = Math.floor(Date.now() / 1000);
  // Portal sign-in may need more time for Apps Script cold starts; punch tickets stay short-lived.
  const ttlSeconds = purpose === 'session' ? 300 : 60;
  const ticket = b64u(new TextEncoder().encode(JSON.stringify({
    sub: String(empCode), cid: String(credentialId || ''), purpose, kind,
    iat: now, exp: now + ttlSeconds, jti: randomId(),
  })));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.GAS_BRIDGE_SECRET),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(ticket)));
  return { ticket, signature: b64u(sig) };
}
async function issuePortalSession(env, empCode, credentialId) {
  const signed = await signBridgeTicket(env, empCode, credentialId, 'session', '');
  return gas(env, { action: 'webauthnIssueSession', ...signed });
}
async function authenticatedEmployee(env, token) {
  if (!token || typeof token !== 'string' || token.length > 500) throw new Error('انتهت الجلسة. سجّل الدخول مرة أخرى | Please sign in again');
  return gas(env, { action: 'webauthnAuthorize', token });
}
async function handle(request, env) {
  const url = new URL(request.url);
  if (request.method === 'OPTIONS') return reply({ ok: true });
  if (request.method !== 'POST') return reply({ ok: false, error: 'Method not allowed' }, 405);
  const origin = request.headers.get('Origin');
  if (origin !== ORIGIN) return reply({ ok: false, error: 'Origin not allowed' }, 403, ORIGIN);
  if (!env.PASSKEYS || !env.GAS_WEB_APP_URL || !env.GAS_BRIDGE_SECRET || env.GAS_BRIDGE_SECRET.length < 32) {
    return reply({ ok: false, error: 'Passkey service is not configured' }, 503);
  }
  let body;
  try { body = await request.json(); } catch { return reply({ ok: false, error: 'Invalid JSON' }, 400); }
  try {
    if (url.pathname === '/register/options') {
      const emp = await authenticatedEmployee(env, body.token);
      const userId = String(emp.empCode);
      const existing = await env.PASSKEYS.prepare('SELECT credential_id FROM credentials WHERE user_id=?').bind(userId).all();
      const options = await generateRegistrationOptions({
        rpName: RP_NAME, rpID: RP_ID, userID: new TextEncoder().encode(userId),
        userName: userId, userDisplayName: String(emp.displayName || userId).slice(0, 64),
        attestationType: 'none',
        excludeCredentials: (existing.results || []).map(x => ({ id: x.credential_id, type: 'public-key' })),
        authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
        supportedAlgorithmIDs: [-7, -257],
      });
      await saveChallenge(env.PASSKEYS, userId, 'registration', options.challenge);
      return reply({ ok: true, options });
    }
    if (url.pathname === '/register/verify') {
      const emp = await authenticatedEmployee(env, body.token);
      const userId = String(emp.empCode);
      const expectedChallenge = await takeChallenge(env.PASSKEYS, userId, 'registration');
      const verification = await verifyRegistrationResponse({
        response: body.response, expectedChallenge, expectedOrigin: ORIGIN,
        expectedRPID: RP_ID, requireUserVerification: true,
      });
      if (!verification.verified || !verification.registrationInfo) throw new Error('تعذر التحقق من البصمة | Passkey registration could not be verified');
      const info = verification.registrationInfo;
      const credential = info.credential;
      await env.PASSKEYS.prepare(`INSERT INTO credentials
        (credential_id,user_id,public_key,counter,transports,device_type,backed_up,created_at,last_used_at)
        VALUES (?,?,?,?,?,?,?,?,?)`)
        .bind(credential.id, userId, b64u(credential.publicKey), Number(credential.counter || 0),
          JSON.stringify(credential.transports || []), String(info.credentialDeviceType || ''),
          info.credentialBackedUp ? 1 : 0, Date.now(), null).run();
      // A verified registration is also the trusted event that provisions the
      // matching clock-in device in Apps Script. The browser never invents it.
      const session = await issuePortalSession(env, userId, credential.id);
      return reply({ ...session, verified: true, credentialId: credential.id });
    }
    if (url.pathname === '/auth/options') {
      const userId = String(body.empCode || '').trim();
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(userId)) throw new Error('اكتب رقم الموظف أولاً | Enter your employee number first');
      const rows = await env.PASSKEYS.prepare('SELECT credential_id,transports FROM credentials WHERE user_id=?').bind(userId).all();
      if (!rows.results?.length) throw new Error('لا توجد بصمة مسجلة لهذا الحساب. استخدم PIN | No passkey is registered. Use your PIN');
      const options = await generateAuthenticationOptions({
        rpID: RP_ID, userVerification: 'required',
        allowCredentials: rows.results.map(x => ({ id: x.credential_id, type: 'public-key', transports: JSON.parse(x.transports || '[]') })),
      });
      await saveChallenge(env.PASSKEYS, userId, 'authentication', options.challenge);
      return reply({ ok: true, options });
    }
    if (url.pathname === '/auth/verify') {
      const userId = String(body.empCode || '').trim();
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(userId)) throw new Error('Invalid employee number');
      const expectedChallenge = await takeChallenge(env.PASSKEYS, userId, 'authentication');
      const credId = String(body.response?.id || '');
      const row = await env.PASSKEYS.prepare('SELECT * FROM credentials WHERE credential_id=? AND user_id=?').bind(credId, userId).first();
      if (!row) throw new Error('البصمة غير مسجلة لهذا الحساب | Passkey not registered for this account');
      const verification = await verifyAuthenticationResponse({
        response: body.response, expectedChallenge, expectedOrigin: ORIGIN,
        expectedRPID: RP_ID, requireUserVerification: true,
        credential: { id: row.credential_id, publicKey: unb64u(row.public_key), counter: Number(row.counter || 0), transports: JSON.parse(row.transports || '[]') },
      });
      if (!verification.verified) throw new Error('فشل التحقق من البصمة | Passkey verification failed');
      await env.PASSKEYS.prepare('UPDATE credentials SET counter=?,last_used_at=? WHERE credential_id=?')
        .bind(Number(verification.authenticationInfo.newCounter || 0), Date.now(), row.credential_id).run();
      const session = await issuePortalSession(env, userId, row.credential_id);
      return reply({ ...session, credentialId: row.credential_id });
    }
    if (url.pathname === '/punch/options') {
      const emp = await authenticatedEmployee(env, body.token);
      const kind = body.kind === 'In' ? 'In' : body.kind === 'Out' ? 'Out' : '';
      if (!kind) throw new Error('نوع الحركة غير صحيح | Invalid punch type');
      const userId = String(emp.empCode);
      const rows = await env.PASSKEYS.prepare('SELECT credential_id,transports FROM credentials WHERE user_id=?').bind(userId).all();
      if (!rows.results?.length) throw new Error('لا توجد بصمة مسجلة. فعّل البصمة أولاً | No passkey registered. Enable passkey first');
      const options = await generateAuthenticationOptions({
        rpID: RP_ID, userVerification: 'required',
        allowCredentials: rows.results.map(x => ({ id: x.credential_id, type: 'public-key', transports: JSON.parse(x.transports || '[]') })),
      });
      await saveChallenge(env.PASSKEYS, userId, 'punch:' + kind, options.challenge);
      return reply({ ok: true, options });
    }
    if (url.pathname === '/punch/verify') {
      const emp = await authenticatedEmployee(env, body.token);
      const userId = String(emp.empCode);
      const kind = body.kind === 'In' ? 'In' : body.kind === 'Out' ? 'Out' : '';
      if (!kind) throw new Error('نوع الحركة غير صحيح | Invalid punch type');
      const expectedChallenge = await takeChallenge(env.PASSKEYS, userId, 'punch:' + kind);
      const credId = String(body.response?.id || '');
      const row = await env.PASSKEYS.prepare('SELECT * FROM credentials WHERE credential_id=? AND user_id=?').bind(credId, userId).first();
      if (!row) throw new Error('البصمة غير مسجلة لهذا الحساب | Passkey not registered for this account');
      const verification = await verifyAuthenticationResponse({
        response: body.response, expectedChallenge, expectedOrigin: ORIGIN,
        expectedRPID: RP_ID, requireUserVerification: true,
        credential: { id: row.credential_id, publicKey: unb64u(row.public_key), counter: Number(row.counter || 0), transports: JSON.parse(row.transports || '[]') },
      });
      if (!verification.verified) throw new Error('فشل التحقق من البصمة | Passkey verification failed');
      await env.PASSKEYS.prepare('UPDATE credentials SET counter=?,last_used_at=? WHERE credential_id=?')
        .bind(Number(verification.authenticationInfo.newCounter || 0), Date.now(), row.credential_id).run();
      const signed = await signBridgeTicket(env, userId, row.credential_id, 'punch', kind);
      return reply({ ok: true, kind, ...signed });
    }
    if (url.pathname === '/credentials/list') {
      const emp = await authenticatedEmployee(env, body.token);
      const rows = await env.PASSKEYS.prepare('SELECT credential_id,created_at,last_used_at,device_type,backed_up FROM credentials WHERE user_id=? ORDER BY created_at DESC')
        .bind(String(emp.empCode)).all();
      return reply({ ok: true, credentials: rows.results || [] });
    }
    if (url.pathname === '/credentials/delete') {
      const emp = await authenticatedEmployee(env, body.token);
      const id = String(body.credentialId || '');
      await env.PASSKEYS.prepare('DELETE FROM credentials WHERE credential_id=? AND user_id=?').bind(id, String(emp.empCode)).run();
      return reply({ ok: true });
    }
    return reply({ ok: false, error: 'Not found' }, 404);
  } catch (error) {
    return reply({ ok: false, error: String(error?.message || error).slice(0, 300) }, 400);
  }
}

export default { fetch: handle };