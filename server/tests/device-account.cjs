const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const root = path.resolve(__dirname, '../..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seollem-device-'));
const capture = path.join(dir, 'sms.json');
const jwtSecret = crypto.randomBytes(48).toString('hex');
const base = 'http://127.0.0.1:19429/api';
let child, logs = '';

const env = {
  ...process.env,
  NODE_ENV: 'production',
  HOST: '127.0.0.1',
  PORT: '19429',
  DATABASE_FILE: path.join(dir, 'legacy.json'),
  SQLITE_FILE: path.join(dir, 'test.sqlite'),
  JWT_SECRET: jwtSecret,
  GEMINI_API_KEY: 'synthetic-test-key',
  OPENAI_API_KEY: '',
  ALIGO_API_KEY: 'mock-key',
  ALIGO_USER_ID: 'mock-user',
  ALIGO_SENDER: '01000000000',
  SMS_CAPTURE_FILE: capture
};

async function start() {
  child = spawn(
    process.execPath,
    ['--require', path.join(__dirname, 'mock-sms.cjs'), '--require', path.join(__dirname, 'mock-llm.cjs'), 'server/server.js'],
    { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  child.stdout.on('data', b => { logs += b; });
  child.stderr.on('data', b => { logs += b; });
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base + '/health')).ok) return;
    } catch {}
    await new Promise(r => setTimeout(r, 50));
  }
  throw new Error(logs);
}

async function stop() {
  if (child && child.exitCode === null) {
    const exit = new Promise(r => child.once('exit', r));
    child.kill();
    await exit;
  }
}

