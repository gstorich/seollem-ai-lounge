// RFC 6238 TOTP. Enrollment secrets never leave this API except during setup.
const crypto=require('node:crypto'),db=require('./dbService'),config=require('../config');
db.sql.exec('CREATE TABLE IF NOT EXISTS app_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL)');
const get=key=>{const row=db.sql.prepare('SELECT value FROM app_settings WHERE key=?').get(key);return row?JSON.parse(row.value):null;};
const put=(key,value)=>db.sql.prepare('INSERT OR REPLACE INTO app_settings VALUES(?,?)').run(key,JSON.stringify(value));
const key=crypto.createHash('sha256').update('azit-admin-mfa-v1:'+config.jwtSecret).digest();
function seal(secret){const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from('azit-admin-mfa'));const data=Buffer.concat([cipher.update(secret,'utf8'),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64');}
function open(value){const bytes=Buffer.from(value,'base64'),decipher=crypto.createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));decipher.setAAD(Buffer.from('azit-admin-mfa'));decipher.setAuthTag(bytes.subarray(12,28));return Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString('utf8');}
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(bytes){let bits=0,value=0,out='';for(const byte of bytes){value=(value<<8)|byte;bits+=8;while(bits>=5){out+=alphabet[(value>>>(bits-5))&31];bits-=5;}}if(bits)out+=alphabet[(value<<(5-bits))&31];return out;}
function decode(secret){let bits=0,value=0,out=[];for(const c of secret){const n=alphabet.indexOf(c);if(n<0)throw Error('INVALID_TOTP_SECRET');value=(value<<5)|n;bits+=5;if(bits>=8){out.push((value>>>(bits-8))&255);bits-=8;}}return Buffer.from(out);}
function totp(secret,seconds=Date.now()/1000,digits=6){const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(seconds/30)));const digest=crypto.createHmac('sha1',decode(secret)).update(counter).digest(),offset=digest[19]&15;return String((digest.readUInt32BE(offset)&0x7fffffff)%(10**digits)).padStart(digits,'0');}
function matchedStep(secret,input,now=Date.now()){if(typeof input!=='string'||!/^\d{6}$/.test(input.trim()))return null;const step=Math.floor(now/30000);for(const n of [step,step-1,step+1])if(crypto.timingSafeEqual(Buffer.from(totp(secret,n*30)),Buffer.from(input.trim())))return n;return null;}
function state(){return get('admin_mfa');}
function version(){return state()?.version||'legacy';}
function status(){const s=state();return {enabled:Boolean(s?.enabled),enabledAt:s?.enabledAt||null,recoveryRemaining:s?.recoveryHashes?.length||0};}
function claims(){const s=state();return {mfaVersion:s?.version||'legacy',...(s?.enabled?{mfa:true}:{})};}
function validSession(decoded){const s=state();return (decoded.mfaVersion||'legacy')===(s?.version||'legacy')&&(!s?.enabled||decoded.mfa===true);}
const hash=value=>crypto.createHash('sha256').update('azit-admin-recovery:'+String(value).trim().toUpperCase()).digest('hex');
function recovery(){const codes=Array.from({length:8},()=> 'AZIT-'+crypto.randomBytes(12).toString('hex').toUpperCase());return {codes,hashes:codes.map(hash)};}
function setup(){if(state()?.enabled)throw Error('MFA_ALREADY_ENABLED');const secret=base32(crypto.randomBytes(20)),expiresAt=Date.now()+600000;put('admin_mfa_pending',{secret:seal(secret),expiresAt});return {secret,expiresAt,uri:'otpauth://totp/AzitChat:operator?secret='+secret+'&issuer=AzitChat&algorithm=SHA1&digits=6&period=30'};}
function enable(code){return db.transaction(()=>{if(state()?.enabled)throw Error('MFA_ALREADY_ENABLED');const pending=get('admin_mfa_pending');if(!pending||pending.expiresAt<Date.now())throw Error('MFA_SETUP_EXPIRED');const step=matchedStep(open(pending.secret),code);if(step===null)throw Error('MFA_INVALID_CODE');const r=recovery();put('admin_mfa',{enabled:true,secret:pending.secret,enabledAt:Date.now(),lastStep:step,version:crypto.randomUUID(),recoveryHashes:r.hashes});db.sql.prepare('DELETE FROM app_settings WHERE key=?').run('admin_mfa_pending');return {recoveryCodes:r.codes};});}
function consume(s,code){if(!s?.enabled)return true;const step=matchedStep(open(s.secret),code);if(step!==null&&step>(s.lastStep??-1)){s.lastStep=step;put('admin_mfa',s);return true;}const hashed=typeof code==='string'&&code.length<=80?hash(code):null,index=hashed?s.recoveryHashes.indexOf(hashed):-1;if(index<0)return false;s.recoveryHashes.splice(index,1);put('admin_mfa',s);return true;}
function verify(code){return db.transaction(()=>consume(state(),code));}
function disable(code){return db.transaction(()=>{if(!state()?.enabled||!consume(state(),code))throw Error('MFA_INVALID_CODE');put('admin_mfa',{enabled:false,version:crypto.randomUUID()});db.sql.prepare('DELETE FROM app_settings WHERE key=?').run('admin_mfa_pending');});}
function rotateRecovery(code){return db.transaction(()=>{if(!state()?.enabled||!consume(state(),code))throw Error('MFA_INVALID_CODE');const s=state(),r=recovery();s.recoveryHashes=r.hashes;s.version=crypto.randomUUID();put('admin_mfa',s);return {recoveryCodes:r.codes};});}
module.exports={status,claims,validSession,setup,enable,verify,disable,rotateRecovery,totp,version};
