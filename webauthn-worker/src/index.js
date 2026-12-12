import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse,
} from '@simplewebauthn/server';

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
const CHALLENGE_TTL = 300;
const MAX_BODY = 128 * 1024;

function b64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
function fromB64url(s) {
  s = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const raw = atob(s);
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}
function cors(request, env) {
  const origin = request.headers.get('Origin') || '';
  if (origin !== env.ALLOWED_ORIGIN) return null;
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
    'access-control-max-age': '600',
    'vary': 'Origin',
  };
}
async function bodyJson(request) {
  const text = await request.text();
  if (text.length > MAX_BODY) throw new Error('Request too large');
  return JSON.parse(text || '{}');
}
async function gas(env, payload) {
  const r = await fetch(env.GAS_WEB_APP_URL, {
    method: 'POST',
    headers: { 'content-type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
  });
  if (!r.ok) throw new Error('Employee service unavailable');
  const data = await r.json();
  if (!data || data.ok !== true) throw new Error((data && data.error) || 'Request rejected');
  return data;
}
async function saveChallenge(db, id, userId, kind, challenge) {
  await db.prepare('INSERT INTO challenges (id,user_id,kind,challenge,expires_at) VALUES (?,?,?,?,?)')
    .bind(id, userId, kind, challenge, Math.floor(Date.now() / 1000) + CHALLENGE_TTL).run();
}
async function takeChallenge(db, id, kind) {
  const row = await db.prepare('SELECT id,user_id,challenge,expires_at FROM challenges WHERE id=? AND kind=?')
    .bind(id, kind).first();
  if (!row || row.expires_at < Math.floor(Date.now() / 1000)) {
    if (row) await db.prepare('DELETE FROM challenges WHERE id=?').bind(id).run();
    throw new Error('Challenge expired. Please try again.');
  }
  await db.prepare('DELETE FROM challenges WHERE id=?').bind(id).run();
  return row;
}
async function issueTicket(env, empCode) {
  const now = Math.floor(Date.now() / 1000);
  const payload = { sub: empCode, iat: now, exp: now + 60, jti: crypto.randomUUID() };
  const ticket = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.GAS_BRIDGE_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(ticket)));
  return gas(env, { action: 'webauthnIssueSession', ticket, signature: b64url(sig) });
}
async function handle(request, env) {
  const url = new URL(request.url), body = await bodyJson(request), db = env.PASSKEYS;
  const rpID = env.RP_ID || 'flex-pet.github.io';
  const origin = env.ALLOWED_ORIGIN || 'https://flex-pet.github.io';

  if (url.pathname === '/register/options') {
    const user = await gas(env, { action: 'webauthnAuthorize', token: body.token });
    const empCode = String(user.empCode || '').trim();
    if (!empCode) throw new Error('Unable to identify signed-in employee');
    const existing = await db.prepare('SELECT credential_id,transports FROM credentials WHERE user_id=?').bind(empCode).all();
    const options = await generateRegistrationOptions({
      rpName: 'Flex PET Employee Portal', rpID,
      userID: new TextEncoder().encode(empCode), userName: empCode,
      userDisplayName: String(user.displayName || empCode).slice(0, 64),
      attestationType: 'none', timeout: 60000,
      excludeCredentials: (existing.results || []).map(x => ({ id: x.credential_id, transports: JSON.parse(x.transports || '[]') })),
      authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' },
      supportedAlgorithmIDs: [-7, -257],
    });
    const challengeId = crypto.randomUUID();
    await saveChallenge(db, challengeId, empCode, 'registration', options.challenge);
    return json({ ok: true, challengeId, options });
  }

  if (url.pathname === '/register/verify') {
    const user = await gas(env, { action: 'webauthnAuthorize', token: body.token });
    const challenge = await takeChallenge(db, String(body.challengeId || ''), 'registration');
    const empCode = String(user.empCode || '').trim();
    if (!empCode || empCode !== challenge.user_id) throw new Error('Signed-in account changed. Please restart.');
    const verification = await verifyRegistrationResponse({
      response: body.credential, expectedChallenge: challenge.challenge,
      expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
      supportedAlgorithmIDs: [-7, -257],
    });
    if (!verification.verified || !verification.registrationInfo) throw new Error('Passkey registration could not be verified');
    const info = verification.registrationInfo, credential = info.credential;
    await db.prepare(`INSERT INTO credentials
      (credential_id,user_id,public_key,counter,transports,device_type,backed_up,created_at)
      VALUES (?,?,?,?,?,?,?,?)`)
      .bind(credential.id, empCode, b64url(credential.publicKey), credential.counter,
        JSON.stringify(credential.transports || body.credential.response.transports || []),
        info.credentialDeviceType || '', info.credentialBackedUp ? 1 : 0, Math.floor(Date.now() / 1000)).run();
    return json({ ok: true });
  }

  if (url.pathname === '/login/options') {
    const empCode = String(body.empCode || '').trim();
    if (!empCode || empCode.length > 40) throw new Error('Enter your employee code and try again');
    const rows = await db.prepare('SELECT credential_id,transports FROM credentials WHERE user_id=?').bind(empCode).all();
    if (!rows.results || !rows.results.length) throw new Error('Passkey sign-in is unavailable. Please use your PIN.');
    const options = await generateAuthenticationOptions({
      rpID, timeout: 60000, userVerification: 'required',
      allowCredentials: rows.results.map(x => ({ id: x.credential_id, transports: JSON.parse(x.transports || '[]') })),
    });
    const challengeId = crypto.randomUUID();
    await saveChallenge(db, challengeId, empCode, 'authentication', options.challenge);
    return json({ ok: true, challengeId, options });
  }

  if (url.pathname === '/login/verify') {
    const challenge = await takeChallenge(db, String(body.challengeId || ''), 'authentication');
    const credentialId = String((body.credential && body.credential.id) || '');
    const saved = await db.prepare('SELECT credential_id,user_id,public_key,counter,transports FROM credentials WHERE credential_id=? AND user_id=?')
      .bind(credentialId, challenge.user_id).first();
    if (!saved) throw new Error('Passkey not recognized. Sign in with PIN.');
    const verification = await verifyAuthenticationResponse({
      response: body.credential, expectedChallenge: challenge.challenge,
      expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
      credential: { id: saved.credential_id, publicKey: fromB64url(saved.public_key), counter: saved.counter, transports: JSON.parse(saved.transports || '[]') },
    });
    if (!verification.verified) throw new Error('Passkey verification failed');
    await db.prepare('UPDATE credentials SET counter=?,last_used_at=? WHERE credential_id=?')
      .bind(verification.authenticationInfo.newCounter, Math.floor(Date.now() / 1000), saved.credential_id).run();
    return json(await issueTicket(env, saved.user_id));
  }

  if (url.pathname === '/credentials/list') {
    const user = await gas(env, { action: 'webauthnAuthorize', token: body.token });
    const rows = await db.prepare('SELECT credential_id,created_at,last_used_at,device_type,backed_up FROM credentials WHERE user_id=? ORDER BY created_at DESC')
      .bind(String(user.empCode)).all();
    return json({ ok: true, credentials: rows.results || [] });
  }

  if (url.pathname === '/credentials/remove') {
    const user = await gas(env, { action: 'webauthnAuthorize', token: body.token });
    const result = await db.prepare('DELETE FROM credentials WHERE credential_id=? AND user_id=?')
      .bind(String(body.credentialId || ''), String(user.empCode)).run();
    return json({ ok: true, removed: result.meta.changes > 0 });
  }
  return json({ ok: false, error: 'Not found' }, 404);
}

export default {
  async fetch(request, env) {
    const headers = cors(request, env);
    if (!headers) return json({ ok: false, error: 'Origin not allowed' }, 403);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
    try {
      const response = await handle(request, env), merged = new Headers(response.headers);
      for (const [k, v] of Object.entries(headers)) merged.set(k, v);
      return new Response(response.body, { status: response.status, headers: merged });
    } catch (e) {
      const response = json({ ok: false, error: String(e && e.message || 'Request failed').slice(0, 220) }, 400);
      const merged = new Headers(response.headers);
      for (const [k, v] of Object.entries(headers)) merged.set(k, v);
      return new Response(response.body, { status: response.status, headers: merged });
    }
  },
};