async function request(route, token, body, headers = {}, method = body === undefined ? 'GET' : 'POST') {
  const res = await fetch(base + route, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const data = await res.json();
  if (route === '/auth/guest' && data.token) {
    await fetch(base + '/legal/accept', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.token}` },
      body: JSON.stringify({ version: '2026-10-20.1', atLeast18: true, termsAccepted: true, privacyAcknowledged: true, aiNoticeAcknowledged: true })
    });
  }
  return { status: res.status, cookie: res.headers.get('set-cookie')?.split(';')[0], setCookie: res.headers.get('set-cookie'), ...data };
}

(async () => {
  try {
    await start();
    const sql = new DatabaseSync(env.SQLITE_FILE);

    // 1. 기기 A에서 최초 접속 (게스트 생성)
    const devA = 'dev_1111222233334444';
    const firstA = await request('/auth/guest', null, { deviceId: devA }, { 'X-Device-Id': devA });
    assert.equal(firstA.status, 200);
    assert.equal(firstA.user.hearts, 50, '최초 접속 시 50하트 지급');
    assert.equal(firstA.restoredByDevice, false);
    assert.equal(firstA.restored, false, 'first session must be identified as newly created');
    const guestIdA = firstA.user.id;
    const defaultState=await request('/account/state',firstA.token);assert.equal(defaultState.matchFilter.gender,'female');assert.deepEqual(defaultState.matchFilter.ages,['20']);
    const womenLanding=await request('/auth/guest',null,{matchAudience:'women'},{'X-Device-Id':'dev_women_landing_1234','X-Forwarded-For':'203.0.113.81'});
    const womenState=await request('/account/state',womenLanding.token);assert.equal(womenState.matchFilter.gender,'male');assert.deepEqual(womenState.matchFilter.ages,['20']);
    await request('/account/state',womenLanding.token,{matchFilter:{gender:'female',ages:['40'],traits:[],regions:[]}}, {},'PUT');
    const sameAccount=await request('/auth/guest',womenLanding.token,{matchAudience:'men'},{'X-Forwarded-For':'203.0.113.81'});
    const preserved=await request('/account/state',sameAccount.token);assert.equal(preserved.matchFilter.gender,'female');assert.deepEqual(preserved.matchFilter.ages,['40'],'landing defaults must not override existing choices');
    const invalidLanding=await request('/auth/guest',null,{matchAudience:'unknown'},{'X-Device-Id':'dev_invalid_landing_123','X-Forwarded-For':'203.0.113.82'});
    const invalidState=await request('/account/state',invalidLanding.token);assert.equal(invalidState.matchFilter.gender,'female');assert.deepEqual(invalidState.matchFilter.ages,['20']);

    // 대화 전송하여 하트 3.7 소진 (46.3 남음)
    const chatMsg = { characterId: 'chaewon', message: '안녕하세요 처음 뵙겠습니다.', messageId: 'm_test_dev_1' };
    const sentA = await request('/chat/send', firstA.token, chatMsg);
    assert.equal(sentA.heartsRemaining, 46.3, '대화 후 46.3 남음');

    // 2. 기기 A에서 시크릿 탭 열기 시뮬레이션 (토큰/쿠키 없이 동일한 deviceId로만 요청)
    const incognitoA = await request('/auth/guest', 'invalid-synthetic-token', { deviceId: devA }, { 'X-Device-Id': devA });
    assert.equal(incognitoA.status, 200);
    assert.equal(incognitoA.restored, false, 'invalid bearer without a recovery cookie creates a distinct session');
    assert.equal(incognitoA.restoredByDevice, false, 'Device ID alone cannot restore a private account');
    assert.notEqual(incognitoA.user.id, guestIdA, 'Uncredentialed browser must be isolated');
    assert.equal(incognitoA.user.hearts, 0, 'Existing device does not receive a duplicate welcome grant');
    const cookieRestore = await request('/auth/guest', null, {}, {Cookie:firstA.cookie});
    assert.equal(cookieRestore.restored, true, 'signed-cookie recovery is restored');
    assert.equal(cookieRestore.restoredByDevice, true);
    assert.equal(cookieRestore.user.id, guestIdA, 'Signed cookie restores the original account');
    assert.equal(cookieRestore.user.hearts,46.3);
    const recoveryToken=firstA.cookie.split('=')[1];
    assert.equal((await request('/account/state',recoveryToken)).status,401,'Recovery JWT cannot serve as an API bearer');
    const fakeTester=await request('/auth/guest',firstA.token,{isTester:true},{Cookie:firstA.cookie,'X-Azit-Tester':'1'});
    assert.equal(fakeTester.restored,true,'valid bearer session must be recognized as restored');
    assert.equal(fakeTester.restoredByDevice,false,'bearer session must not be identified as cookie recovery');
    assert.equal(fakeTester.user.id,guestIdA);
    assert.equal(fakeTester.user.isTester,false,'Client cannot hide customer activity by claiming tester status');
    const spoofedAdmin=await request('/auth/guest',null,{},{Cookie:firstA.cookie+'; __Host-azit_admin=forged'});
    assert.equal(spoofedAdmin.user.isTester,false,'Admin cookie presence is not proof');

    // 3. 다른 기기 B에서 접속 시뮬레이션
    const devB = 'dev_5555666677778888';
    const firstB = await request('/auth/guest', null, { deviceId: devB }, { 'X-Device-Id': devB });
    assert.equal(firstB.status, 200);
    assert.notEqual(firstB.user.id, guestIdA, '다른 기기는 독립된 계정 발급');
    assert.equal(firstB.user.hearts, 50, '새 기기는 50하트 지급');

    // 4. 기기 A가 본인인증(linkPhone)을 완료한 후 시크릿 탭으로 새 게스트 접근 시도
    // OTP 발송 및 검증
    const phone = '01012345678';
    const otpRes = await request('/auth/send-otp', firstA.token, { phone });
    assert.equal(otpRes.status, 200);
    const captured = JSON.parse(fs.readFileSync(capture));
    const verifyRes = await request('/auth/verify-otp', firstA.token, {
      phone,
      challengeId: otpRes.challengeId,
      code: captured.code
    });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.bonusAwarded, true);
    assert.match(verifyRes.setCookie,/Expires=Thu, 01 Jan 1970/i,'phone login should expire guest recovery cookie');
    assert(!/Max-Age=31536000/i.test(verifyRes.setCookie),'clear cookie must not retain a one-year max age');

    // 이제 기기 A는 정회원(01012345678) 기기임.
    // 시크릿 탭에서 토큰 없이 새 게스트를 요청하면 웰컴 50하트가 중복 발급되지 않고 0하트여야 함!
    const postAuthIncognito = await request('/auth/guest', null, { deviceId: devA }, { 'X-Device-Id': devA });
    assert.equal(postAuthIncognito.status, 200);
    assert.equal(postAuthIncognito.user.hearts, 0, '이미 웰컴 하트를 소진/인증한 기기에서는 새 게스트에 50하트 미지급 (0하트)');

    // 5. 공인 IP를 공유하는 서로 다른 브라우저는 각각 체험할 수 있다.
    const pubIp = '203.0.113.88';
    const devC = 'dev_7777888899990000';
    const firstC = await request('/auth/guest', null, { deviceId: devC }, { 'X-Device-Id': devC, 'X-Forwarded-For': pubIp });
    assert.equal(firstC.status, 200);
    assert.equal(firstC.user.hearts, 50, '신규 IP/기기 최초 50하트');

    // 기기 C에서 대화하여 하트 3.7 소진 (46.3 남음)
    const sentC = await request('/chat/send', firstC.token, { characterId: 'chaewon', message: '테스트 대화', messageId: 'm_test_dev_c' });
    assert.equal(sentC.heartsRemaining, 46.3);

    // 동일 IP를 사용하는 별도 브라우저에서 새로운 기기 ID로 접속한다.
    const devFake = 'dev_fake_random_99999';
    const incognitoC = await request('/auth/guest', null, { deviceId: devFake }, { 'X-Device-Id': devFake, 'X-Forwarded-For': pubIp });
    assert.equal(incognitoC.status, 200);
    assert.notEqual(incognitoC.user.id, firstC.user.id, 'Shared IP and UA cannot restore someone else’s chat');
    assert.equal(incognitoC.user.hearts, 50, '공유 IP의 다른 기기에도 최초 체험 하트가 지급된다');

    // 6. 하트를 모두 소진(0개)한 후 시크릿 모드로 접속 시 0하트 유지 (파밍 원천 차단)
    const pubIp2 = '203.0.113.99';
    const devD = 'dev_exhausted_1111';
    const firstD = await request('/auth/guest', null, { deviceId: devD }, { 'X-Device-Id': devD, 'X-Forwarded-For': pubIp2 });
    assert.equal(firstD.user.hearts, 50);

    // 하트를 0개로 소진 시뮬레이션
    sql.prepare("DELETE FROM ledger WHERE user_id=?").run(firstD.user.id);
    sql.prepare("DELETE FROM heart_grants WHERE user_id=?").run(firstD.user.id);

    // 시크릿 모드로 다시 접속
    const incognitoD = await request('/auth/guest', null, { deviceId: devD }, { 'X-Device-Id': devD, 'X-Forwarded-For': pubIp2 });
    assert.equal(incognitoD.status, 200);
    assert.equal(incognitoD.user.hearts, 0, '하트를 다 쓰고 시크릿 탭으로 들어와도 50하트가 생기지 않고 0하트 유지');

    const logoutGuest=await request('/auth/guest',null,{},{'X-Device-Id':'dev_logout_test_123456'});
    const logout=await request('/auth/logout',logoutGuest.token,{});
    assert.equal(logout.status,200);assert.match(logout.setCookie,/Expires=Thu, 01 Jan 1970/i,'logout must expire the cookie');assert(!/Max-Age=31536000/i.test(logout.setCookie));
    const afterLogout=await request('/auth/guest',null,{}, {Cookie:logoutGuest.cookie});assert.notEqual(afterLogout.user.id,logoutGuest.user.id,'old guest cookie cannot restore the logged-out account');
    console.log('PASS: signed-cookie guest recovery, session JWT purpose isolation, untrusted tester rejection and shared-IP/device account isolation');
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    await stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
