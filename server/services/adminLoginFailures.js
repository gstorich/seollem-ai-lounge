'use strict';
// Persist only keyed hashes of client addresses; limits survive API restarts.
const crypto=require('node:crypto'),db=require('./dbService'),config=require('../config');
const sql=db.sql,WINDOW=15*60000,MAX_FAILURES=5,MAX_GLOBAL_FAILURES=30;
sql.exec('CREATE TABLE IF NOT EXISTS admin_login_failures(client_hash TEXT NOT NULL,created_at INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS admin_login_failures_lookup ON admin_login_failures(client_hash,created_at); CREATE INDEX IF NOT EXISTS admin_login_failures_time ON admin_login_failures(created_at)');
const key=ip=>crypto.createHmac('sha256',config.jwtSecret).update('admin-login\0'+String(ip||'unknown')).digest('hex');
function prune(){sql.prepare('DELETE FROM admin_login_failures WHERE created_at<=?').run(Date.now()-WINDOW);}
require('./retentionWorker').startRetention('admin-login',prune);
function blocked(ip){const cutoff=Date.now()-WINDOW;return sql.prepare('SELECT count(*) n FROM admin_login_failures WHERE client_hash=? AND created_at>?').get(key(ip),cutoff).n>=MAX_FAILURES||sql.prepare('SELECT count(*) n FROM admin_login_failures WHERE created_at>?').get(cutoff).n>=MAX_GLOBAL_FAILURES;}
function failure(ip){sql.prepare('INSERT INTO admin_login_failures(client_hash,created_at) VALUES(?,?)').run(key(ip),Date.now());}
function success(ip){sql.prepare('DELETE FROM admin_login_failures WHERE client_hash=?').run(key(ip));}
module.exports={blocked,failure,success};
