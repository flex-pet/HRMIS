CREATE TABLE IF NOT EXISTS credentials (
 credential_id TEXT PRIMARY KEY NOT NULL, user_id TEXT NOT NULL, public_key TEXT NOT NULL,
 counter INTEGER NOT NULL DEFAULT 0, transports TEXT NOT NULL DEFAULT '[]',
 device_type TEXT NOT NULL DEFAULT '', backed_up INTEGER NOT NULL DEFAULT 0,
 created_at INTEGER NOT NULL, last_used_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_credentials_user_id ON credentials(user_id);
CREATE TABLE IF NOT EXISTS challenges (
 id TEXT PRIMARY KEY NOT NULL, user_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('registration','authentication','punch:In','punch:Out')),
 challenge TEXT NOT NULL, expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_challenges_user_kind ON challenges(user_id,kind);
CREATE INDEX IF NOT EXISTS idx_challenges_expiry ON challenges(expires_at);
