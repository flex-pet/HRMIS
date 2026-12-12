-- Expand challenge kinds to support per-action biometric clock-in/out.
-- Preserves existing registration/authentication challenges.
CREATE TABLE challenges_new (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('registration','authentication','punch:In','punch:Out')),
  challenge TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
INSERT INTO challenges_new (id,user_id,kind,challenge,expires_at)
SELECT id,user_id,kind,challenge,expires_at FROM challenges;
DROP TABLE challenges;
ALTER TABLE challenges_new RENAME TO challenges;
CREATE INDEX IF NOT EXISTS idx_challenges_user_kind ON challenges(user_id,kind);
CREATE INDEX IF NOT EXISTS idx_challenges_expiry ON challenges(expires_at);
