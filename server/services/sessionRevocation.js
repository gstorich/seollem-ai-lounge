const crypto = require('node:crypto');
const db = require('./dbService');
db.sql.exec('CREATE TABLE IF NOT EXISTS revoked_sessions(hash TEXT PRIMARY KEY,expires_at INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS revoked_sessions_expiry ON revoked_sessions(expires_at)');
const hash = token => crypto.createHash('sha256').update(token).digest('hex');
function prune(){db.sql.prepare('DELETE FROM revoked_sessions WHERE expires_at <= ?').run(Date.now());}
require('./retentionWorker').startRetention('session-revocation',prune);
function revoke(token,expiresAt){
  prune();
  db.sql.prepare('INSERT OR REPLACE INTO revoked_sessions(hash,expires_at) VALUES(?,?)').run(hash(token),expiresAt);
}
function isRevoked(token){return Boolean(db.sql.prepare('SELECT 1 FROM revoked_sessions WHERE hash=? AND expires_at>?').get(hash(token),Date.now()));}
module.exports={revoke,isRevoked};
