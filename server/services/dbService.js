const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const config = require('../config');
// Retain only public landing routes and referrer origin; URL queries can contain private data.
const acquisitionPaths = new Set(['/', '/guide', '/about', '/brand', '/support', '/privacy', '/terms', '/refund', '/products', '/verification', '/billing', '/safety', '/policies']);
function acquisitionReferrer(value) {
  if (!value || typeof value !== 'string') return null;
  try { const u = new URL(value); return ['http:', 'https:'].includes(u.protocol) ? u.origin + '/' : null; } catch { return null; }
}
function acquisitionLanding(value) {
  if (!value || typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return null;
  try { const u = new URL(value, 'https://azitchat.com'); return u.origin === 'https://azitchat.com' && acquisitionPaths.has(u.pathname) ? u.pathname : null; } catch { return null; }
}
const sqliteFile = config.sqliteFile;
fs.mkdirSync(path.dirname(sqliteFile), { recursive: true, mode: 0o700 });
const sql = new DatabaseSync(sqliteFile);
sql.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, phone TEXT UNIQUE, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS account_message_versions(user_id TEXT PRIMARY KEY,version INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS room_deletions(user_id TEXT NOT NULL,character_id TEXT NOT NULL,deleted_at INTEGER NOT NULL,reopened_at INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(user_id,character_id));
CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS aliases (old_id TEXT PRIMARY KEY, new_id TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS otp_challenges (
 id TEXT PRIMARY KEY, phone TEXT NOT NULL, session_id TEXT NOT NULL, ip TEXT NOT NULL,
 digest TEXT NOT NULL, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL, provider_id TEXT);
CREATE INDEX IF NOT EXISTS otp_phone_time ON otp_challenges(phone,created_at);
CREATE INDEX IF NOT EXISTS otp_ip_time ON otp_challenges(ip,created_at);
CREATE TABLE IF NOT EXISTS ledger (id INTEGER PRIMARY KEY, user_id TEXT NOT NULL,
 delta INTEGER NOT NULL, reason TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS chat_requests (user_id TEXT NOT NULL, request_id TEXT NOT NULL,
 data TEXT NOT NULL, PRIMARY KEY(user_id,request_id));
CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS conversation_messages(user_id TEXT NOT NULL,character_id TEXT NOT NULL,message_id TEXT NOT NULL,data TEXT NOT NULL,created_at INTEGER NOT NULL,PRIMARY KEY(user_id,character_id,message_id));
CREATE TABLE IF NOT EXISTS archive_message_refs(user_id TEXT NOT NULL,character_id TEXT NOT NULL,message_id TEXT NOT NULL,object_key TEXT NOT NULL,entry_index INTEGER NOT NULL,PRIMARY KEY(user_id,character_id,message_id));
CREATE TABLE IF NOT EXISTS archive_objects(object_key TEXT PRIMARY KEY,sha256 TEXT NOT NULL,message_count INTEGER NOT NULL,verified_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS conversation_state(user_id TEXT NOT NULL,character_id TEXT NOT NULL,data TEXT,last_reply_id TEXT,revision INTEGER NOT NULL DEFAULT 0,updated_at INTEGER NOT NULL,PRIMARY KEY(user_id,character_id));
CREATE TABLE IF NOT EXISTS conversation_memory_items(user_id TEXT NOT NULL,character_id TEXT NOT NULL,note_id TEXT NOT NULL,kind TEXT NOT NULL,data TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,retired_source_id TEXT,created_at INTEGER NOT NULL,PRIMARY KEY(user_id,character_id,note_id));
CREATE TABLE IF NOT EXISTS conversation_state_events(user_id TEXT NOT NULL,character_id TEXT NOT NULL,reply_id TEXT NOT NULL,data TEXT NOT NULL,created_at INTEGER NOT NULL,PRIMARY KEY(user_id,character_id,reply_id));
CREATE TABLE IF NOT EXISTS match_recommendations(id TEXT PRIMARY KEY, user_id TEXT NOT NULL, character_id TEXT NOT NULL, mode TEXT NOT NULL, filter_applied TEXT, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS pending_matches(user_id TEXT PRIMARY KEY,character_id TEXT NOT NULL,created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS match_rec_time ON match_recommendations(created_at);
CREATE INDEX IF NOT EXISTS conversation_message_lookup ON conversation_messages(user_id,message_id);
CREATE INDEX IF NOT EXISTS chat_closed_replies ON chat_requests(user_id,json_extract(data,'$.replyId')) WHERE json_extract(data,'$.roomLeft')=1 AND json_extract(data,'$.success')=1;
CREATE INDEX IF NOT EXISTS conversation_time ON conversation_messages(created_at,user_id,character_id);
CREATE TABLE IF NOT EXISTS device_profiles (device_id TEXT PRIMARY KEY, current_user_id TEXT NOT NULL, initial_user_id TEXT NOT NULL, welcome_granted INTEGER NOT NULL DEFAULT 1, ip TEXT, user_agent TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS device_profiles_current_user ON device_profiles(current_user_id);
CREATE TABLE IF NOT EXISTS user_acquisitions (
  user_id TEXT PRIMARY KEY,
  device_id TEXT,
  utm_source TEXT NOT NULL DEFAULT 'direct',
  utm_medium TEXT NOT NULL DEFAULT 'none',
  utm_campaign TEXT,
  utm_content TEXT,
  utm_term TEXT,
  fbclid TEXT,
  gclid TEXT,
  referrer TEXT,
  landing_path TEXT,
  ip TEXT,
  user_agent TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS user_acq_source ON user_acquisitions(utm_source, created_at);
CREATE INDEX IF NOT EXISTS user_acq_campaign ON user_acquisitions(utm_campaign, created_at);
CREATE INDEX IF NOT EXISTS user_acq_time ON user_acquisitions(created_at);
CREATE TABLE IF NOT EXISTS site_visits (
  id TEXT PRIMARY KEY,
  device_id TEXT,
  user_id TEXT,
  utm_source TEXT NOT NULL DEFAULT 'direct',
  utm_medium TEXT NOT NULL DEFAULT 'none',
  utm_campaign TEXT,
  utm_content TEXT,
  utm_term TEXT,
  fbclid TEXT,
  gclid TEXT,
  referrer TEXT,
  landing_path TEXT,
  bounced INTEGER NOT NULL DEFAULT 1,
  ip TEXT,
  user_agent TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS site_visits_source ON site_visits(utm_source, created_at);
CREATE INDEX IF NOT EXISTS site_visits_campaign ON site_visits(utm_campaign, created_at);
CREATE INDEX IF NOT EXISTS site_visits_time ON site_visits(created_at);
CREATE INDEX IF NOT EXISTS site_visits_device ON site_visits(device_id);`);
const { createWallet, units } = require('./heartWallet');
const wallet = createWallet(sql);
function transaction(fn) {
  if (sql.isTransaction) return fn();
  sql.exec('BEGIN IMMEDIATE');
  try { const value = fn(); sql.exec('COMMIT'); return value; }
  catch (error) { sql.exec('ROLLBACK'); throw error; }
}
function getUser(id) {
  const user=wallet.expire(id);
  return user&&Object.keys(user.savedRooms||{}).length>100?transaction(()=>putUser(user)):user;
}
function deletedRoomIds(id){return sql.prepare('SELECT character_id FROM room_deletions WHERE user_id=? AND reopened_at<=deleted_at').all(resolveUserId(id)).map(r=>r.character_id);}
function markRoomDeleted(id,characterId){
  id=resolveUserId(id);const previous=sql.prepare('SELECT deleted_at,reopened_at FROM room_deletions WHERE user_id=? AND character_id=?').get(id,characterId);
  // A delete and reopen may both happen within one millisecond. Give every
  // deletion a distinct boundary so readers can detect the intervening change.
  const now=Math.max(Date.now(),previous?Math.max(previous.deleted_at,previous.reopened_at)+1:0);
  sql.prepare('INSERT INTO room_deletions VALUES(?,?,?,0) ON CONFLICT(user_id,character_id) DO UPDATE SET deleted_at=excluded.deleted_at,reopened_at=0').run(id,characterId,now);
  sql.prepare('DELETE FROM conversation_memory_items WHERE user_id=? AND character_id=?').run(id,characterId);
  sql.prepare('DELETE FROM conversation_state_events WHERE user_id=? AND character_id=?').run(id,characterId);
  sql.prepare('INSERT INTO conversation_state VALUES(?,?,NULL,NULL,1,?) ON CONFLICT(user_id,character_id) DO UPDATE SET data=NULL,last_reply_id=NULL,revision=revision+1,updated_at=excluded.updated_at').run(id,characterId,now);
  // Also safe during startup migration, before proactive services initialize.
  if(sql.prepare("SELECT 1 FROM sqlite_master WHERE name='proactive_jobs'").get())sql.prepare('DELETE FROM proactive_jobs WHERE user_id=? AND character_id=?').run(id,characterId);
  if(sql.prepare("SELECT 1 FROM sqlite_master WHERE name='proactive_deliveries'").get())sql.prepare("UPDATE proactive_deliveries SET push_status='cancelled' WHERE user_id=? AND character_id=? AND push_status='pending'").run(id,characterId);
}
function archiveRooms(user) {
  const insert=sql.prepare('INSERT OR IGNORE INTO conversation_messages VALUES(?,?,?,?,?)');
  for(const [characterId,room] of Object.entries(user.savedRooms||{}))for(const message of room.messages||[]){
    if(!message.id || !['user','ai','system'].includes(message.sender))continue;
    const result=insert.run(user.id,characterId,String(message.id),JSON.stringify(message),Number.isFinite(message.createdAt)?message.createdAt:(room.firstMetAt||user.createdAt||0));
    if(result.changes)sql.prepare('INSERT INTO account_message_versions VALUES(?,1) ON CONFLICT(user_id) DO UPDATE SET version=version+1').run(user.id);
  }
}
function putUser(user) {
  user.savedRooms={...user.savedRooms};
  for(const id of deletedRoomIds(user.id))delete user.savedRooms[id];
  // Reopened rooms can be merged with an older guest/device snapshot. Keep
  // only messages after the deletion boundary in the working history too.
  const boundaries=new Map(sql.prepare('SELECT character_id,deleted_at FROM room_deletions WHERE user_id=?').all(user.id).map(row=>[row.character_id,row.deleted_at]));
  for(const [characterId,room] of Object.entries(user.savedRooms)){
    const deletedAt=boundaries.get(characterId);
    if(deletedAt===undefined||!Array.isArray(room?.messages))continue;
    const candidates=room.messages.filter(message=>message&&typeof message.id==='string'&&Number.isFinite(message.createdAt)&&message.createdAt>deletedAt);
    const known=new Map();
    for(let offset=0;offset<candidates.length;offset+=100){
      const ids=candidates.slice(offset,offset+100).map(message=>message.id);
      const rows=sql.prepare(`SELECT message_id,created_at FROM conversation_messages WHERE user_id=? AND character_id=? AND message_id IN (${ids.map(()=>'?').join(',')})`).all(user.id,characterId,...ids);
      for(const row of rows)known.set(row.message_id,row.created_at);
    }
    user.savedRooms[characterId]={...room,messages:candidates.filter(message=>!known.has(message.id)||known.get(message.id)>deletedAt)};
  }
  archiveRooms(user);
  for(const id of require('../../roomList').trimRooms(user.savedRooms))markRoomDeleted(user.id,id);
  user.savedRooms=Object.fromEntries(Object.entries(user.savedRooms||{}).map(([id,room])=>[id,{...room,messages:(room.messages||[]).slice(-120)}]));
  user.updatedAt = Date.now();
  sql.prepare('INSERT INTO users(id,phone,data) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET phone=excluded.phone,data=excluded.data')
    .run(user.id, user.phone || null, JSON.stringify(user));
  return user;
}
function createUser(data) {
  return transaction(() => {
    const user = { phone: null, hearts: config.defaultGuestHearts, isVipUnlimited: false, phoneBonusClaimed: false,
      unlockedMedia: {}, metCharIds: [], savedRooms: {}, matchFilter: { ages: [], traits: [], regions: [] },
      createdAt: Date.now(), ...data };
    if (getUser(user.id)) throw new Error('Account already exists');
    const amount = units(user.hearts);
    putUser({ ...user, hearts: 0 });
    wallet.create(user.id, amount, user.createdAt);
    return getUser(user.id);
  });
}
function updateUser(id, updates) {
  return transaction(() => {
    let user = getUser(id);
    if (!user) return null;
    const { hearts, ...rest } = updates;
    if (hearts !== undefined) user = wallet.change(id, units(hearts) - units(user.hearts), 'account_adjustment');
    return putUser({ ...user, ...rest, hearts: user.hearts, id: user.id });
  });
}
function resolveUserId(id) {
  return sql.prepare('SELECT new_id FROM aliases WHERE old_id=?').get(id)?.new_id || id;
}
function mergeRooms(left = {}, right = {}) {
  const out = { ...left };
  for (const [id, room] of Object.entries(right)) {
    const prev = out[id] || {};
    const messages = new Map((prev.messages || []).map(m => [m.id, m]));
    for (const m of room.messages || []) {
      if (!m || !m.id) continue;
      // A previously saved message is immutable; later snapshots cannot rewrite it.
      if (messages.has(m.id)) {
        if (m.unread === false) messages.set(m.id, { ...messages.get(m.id), unread: false });
        continue;
      }
      // Deduplicate replyId vs replyId_0 variant for AI messages
      if (m.sender === 'ai' && typeof m.text === 'string') {
        const baseId = m.id.replace(/_\d+$/, '');
        if (baseId !== m.id && messages.has(baseId)) {
          const existing = messages.get(baseId);
          if (existing.sender === 'ai' && existing.text === m.text) continue;
        }
        const suffixedId = m.id + '_0';
        if (messages.has(suffixedId)) {
          const existing = messages.get(suffixedId);
          if (existing.sender === 'ai' && existing.text === m.text) {
            messages.delete(suffixedId);
          }
        }
      }
      messages.set(m.id, m);
    }
    out[id] = { ...prev, ...room, roomLeft: Boolean(prev.roomLeft || room.roomLeft), messages: [...messages.values()].sort((a,b) => (a.createdAt || 0) - (b.createdAt || 0)) };
  }
  return out;
}
// Migration is atomic, and never overwrites a database once imported.
if (!sql.prepare("SELECT value FROM metadata WHERE key='json_imported'").get()) {
  transaction(() => {
    if (fs.existsSync(config.databaseFile)) {
      const legacy = JSON.parse(fs.readFileSync(config.databaseFile, 'utf8'));
      for (const user of Object.values(legacy.users || {})) {
        if (!getUser(user.id)) createUser(user);
      }
      for (const order of Object.values(legacy.orders || {})) sql.prepare('INSERT OR IGNORE INTO orders VALUES(?,?)').run(order.id, JSON.stringify(order));
    }
    sql.prepare('INSERT INTO metadata VALUES(?,?)').run('json_imported', new Date().toISOString());
  });
}
// Backfill currently retained chats once. Already deleted historical messages cannot be reconstructed.
if (!sql.prepare("SELECT 1 FROM metadata WHERE key='conversation_archive_v1'").get()) transaction(()=>{
  for(const row of sql.prepare('SELECT data FROM users').all())archiveRooms(JSON.parse(row.data));
  sql.prepare("INSERT INTO metadata VALUES('conversation_archive_v1',?)").run(new Date().toISOString());
});

if(!sql.prepare("SELECT 1 FROM metadata WHERE key='room_limit_100_v1'").get())transaction(()=>{
  for(const row of sql.prepare("SELECT data FROM users WHERE (SELECT count(*) FROM json_each(users.data,'$.savedRooms'))>100").all())putUser(JSON.parse(row.data));
  sql.prepare("INSERT INTO metadata VALUES('room_limit_100_v1',?)").run(new Date().toISOString());
});

module.exports = {
  transaction, getUser, createUser, updateUser, mergeRooms, resolveUserId,
  deletedRoomIds,
  isRoomDeleted(id,characterId){const row=sql.prepare('SELECT deleted_at,reopened_at FROM room_deletions WHERE user_id=? AND character_id=?').get(resolveUserId(id),characterId);return Boolean(row&&row.reopened_at<=row.deleted_at);},
  reopenRoom(id,characterId){sql.prepare('UPDATE room_deletions SET reopened_at=MAX(?,deleted_at+1) WHERE user_id=? AND character_id=?').run(Date.now(),resolveUserId(id),characterId);},
  deleteRoom(id,characterId){return transaction(()=>{const user=getUser(id);markRoomDeleted(user.id,characterId);delete user.savedRooms[characterId];return putUser(user);});},
  sql, // Internal service queries only; never expose a client SQL endpoint.
  creditHearts(id, hearts, reason, acquiredAt = Date.now(), customExpiresAt = null) {
    return wallet.change(id, units(hearts), reason, acquiredAt, customExpiresAt);
  },
  grantDailyFreeHeartsIfNeeded(userId, now = Date.now()) {
    userId = resolveUserId(userId);
    const user = getUser(userId);
    // 가입한 사람 (휴대폰 번호가 연동된 회원)에게만 일일 하트 지급
    if (!user || !user.phone) {
      return { granted: false, reason: 'NOT_MEMBER' };
    }
    const heartWallet = require('./heartWallet');
    const todayStr = heartWallet.getKstDateString(now);
    const startOfDay = heartWallet.getStartOfDayKst(now);
    const endOfDay = heartWallet.getEndOfDayKst(now);

    return transaction(() => {
      const u = getUser(userId);
      if (!u || !u.phone) return { granted: false, reason: 'NOT_MEMBER' };
      // Members who joined under a limited daily grant get it for their first N KST days.
      const days = config.dailyFreeHeartsDays;
      let daysLeft = null; // grant days left including today; null = no limit
      if (days && Number.isSafeInteger(u.memberSince) && u.dailyFreeHeartsDays) {
        const lastDay = heartWallet.getStartOfDayKst(u.memberSince) + Math.min(days, u.dailyFreeHeartsDays) * 86400000;
        if (now >= lastDay) return { granted: false, reason: 'DAILY_PERIOD_ENDED', hearts: u.hearts };
        daysLeft = Math.ceil((lastDay - now) / 86400000);
      }

      // 오늘 이미 지급받았는지 확인 (acquired_at이 오늘 KST 자정 이후이고 reason이 'daily_free')
      const existing = sql.prepare(
        "SELECT 1 FROM heart_grants WHERE user_id=? AND reason='daily_free' AND acquired_at>=? AND acquired_at<?"
      ).get(u.id, startOfDay, endOfDay);
      if (existing) {
        return { granted: false, reason: 'ALREADY_GRANTED_TODAY', hearts: u.hearts };
      }

      const dailyAmount = config.dailyFreeHearts;
      if (dailyAmount <= 0) return { granted: false, reason: 'DAILY_AMOUNT_ZERO', hearts: u.hearts };

      // 당일에만 사용 가능: expiresAt은 오늘 KST 자정(익일 00:00:00 KST)
      const expiresAt = endOfDay;
      wallet.change(u.id, units(dailyAmount), 'daily_free', now, expiresAt);
      updateUser(u.id, { lastDailyHeartDate: todayStr });

      const updated = getUser(u.id);
      return {
        granted: true,
        amount: dailyAmount,
        daysLeft,
        hearts: updated.hearts,
        expiresAt
      };
    });
  },
  getHeartSummary: wallet.summary, getHeartGrants: wallet.grants,
  expireHearts: wallet.expireAll, startHeartExpiryWorker: wallet.startWorker,
  findUserByPhone(phone) { const row = sql.prepare('SELECT id FROM users WHERE phone=?').get(phone); return row ? getUser(row.id) : null; },
  linkPhone(sessionId, phone) {
    return transaction(() => {
      const guest = getUser(sessionId);
      if (!guest || (guest.phone && guest.phone !== phone)) throw new Error('Invalid account transition');
      let user = module.exports.findUserByPhone(phone);
      let bonusAwarded = false;
      if (!user) {
        user = { ...guest, id: phone, phone, phoneBonusClaimed: true,
          hearts: guest.hearts, memberSince: Date.now() };
        // Record the daily-grant terms this member joined under.
        if (config.dailyFreeHeartsDays) user.dailyFreeHeartsDays = config.dailyFreeHeartsDays;
        // Create an empty destination wallet before moving the guest's original grants.
        putUser({ ...user, hearts: 0 });
        wallet.create(user.id, 0, Date.now());
        bonusAwarded = true;
      } else if (user.id !== sessionId) {
        // Never discard a guest message merely because its ID already exists
        // in the member account with different stored content or timestamp.
        // A hot/cold representation mismatch is ambiguous and must also be
        // reviewed rather than assumed equivalent.
        const conflict=sql.prepare(`SELECT 1 FROM conversation_messages source JOIN conversation_messages destination
          ON destination.user_id=? AND destination.character_id=source.character_id AND destination.message_id=source.message_id
          LEFT JOIN archive_message_refs source_ref ON source_ref.user_id=source.user_id AND source_ref.character_id=source.character_id AND source_ref.message_id=source.message_id
          LEFT JOIN archive_message_refs dest_ref ON dest_ref.user_id=destination.user_id AND dest_ref.character_id=destination.character_id AND dest_ref.message_id=destination.message_id
          WHERE source.user_id=? AND (source.created_at<>destination.created_at OR source.data<>destination.data OR
            (json_extract(source.data,'$.archiveCold')=1 AND (source_ref.object_key IS NULL OR dest_ref.object_key IS NULL OR
             source_ref.object_key<>dest_ref.object_key OR source_ref.entry_index<>dest_ref.entry_index))) LIMIT 1`).get(user.id,sessionId);
        if(conflict)throw Object.assign(Error('ACCOUNT_MESSAGE_CONFLICT'),{code:'ACCOUNT_MESSAGE_CONFLICT'});
        user.savedRooms = mergeRooms(user.savedRooms, guest.savedRooms);
        if(guest.legalAcceptance?.acceptedAt>(user.legalAcceptance?.acceptedAt||0))user.legalAcceptance=guest.legalAcceptance;
        user.metCharIds = [...new Set([...(user.metCharIds || []), ...(guest.metCharIds || [])])];
        if (guest.acquisition && !user.acquisition) user.acquisition = guest.acquisition;
        // Keep the existing member's balance. Guest resets cannot mint new currency.

      }
      if (user.id !== sessionId) {
        // A summary can contain facts from earlier messages without preserving
        // their individual sources. It is safe to merge only from an account
        // that has itself observed the latest deletion for that room.
        const markers=sql.prepare('SELECT user_id,character_id,deleted_at FROM room_deletions WHERE user_id IN (?,?)').all(user.id,sessionId);
        const rooms=new Map();
        for(const marker of markers){if(!rooms.has(marker.character_id))rooms.set(marker.character_id,{});rooms.get(marker.character_id)[marker.user_id===user.id?'member':'guest']=marker.deleted_at;}
        const clearNotes=sql.prepare('DELETE FROM conversation_memory_items WHERE user_id=? AND character_id=?');
        const clearEvents=sql.prepare('DELETE FROM conversation_state_events WHERE user_id=? AND character_id=?');
        const dropGuestState=sql.prepare('DELETE FROM conversation_state WHERE user_id=? AND character_id=?');
        const resetMemberState=sql.prepare('UPDATE conversation_state SET data=NULL,last_reply_id=NULL,revision=revision+1,updated_at=? WHERE user_id=? AND character_id=?');
        for(const [characterId,marks] of rooms){
          const latest=Math.max(marks.member??-1,marks.guest??-1);
          if((marks.member??-1)<latest){clearNotes.run(user.id,characterId);clearEvents.run(user.id,characterId);resetMemberState.run(latest,user.id,characterId);}
          if((marks.guest??-1)<latest){clearNotes.run(sessionId,characterId);clearEvents.run(sessionId,characterId);dropGuestState.run(sessionId,characterId);}
        }
        wallet.transfer(sessionId, user.id, bonusAwarded);
        sql.prepare('DELETE FROM users WHERE id=?').run(sessionId);
        sql.prepare('INSERT OR REPLACE INTO aliases VALUES(?,?)').run(sessionId, user.id);
        sql.prepare(`INSERT INTO room_deletions SELECT ?,character_id,deleted_at,reopened_at FROM room_deletions WHERE user_id=?
          ON CONFLICT(user_id,character_id) DO UPDATE SET reopened_at=CASE WHEN excluded.deleted_at>room_deletions.deleted_at THEN excluded.reopened_at WHEN excluded.deleted_at=room_deletions.deleted_at THEN MAX(room_deletions.reopened_at,excluded.reopened_at) ELSE room_deletions.reopened_at END,deleted_at=MAX(room_deletions.deleted_at,excluded.deleted_at)`).run(user.id,sessionId);
        sql.prepare('DELETE FROM room_deletions WHERE user_id=?').run(sessionId);
        sql.prepare('INSERT OR IGNORE INTO conversation_messages SELECT ?,character_id,message_id,data,created_at FROM conversation_messages WHERE user_id=?').run(user.id,sessionId);
        sql.prepare('DELETE FROM conversation_messages WHERE user_id=?').run(sessionId);
        sql.prepare('INSERT OR IGNORE INTO archive_message_refs SELECT ?,character_id,message_id,object_key,entry_index FROM archive_message_refs WHERE user_id=?').run(user.id,sessionId);
        sql.prepare('DELETE FROM archive_message_refs WHERE user_id=?').run(sessionId);
        sql.prepare(`INSERT INTO conversation_state SELECT ?,character_id,data,last_reply_id,revision+1,updated_at FROM conversation_state WHERE user_id=?
          ON CONFLICT(user_id,character_id) DO UPDATE SET
          data=CASE WHEN excluded.updated_at>conversation_state.updated_at THEN excluded.data ELSE conversation_state.data END,
          last_reply_id=CASE WHEN excluded.updated_at>conversation_state.updated_at THEN excluded.last_reply_id ELSE conversation_state.last_reply_id END,
          revision=MAX(conversation_state.revision,excluded.revision)+1,updated_at=MAX(conversation_state.updated_at,excluded.updated_at)`).run(user.id,sessionId);
        sql.prepare('DELETE FROM conversation_state WHERE user_id=?').run(sessionId);
        sql.prepare('INSERT OR IGNORE INTO conversation_memory_items SELECT ?,character_id,note_id,kind,data,active,retired_source_id,created_at FROM conversation_memory_items WHERE user_id=?').run(user.id,sessionId);
        sql.prepare('DELETE FROM conversation_memory_items WHERE user_id=?').run(sessionId);
        sql.prepare('INSERT OR IGNORE INTO conversation_state_events SELECT ?,character_id,reply_id,data,created_at FROM conversation_state_events WHERE user_id=?').run(user.id,sessionId);
        sql.prepare('DELETE FROM conversation_state_events WHERE user_id=?').run(sessionId);
        require('./matchRecovery').transfer(sessionId,user);
        require('./aiReports').transfer(sessionId,user.id);
        require('./proactiveStore').transfer(sessionId,user.id);
        require('./wellbeingService').transfer(sessionId,user.id);
        require('./legalService');
        sql.prepare('UPDATE legal_acceptance_events SET user_id=? WHERE user_id=?').run(user.id,sessionId);
        sql.prepare('UPDATE ledger SET user_id=? WHERE user_id=?').run(user.id, sessionId);
        // Identical replay receipts may exist on both sides of a merge. Drop
        // only exact duplicates; differing receipts still abort the whole
        // transaction rather than risking a replay or another heart charge.
        sql.prepare(`DELETE FROM chat_requests AS source WHERE user_id=? AND EXISTS
          (SELECT 1 FROM chat_requests destination WHERE destination.user_id=?
           AND destination.request_id=source.request_id AND destination.data=source.data)`).run(sessionId,user.id);
        sql.prepare('UPDATE chat_requests SET user_id=? WHERE user_id=?').run(user.id, sessionId);
        // Guest privacy requests and consented journey events must remain
        // attached to the verified account after the guest row is removed.
        // Some tables are initialized by optional route modules, so only move
        // those that exist. A receipt key conflict aborts the entire merge.
        for (const table of ['support_tickets','support_request_receipts','support_reply_receipts','journey_events','activity_events']) {
          if(sql.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table))
            sql.prepare(`UPDATE ${table} SET user_id=? WHERE user_id=?`).run(user.id,sessionId);
        }
        sql.prepare('UPDATE device_profiles SET current_user_id=?, updated_at=? WHERE current_user_id=?').run(user.id, Date.now(), sessionId);
        sql.prepare('UPDATE site_visits SET user_id=? WHERE user_id=?').run(user.id, sessionId);
        sql.prepare(`INSERT INTO user_acquisitions(user_id,device_id,utm_source,utm_medium,utm_campaign,utm_content,utm_term,fbclid,gclid,referrer,landing_path,ip,user_agent,created_at)
          SELECT ?,device_id,utm_source,utm_medium,utm_campaign,utm_content,utm_term,fbclid,gclid,referrer,landing_path,ip,user_agent,created_at FROM user_acquisitions WHERE user_id=?
          ON CONFLICT(user_id) DO UPDATE SET
            utm_source=CASE WHEN user_acquisitions.utm_source='direct' AND excluded.utm_source!='direct' THEN excluded.utm_source ELSE user_acquisitions.utm_source END,
            utm_medium=CASE WHEN user_acquisitions.utm_source='direct' AND excluded.utm_source!='direct' THEN excluded.utm_medium ELSE user_acquisitions.utm_medium END,
            utm_campaign=coalesce(user_acquisitions.utm_campaign,excluded.utm_campaign),
            utm_content=coalesce(user_acquisitions.utm_content,excluded.utm_content),
            utm_term=coalesce(user_acquisitions.utm_term,excluded.utm_term),
            referrer=coalesce(user_acquisitions.referrer,excluded.referrer),
            landing_path=coalesce(user_acquisitions.landing_path,excluded.landing_path)
        `).run(user.id, sessionId);
        sql.prepare('DELETE FROM user_acquisitions WHERE user_id=?').run(sessionId);
      }
      user.hearts = getUser(user.id).hearts;
      putUser(user);
      if (bonusAwarded) wallet.change(user.id, units(config.phoneAuthBonusHearts), 'phone_bonus');
      return { user: getUser(user.id), bonusAwarded };
    });
  },
  debit(id, cost, reason) {
    const amount = units(cost);
    return transaction(() => {
      const user = getUser(id);
      if (!user || (!user.isVipUnlimited && units(user.hearts) < amount)) return null;
      if (user.isVipUnlimited) return user;
      try { return wallet.change(id, -amount, reason); }
      catch (error) { if (error.code === 'INSUFFICIENT_HEARTS') return null; throw error; }
    });
  },
  appendMessages(id, characterId, messages) {
    id = resolveUserId(id);
    const user = getUser(id);
    if (!user) throw new Error('Account no longer exists');
    if(module.exports.isRoomDeleted(id,characterId))throw Object.assign(Error('ROOM_DELETED'),{code:'ROOM_DELETED'});
    const rooms = mergeRooms(user.savedRooms, { [characterId]: { charId: characterId, firstMetAt:user.savedRooms?.[characterId]?.firstMetAt||Date.now(), messages, updatedAt: Date.now() } });
    return updateUser(id, { savedRooms: rooms });
  },
  getChatRequest(id, requestId) {
    const row = sql.prepare('SELECT data FROM chat_requests WHERE user_id=? AND request_id=?').get(resolveUserId(id), requestId);
    return row ? JSON.parse(row.data) : null;
  },
  saveChatRequest(id, requestId, data) { sql.prepare('INSERT OR REPLACE INTO chat_requests VALUES(?,?,?)').run(resolveUserId(id), requestId, JSON.stringify(data)); },
  getConversationState(id,characterId) {
    const row=sql.prepare('SELECT * FROM conversation_state WHERE user_id=? AND character_id=?').get(resolveUserId(id),characterId);
    return row?{memory:row.data?JSON.parse(row.data):null,revision:row.revision,lastReplyId:row.last_reply_id}:{memory:null,revision:0,lastReplyId:null};
  },
  saveConversationState(id,characterId,memory,replyId,expectedRevision) {
    id=resolveUserId(id);
    if(module.exports.getConversationState(id,characterId).revision!==expectedRevision)throw Error('CONVERSATION_CHANGED');
    const deleted=sql.prepare('SELECT deleted_at FROM room_deletions WHERE user_id=? AND character_id=?').get(id,characterId);
    const now=Math.max(Date.now(),deleted?deleted.deleted_at+1:0);
    for(const [kind,notes]of Object.entries(memory.addedNotes||{}))for(const note of notes)
      sql.prepare('INSERT OR IGNORE INTO conversation_memory_items VALUES(?,?,?,?,?,1,NULL,?)').run(id,characterId,note.id,kind,JSON.stringify(note),now);
    for(const note of memory.retirements||[])sql.prepare('UPDATE conversation_memory_items SET active=0,retired_source_id=? WHERE user_id=? AND character_id=? AND note_id=?').run(note.sourceId,id,characterId,note.memoryId);
    sql.prepare('INSERT INTO conversation_state_events VALUES(?,?,?,?,?)').run(id,characterId,replyId,JSON.stringify({summary:memory.summary,state:memory.state}),now);
    const {addedNotes,retirements,...saved}=memory;
    sql.prepare(`INSERT INTO conversation_state VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,character_id)
      DO UPDATE SET data=excluded.data,last_reply_id=excluded.last_reply_id,revision=excluded.revision,updated_at=excluded.updated_at`)
      .run(id,characterId,JSON.stringify(saved),replyId,expectedRevision+1,now);
  },
  getConversationNotes(id,characterId) {
    const owner=resolveUserId(id);
    return sql.prepare(`SELECT n.kind,n.data FROM conversation_memory_items n LEFT JOIN room_deletions d ON d.user_id=n.user_id AND d.character_id=n.character_id
      WHERE n.user_id=? AND n.character_id=? AND n.active=1 AND (d.deleted_at IS NULL OR (n.created_at>d.deleted_at AND EXISTS(
        SELECT 1 FROM conversation_messages m WHERE m.user_id=n.user_id AND m.character_id=n.character_id AND m.message_id=json_extract(n.data,'$.sourceId') AND m.created_at>d.deleted_at
      ))) ORDER BY n.created_at DESC LIMIT 1000`).all(owner,characterId).map(row=>({...JSON.parse(row.data),kind:row.kind}));
  },
  async getConversationSources(id,characterId,sourceIds) {
    const owner=resolveUserId(id);
    const boundary=()=>sql.prepare('SELECT deleted_at FROM room_deletions WHERE user_id=? AND character_id=?').get(owner,characterId)?.deleted_at??-1;
    const deletedAt=boundary();
    const find=sql.prepare(`SELECT * FROM conversation_messages WHERE user_id=? AND character_id=? AND message_id=?
      AND created_at>COALESCE((SELECT deleted_at FROM room_deletions WHERE user_id=? AND character_id=?),-1)`);
    const rows=[...new Set(sourceIds)].slice(0,100).map(sourceId=>find.get(owner,characterId,sourceId,owner,characterId)).filter(Boolean);
    const hydrated=await require('./conversationArchive').hydrateRows(rows);
    if(resolveUserId(id)!==owner||boundary()!==deletedAt)throw Error('CONVERSATION_CHANGED');
    return hydrated.sort((a,b)=>(a.createdAt||0)-(b.createdAt||0));
  },
  getConversationStateHistory(id,characterId) {
    const owner=resolveUserId(id);
    return sql.prepare(`SELECT e.reply_id,e.data,e.created_at FROM conversation_state_events e LEFT JOIN room_deletions d ON d.user_id=e.user_id AND d.character_id=e.character_id
      WHERE e.user_id=? AND e.character_id=? AND (d.deleted_at IS NULL OR (e.created_at>d.deleted_at AND EXISTS(
        SELECT 1 FROM conversation_messages m WHERE m.user_id=e.user_id AND m.character_id=e.character_id AND m.message_id=e.reply_id AND m.created_at>d.deleted_at
      ))) ORDER BY e.created_at DESC LIMIT 200`).all(owner,characterId).map(row=>({replyId:row.reply_id,...JSON.parse(row.data),createdAt:new Date(row.created_at).toISOString()}));
  },
  resetConversationState(id,characterId) {
    require('./proactiveStore').cancelRoom(resolveUserId(id),characterId);
    const state=module.exports.getConversationState(id,characterId);
    sql.prepare('DELETE FROM conversation_memory_items WHERE user_id=? AND character_id=?').run(resolveUserId(id),characterId);
    sql.prepare('DELETE FROM conversation_state_events WHERE user_id=? AND character_id=?').run(resolveUserId(id),characterId);
    sql.prepare(`INSERT INTO conversation_state VALUES(?,?,NULL,NULL,?,?) ON CONFLICT(user_id,character_id)
      DO UPDATE SET data=NULL,last_reply_id=NULL,revision=excluded.revision,updated_at=excluded.updated_at`)
      .run(resolveUserId(id),characterId,state.revision+1,Date.now());
  },
  reserveOtp(challenge) {
    return transaction(() => {
      const now = Date.now();
      const recent = sql.prepare('SELECT created_at FROM otp_challenges WHERE phone=? ORDER BY created_at DESC LIMIT 1').get(challenge.phone);
      if (recent && now - recent.created_at < 60000) return 'cooldown';
      const phoneCount = sql.prepare('SELECT count(*) n FROM otp_challenges WHERE phone=? AND created_at>?').get(challenge.phone, now - 86400000).n;
      const ipCount = sql.prepare('SELECT count(*) n FROM otp_challenges WHERE ip=? AND created_at>?').get(challenge.ip, now - 86400000).n;
      if (phoneCount >= 5 || ipCount >= 20) return 'limit';
      sql.prepare("UPDATE otp_challenges SET status='superseded' WHERE phone=? AND session_id=? AND status IN ('pending','sent')").run(challenge.phone, challenge.sessionId);
      sql.prepare('INSERT INTO otp_challenges(id,phone,session_id,ip,digest,expires_at,created_at,status) VALUES(?,?,?,?,?,?,?,?)')
        .run(challenge.id, challenge.phone, challenge.sessionId, challenge.ip, challenge.digest, now + 300000, now, 'pending');
      sql.prepare('DELETE FROM otp_challenges WHERE created_at<?').run(now - 7 * 86400000);
      return 'ok';
    });
  },
  markOtp(id, status, providerId = '') {
    if(!['sent','failed'].includes(status))throw Error('INVALID_OTP_STATUS');
    // A late provider response must not revive a superseded/consumed request.
    return sql.prepare("UPDATE otp_challenges SET status=?, provider_id=? WHERE id=? AND status='pending' AND expires_at>?").run(status, String(providerId), id, Date.now()).changes === 1;
  },
  verifyOtp(id, phone, sessionId, digest) {
    // Consume the challenge and bind the account in a single transaction.
    sql.exec('BEGIN IMMEDIATE');
    try {
      const row = sql.prepare('SELECT * FROM otp_challenges WHERE id=? AND phone=? AND session_id=?').get(id, phone, sessionId);
      if (!row || row.status !== 'sent' || row.expires_at < Date.now() || row.attempts >= 5) { sql.exec('COMMIT'); return false; }
      sql.prepare('UPDATE otp_challenges SET attempts=attempts+1 WHERE id=?').run(id);
      if (row.digest !== digest) { sql.exec('COMMIT'); return false; }
      sql.prepare("UPDATE otp_challenges SET status='consumed',digest='' WHERE id=?").run(id);
      const result = module.exports.linkPhone(sessionId, phone);
      const ads=require('./advertisingService');ads.linkAccount(sessionId,result.user);ads.record(result.user.id,'sign_up',result.user.id);
      sql.exec('COMMIT');
      return result;
    } catch (e) { sql.exec('ROLLBACK'); throw e; }
  },
  createOrder(order) { const data = { ...order, status: 'pending', createdAt: Date.now() }; sql.prepare('INSERT INTO orders VALUES(?,?)').run(order.id, JSON.stringify(data)); return data; },
  getOrder(id) { const row = sql.prepare('SELECT data FROM orders WHERE id=?').get(id); return row ? JSON.parse(row.data) : null; },
  updateOrder(id, updates) { const order = module.exports.getOrder(id); if (!order) return null; Object.assign(order, updates); sql.prepare('UPDATE orders SET data=? WHERE id=?').run(JSON.stringify(order), id); return order; },
  recordMatchRecommendation(userId, characterId, mode, filterApplied = {}) {
    try {
      const crypto = require('node:crypto');
      const id = 'mrec_' + crypto.randomUUID();
      sql.prepare('INSERT INTO match_recommendations(id, user_id, character_id, mode, filter_applied, created_at) VALUES(?,?,?,?,?,?)')
        .run(id, resolveUserId(userId), characterId, mode, JSON.stringify(filterApplied || {}), Date.now());
      return id;
    } catch (e) {
      console.warn('[db] recordMatchRecommendation failed:', e.message);
      return null;
    }
  },
  getCharacterTurnStats(days = 30) {
    try {
      const since = days > 0 ? Date.now() - days * 86400000 : 0;
      const rows = sql.prepare(`
        SELECT character_id,
               count(*) as total_messages,
               sum(json_extract(data, '$.sender') = 'user') as user_turns,
               count(DISTINCT user_id) as unique_users
        FROM conversation_messages
        WHERE created_at >= ? AND json_extract(data,'$.sender') IN ('user','ai')
        GROUP BY character_id
      `).all(since);
      const stats = {};
      for (const r of rows) {
        stats[r.character_id] = {
          totalMessages: Number(r.total_messages) || 0,
          userTurns: Number(r.user_turns) || 0,
          uniqueUsers: Number(r.unique_users) || 0
        };
      }
      return stats;
    } catch {
      return {};
    }
  },
  getMatchingBanditStats(days = 30) {
    try {
      const since = days > 0 ? Date.now() - days * 86400000 : 0;
      const totalRow = sql.prepare(`
        SELECT count(*) as total,
               sum(mode = 'popular_exploitation') as popular,
               sum(mode = 'cold_exploration') as cold,
               sum(mode = 'random') as random
        FROM match_recommendations
        WHERE created_at >= ?
      `).get(since);

      const total = Number(totalRow?.total) || 0;
      const popular = Number(totalRow?.popular) || 0;
      const cold = Number(totalRow?.cold) || 0;

      const recs = sql.prepare(`
        SELECT character_id, mode, count(*) as count
        FROM match_recommendations
        WHERE created_at >= ?
        GROUP BY character_id, mode
        ORDER BY count DESC
      `).all(since);

      return {
        total,
        popular,
        cold,
        random: Number(totalRow?.random) || 0,
        popularRatio: total > 0 ? Math.round((popular / total) * 1000) / 10 : 70.0,
        coldRatio: total > 0 ? Math.round((cold / total) * 1000) / 10 : 30.0,
        recentRecommendations: recs
      };
    } catch {
      return { total: 0, popular: 0, cold: 0, popularRatio: 70.0, coldRatio: 30.0, recentRecommendations: [] };
    }
  },
  getDeviceProfile(deviceId) {
    if (!deviceId || typeof deviceId !== 'string') return null;
    return sql.prepare('SELECT * FROM device_profiles WHERE device_id=?').get(deviceId) || null;
  },
  hasWelcomeGrantedForIpOrDevice(deviceId, ip, userAgent) {
    if (deviceId) {
      const dev = sql.prepare('SELECT welcome_granted FROM device_profiles WHERE device_id=?').get(deviceId);
      if (dev && dev.welcome_granted) return true;
    }
    return false;
  },
  bindDeviceProfile(deviceId, userId, { ip, userAgent, welcomeGranted = 1 } = {}) {
    if (!deviceId || typeof deviceId !== 'string' || !userId) return;
    const now = Date.now();
    sql.prepare(`
      INSERT INTO device_profiles(device_id, current_user_id, initial_user_id, welcome_granted, ip, user_agent, created_at, updated_at)
      VALUES(?,?,?,?,?,?,?,?)
      ON CONFLICT(device_id) DO UPDATE SET
        current_user_id=excluded.current_user_id,
        ip=coalesce(excluded.ip, device_profiles.ip),
        user_agent=coalesce(excluded.user_agent, device_profiles.user_agent),
        updated_at=excluded.updated_at
    `).run(deviceId, userId, userId, welcomeGranted ? 1 : 0, ip || null, userAgent || null, now, now);
  },
  updateDeviceUser(oldUserId, newUserId) {
    if (!oldUserId || !newUserId) return;
    sql.prepare('UPDATE device_profiles SET current_user_id=?, updated_at=? WHERE current_user_id=?')
      .run(newUserId, Date.now(), oldUserId);
  },
  saveAcquisition(userId, acq = {}, extra = {}) {
    if (!userId) return null;
    userId = resolveUserId(userId);
    const now = Date.now();
    const source = String(acq.source || acq.utm_source || 'direct').trim().slice(0, 100) || 'direct';
    const medium = String(acq.medium || acq.utm_medium || (source === 'direct' ? 'none' : 'referral')).trim().slice(0, 100) || 'none';
    const campaign = acq.campaign || acq.utm_campaign ? String(acq.campaign || acq.utm_campaign).trim().slice(0, 150) : null;
    const content = acq.content || acq.utm_content ? String(acq.content || acq.utm_content).trim().slice(0, 150) : null;
    const term = acq.term || acq.utm_term ? String(acq.term || acq.utm_term).trim().slice(0, 150) : null;
    // Click identifiers belong only to the separately consented ad context.
    const fbclid = null, gclid = null;
    const referrer = acquisitionReferrer(acq.referrer);
    const landingPath = acquisitionLanding(acq.landingPath || acq.landing_path);
    const deviceId = extra.deviceId || acq.deviceId || null;
    const ip = extra.ip || null;
    const userAgent = extra.userAgent || null;

    sql.prepare(`
      INSERT INTO user_acquisitions(
        user_id, device_id, utm_source, utm_medium, utm_campaign, utm_content, utm_term,
        fbclid, gclid, referrer, landing_path, ip, user_agent, created_at
      ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(user_id) DO UPDATE SET
        device_id = coalesce(excluded.device_id, user_acquisitions.device_id),
        utm_source = CASE WHEN user_acquisitions.utm_source = 'direct' AND excluded.utm_source != 'direct' THEN excluded.utm_source ELSE user_acquisitions.utm_source END,
        utm_medium = CASE WHEN user_acquisitions.utm_source = 'direct' AND excluded.utm_source != 'direct' THEN excluded.utm_medium ELSE user_acquisitions.utm_medium END,
        utm_campaign = coalesce(excluded.utm_campaign, user_acquisitions.utm_campaign),
        utm_content = coalesce(excluded.utm_content, user_acquisitions.utm_content),
        utm_term = coalesce(excluded.utm_term, user_acquisitions.utm_term),
        referrer = coalesce(user_acquisitions.referrer, excluded.referrer),
        landing_path = coalesce(user_acquisitions.landing_path, excluded.landing_path)
    `).run(userId, deviceId, source, medium, campaign, content, term, fbclid, gclid, referrer, landingPath, ip, userAgent, now);

    const user = getUser(userId);
    if (user) {
      const acqData = { source, medium, campaign, content, term, fbclid:user.acquisition?.fbclid||null, gclid:user.acquisition?.gclid||null, referrer, landingPath, createdAt: now };
      putUser({ ...user, acquisition: acqData });
    }
    return { userId, source, medium, campaign, content, term, referrer, landingPath, createdAt: now };
  },
  getAcquisition(userId) {
    if (!userId) return null;
    return sql.prepare('SELECT * FROM user_acquisitions WHERE user_id=?').get(resolveUserId(userId)) || null;
  },
  recordVisit(acq = {}, extra = {}) {
    const crypto = require('node:crypto');
    const now = Date.now();
    const source = String(acq.source || acq.utm_source || 'direct').trim().slice(0, 100) || 'direct';
    const medium = String(acq.medium || acq.utm_medium || (source === 'direct' ? 'none' : 'referral')).trim().slice(0, 100) || 'none';
    const campaign = acq.campaign || acq.utm_campaign ? String(acq.campaign || acq.utm_campaign).trim().slice(0, 150) : null;
    const content = acq.content || acq.utm_content ? String(acq.content || acq.utm_content).trim().slice(0, 150) : null;
    const term = acq.term || acq.utm_term ? String(acq.term || acq.utm_term).trim().slice(0, 150) : null;
    // Click identifiers belong only to the separately consented ad context.
    const fbclid = null, gclid = null;
    const referrer = acquisitionReferrer(acq.referrer);
    const landingPath = acquisitionLanding(acq.landingPath || acq.landing_path);
    const deviceId = extra.deviceId || acq.deviceId || null;
    const ip = extra.ip || null;
    const userAgent = extra.userAgent || null;

    if (deviceId) {
      const recent = sql.prepare('SELECT id, utm_source, utm_campaign FROM site_visits WHERE device_id=? AND created_at>? ORDER BY created_at DESC LIMIT 1').get(deviceId, now - 30 * 60000);
      if (recent && (recent.utm_source === source && (recent.utm_campaign || '') === (campaign || ''))) {
        return { id: recent.id, isNew: false };
      }
    }

    const id = 'vis_' + crypto.randomUUID();
    sql.prepare(`
      INSERT INTO site_visits(id, device_id, user_id, utm_source, utm_medium, utm_campaign, utm_content, utm_term, fbclid, gclid, referrer, landing_path, bounced, ip, user_agent, created_at)
      VALUES(?,?,NULL,?,?,?,?,?,?,?,?,?,1,?,?,?)
    `).run(id, deviceId, source, medium, campaign, content, term, fbclid, gclid, referrer, landingPath, ip, userAgent, now);

    return { id, isNew: true };
  },
  bindVisitUser(deviceId, userId) {
    if (!deviceId || !userId) return;
    userId = resolveUserId(userId);
    sql.prepare(`
      UPDATE site_visits
      SET user_id=?, bounced=0
      WHERE device_id=? AND (user_id IS NULL OR user_id='')
    `).run(userId, deviceId);
  },
  getAcquisitionStats(days = 30) {
    try {
      const since = days > 0 ? Date.now() - days * 86400000 : 0;
      const notTester = "coalesce(json_extract(u.data, '$.isTester'), 0) != 1";

      const cte = `
        WITH combined_visits AS (
          SELECT
            id as visit_id,
            device_id,
            user_id,
            utm_source,
            utm_medium,
            utm_campaign,
            utm_content,
            utm_term,
            referrer,
            landing_path,
            bounced,
            created_at
          FROM site_visits
          UNION ALL
          SELECT
            'legacy_' || user_id as visit_id,
            device_id,
            user_id,
            utm_source,
            utm_medium,
            utm_campaign,
            utm_content,
            utm_term,
            referrer,
            landing_path,
            0 as bounced,
            created_at
          FROM user_acquisitions
          WHERE user_id NOT IN (SELECT coalesce(user_id, '') FROM site_visits WHERE user_id IS NOT NULL)
        )
      `;

      const summaryRow = sql.prepare(`
        ${cte}
        SELECT
          count(*) as total_visits,
          count(CASE WHEN v.utm_source != 'direct' THEN 1 END) as utm_visits,
          count(CASE WHEN v.utm_source = 'direct' THEN 1 END) as direct_visits,
          count(CASE WHEN v.bounced = 1 AND v.user_id IS NULL THEN 1 END) as bounce_count,
          count(CASE WHEN v.user_id IS NOT NULL THEN 1 END) as chat_started_count,
          count(CASE WHEN (SELECT 1 FROM conversation_messages m WHERE m.user_id=v.user_id AND json_extract(m.data,'$.sender')='user' LIMIT 1) IS NOT NULL THEN 1 END) as engaged_count,
          count(CASE WHEN u.phone IS NOT NULL THEN 1 END) as member_count
        FROM combined_visits v
        LEFT JOIN users u ON v.user_id = u.id
        WHERE v.created_at >= ? AND (u.id IS NULL OR ${notTester})
      `).get(since);

      const totalVisits = Number(summaryRow?.total_visits) || 0;
      const utmVisits = Number(summaryRow?.utm_visits) || 0;
      const directVisits = Number(summaryRow?.direct_visits) || 0;
      const bounceCount = Number(summaryRow?.bounce_count) || 0;
      const chatStartedCount = Number(summaryRow?.chat_started_count) || 0;
      const engagedCount = Number(summaryRow?.engaged_count) || 0;
      const memberCount = Number(summaryRow?.member_count) || 0;

      const sources = sql.prepare(`
        ${cte}
        SELECT
          v.utm_source as source,
          v.utm_medium as medium,
          count(*) as visits,
          count(CASE WHEN v.bounced = 1 AND v.user_id IS NULL THEN 1 END) as bounces,
          count(CASE WHEN v.user_id IS NOT NULL THEN 1 END) as chatStarted,
          count(CASE WHEN (SELECT 1 FROM conversation_messages m WHERE m.user_id=v.user_id AND json_extract(m.data,'$.sender')='user' LIMIT 1) IS NOT NULL THEN 1 END) as engaged,
          count(CASE WHEN u.phone IS NOT NULL THEN 1 END) as converted
        FROM combined_visits v
        LEFT JOIN users u ON v.user_id = u.id
        WHERE v.created_at >= ? AND (u.id IS NULL OR ${notTester})
        GROUP BY v.utm_source, v.utm_medium
        ORDER BY visits DESC
      `).all(since);

      const campaigns = sql.prepare(`
        ${cte}
        SELECT
          coalesce(v.utm_campaign, '(설정 안됨)') as campaign,
          v.utm_source as source,
          count(*) as visits,
          count(CASE WHEN v.bounced = 1 AND v.user_id IS NULL THEN 1 END) as bounces,
          count(CASE WHEN v.user_id IS NOT NULL THEN 1 END) as chatStarted,
          count(CASE WHEN (SELECT 1 FROM conversation_messages m WHERE m.user_id=v.user_id AND json_extract(m.data,'$.sender')='user' LIMIT 1) IS NOT NULL THEN 1 END) as engaged,
          count(CASE WHEN u.phone IS NOT NULL THEN 1 END) as converted
        FROM combined_visits v
        LEFT JOIN users u ON v.user_id = u.id
        WHERE v.created_at >= ? AND (u.id IS NULL OR ${notTester}) AND v.utm_campaign IS NOT NULL AND v.utm_campaign != ''
        GROUP BY v.utm_campaign
        ORDER BY visits DESC
      `).all(since);

      const contents = sql.prepare(`
        ${cte}
        SELECT
          v.utm_content as content,
          v.utm_campaign as campaign,
          v.utm_source as source,
          count(*) as visits,
          count(CASE WHEN v.bounced = 1 AND v.user_id IS NULL THEN 1 END) as bounces,
          count(CASE WHEN v.user_id IS NOT NULL THEN 1 END) as chatStarted,
          count(CASE WHEN (SELECT 1 FROM conversation_messages m WHERE m.user_id=v.user_id AND json_extract(m.data,'$.sender')='user' LIMIT 1) IS NOT NULL THEN 1 END) as engaged,
          count(CASE WHEN u.phone IS NOT NULL THEN 1 END) as converted
        FROM combined_visits v
        LEFT JOIN users u ON v.user_id = u.id
        WHERE v.created_at >= ? AND (u.id IS NULL OR ${notTester}) AND v.utm_content IS NOT NULL AND v.utm_content != ''
        GROUP BY v.utm_content
        ORDER BY visits DESC
      `).all(since);

      const terms = sql.prepare(`
        ${cte}
        SELECT
          v.utm_term as term,
          v.utm_source as source,
          count(*) as visits,
          count(CASE WHEN v.bounced = 1 AND v.user_id IS NULL THEN 1 END) as bounces,
          count(CASE WHEN v.user_id IS NOT NULL THEN 1 END) as chatStarted,
          count(CASE WHEN (SELECT 1 FROM conversation_messages m WHERE m.user_id=v.user_id AND json_extract(m.data,'$.sender')='user' LIMIT 1) IS NOT NULL THEN 1 END) as engaged,
          count(CASE WHEN u.phone IS NOT NULL THEN 1 END) as converted
        FROM combined_visits v
        LEFT JOIN users u ON v.user_id = u.id
        WHERE v.created_at >= ? AND (u.id IS NULL OR ${notTester}) AND v.utm_term IS NOT NULL AND v.utm_term != ''
        GROUP BY v.utm_term
        ORDER BY visits DESC
      `).all(since);

      const daily = sql.prepare(`
        ${cte}
        SELECT
          date(v.created_at/1000, 'unixepoch', '+9 hours') as day,
          count(*) as total_visits,
          count(CASE WHEN v.utm_source != 'direct' THEN 1 END) as utm_visits,
          count(CASE WHEN v.utm_source = 'direct' THEN 1 END) as direct_visits,
          count(CASE WHEN v.bounced = 1 AND v.user_id IS NULL THEN 1 END) as bounce_count,
          count(CASE WHEN v.user_id IS NOT NULL THEN 1 END) as chat_started_count,
          count(CASE WHEN (SELECT 1 FROM conversation_messages m WHERE m.user_id=v.user_id AND json_extract(m.data,'$.sender')='user' LIMIT 1) IS NOT NULL THEN 1 END) as engaged_count,
          count(CASE WHEN u.phone IS NOT NULL THEN 1 END) as converted
        FROM combined_visits v
        LEFT JOIN users u ON v.user_id = u.id
        WHERE v.created_at >= ? AND (u.id IS NULL OR ${notTester})
        GROUP BY day
        ORDER BY day ASC
      `).all(since);

      const recentLogs = sql.prepare(`
        ${cte}
        SELECT
          v.visit_id,
          v.user_id,
          v.device_id,
          v.utm_source,
          v.utm_medium,
          v.utm_campaign,
          v.utm_content,
          v.utm_term,
          v.referrer,
          v.landing_path,
          v.bounced,
          v.created_at,
          u.phone,
          coalesce((SELECT count(*) FROM conversation_messages m WHERE m.user_id=v.user_id AND json_extract(m.data,'$.sender')='user'), 0) as userTurns
        FROM combined_visits v
        LEFT JOIN users u ON v.user_id = u.id
        WHERE v.created_at >= ? AND (u.id IS NULL OR ${notTester})
        ORDER BY v.created_at DESC
        LIMIT 50
      `).all(since);

      const mapRate = (numerator, denominator) => denominator > 0 ? Math.round((numerator / denominator) * 1000) / 10 : 0;

      return {
        days,
        summary: {
          totalVisits,
          utmVisits,
          directVisits,
          bounceCount,
          bounceRate: mapRate(bounceCount, totalVisits),
          chatStartedCount,
          chatStartRate: mapRate(chatStartedCount, totalVisits),
          engagedCount,
          engagementRate: mapRate(engagedCount, totalVisits),
          memberCount,
          conversionRate: mapRate(memberCount, totalVisits),
          // 하위 호환성 필드
          total: totalVisits,
          utmCount: utmVisits,
          directCount: directVisits
        },
        sources: sources.map(s => ({
          ...s,
          total: s.visits,
          bounceRate: mapRate(s.bounces, s.visits),
          chatStartRate: mapRate(s.chatStarted, s.visits),
          engagementRate: mapRate(s.engaged, s.visits),
          conversionRate: mapRate(s.converted, s.visits)
        })),
        campaigns: campaigns.map(c => ({
          ...c,
          total: c.visits,
          bounceRate: mapRate(c.bounces, c.visits),
          chatStartRate: mapRate(c.chatStarted, c.visits),
          engagementRate: mapRate(c.engaged, c.visits),
          conversionRate: mapRate(c.converted, c.visits)
        })),
        contents: contents.map(c => ({
          ...c,
          total: c.visits,
          bounceRate: mapRate(c.bounces, c.visits),
          chatStartRate: mapRate(c.chatStarted, c.visits),
          engagementRate: mapRate(c.engaged, c.visits),
          conversionRate: mapRate(c.converted, c.visits)
        })),
        terms: terms.map(t => ({
          ...t,
          total: t.visits,
          bounceRate: mapRate(t.bounces, t.visits),
          chatStartRate: mapRate(t.chatStarted, t.visits),
          engagementRate: mapRate(t.engaged, t.visits),
          conversionRate: mapRate(t.converted, t.visits)
        })),
        daily: daily.map(d => ({
          ...d,
          total: d.total_visits,
          utm_count: d.utm_visits,
          direct_count: d.direct_visits,
          engaged: d.engaged_count
        })),
        recentLogs
      };
    } catch (e) {
      console.warn('[db] getAcquisitionStats failed:', e.message);
      return {
        days,
        summary: { totalVisits: 0, utmVisits: 0, directVisits: 0, bounceCount: 0, bounceRate: 0, chatStartedCount: 0, chatStartRate: 0, engagedCount: 0, engagementRate: 0, memberCount: 0, conversionRate: 0, total: 0, utmCount: 0, directCount: 0 },
        sources: [],
        campaigns: [],
        contents: [],
        terms: [],
        daily: [],
        recentLogs: []
      };
    }
  }
};
