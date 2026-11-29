#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
command -v npx >/dev/null
pw="${CODEX_HOME:-$HOME/.codex}/skills/playwright/scripts/playwright_cli.sh"
[ -x "$pw" ]
tmp=$(mktemp -d "${TMPDIR:-/tmp}/azit-browser-qa.XXXXXX")
port=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1]);s.close()')
session="azit-smoke-$$"
pid=''
cleanup(){ code=$?; "$pw" -s="$session" close >/dev/null 2>&1 || true; if [ -n "$pid" ]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi; if [ "$code" -ne 0 ] && [ "${AZIT_KEEP_FAILURE:-0}" = 1 ]; then printf 'Synthetic debug files: %s\n' "$tmp" >&2; else python3 -c 'import shutil,sys;shutil.rmtree(sys.argv[1],ignore_errors=True)' "$tmp"; fi; }
trap cleanup EXIT
NODE_ENV=test HOST=127.0.0.1 PORT="$port" DATABASE_FILE="$tmp/legacy.json" SQLITE_FILE="$tmp/test.sqlite" JWT_SECRET=isolated-test-only-secret-0123456789abcdef GEMINI_API_KEY='' OPENAI_API_KEY='' TYPESAFE_API_KEY='' AZIT_R2_ENDPOINT='' ALIGO_API_KEY='' ALIGO_USER_ID='' GA_MEASUREMENT_ID='' node server/tests/fixtures/mock-chat-server.cjs >"$tmp/server.log" 2>&1 &
pid=$!
for _ in $(seq 1 50); do if curl -fsS "http://127.0.0.1:$port/api/health" >/dev/null 2>&1; then break; fi; kill -0 "$pid"; sleep 0.1; done
curl -fsS "http://127.0.0.1:$port/api/health" >/dev/null
cli(){ "$pw" -s="$session" "$@" >"$tmp/last.log"; if rg -q '^### Error' "$tmp/last.log"; then cat "$tmp/last.log" >&2; return 1; fi; }
snapshot(){ "$pw" -s="$session" snapshot >"$tmp/snapshot"; if rg -q '^### Error' "$tmp/snapshot"; then cat "$tmp/snapshot" >&2; return 1; fi; }
ref(){ python3 -c 'import re,sys;s=open(sys.argv[1]).read();m=re.search(sys.argv[2]+r"[^\n]*\[ref=([^\]]+)\]",s);assert m,sys.argv[2];print(m.group(1))' "$tmp/snapshot" "$1"; }
cli open "http://127.0.0.1:$port/"
if [ "${AZIT_TEST_ANALYTICS:-0}" = pre ]; then cli eval "() => {localStorage.setItem('azit_analytics_consent','granted');localStorage.setItem('azit_ads_consent','denied');}"; cli reload; fi
cli resize "${AZIT_TEST_WIDTH:-390}" "${AZIT_TEST_HEIGHT:-780}"
if [ "${AZIT_TEST_ZOOM:-1}" != 1 ]; then cli eval "() => {document.body.style.zoom='${AZIT_TEST_ZOOM}';}"; fi
cli eval "() => {sessionStorage.setItem('azit_account_unrestored','1');}"
cli reload
cli eval "async () => {for(let i=0;i<100&&document.querySelector('#accountRecoveryNotice').hidden;i++)await new Promise(r=>setTimeout(r,100));const n=document.querySelector('#accountRecoveryNotice');if(n.hidden||!n.textContent.includes('새 게스트'))throw Error('RECOVERY_NOTICE_MISSING');const b=document.querySelector('#accountRecoveryLogin').getBoundingClientRect();if(b.width<44||b.height<44)throw Error('RECOVERY_BUTTON_TOO_SMALL');document.querySelector('#accountRecoveryDismiss').click();if(!n.hidden||sessionStorage.getItem('azit_account_unrestored'))throw Error('RECOVERY_DISMISS_FAILED');return 'PASS';}"
snapshot
if [ "${AZIT_TEST_ANALYTICS:-0}" = pre ]; then
 :
elif [ "${AZIT_TEST_ANALYTICS:-0}" = 1 ]; then
 cli click '[data-choice="granted"]'
else
 if rg -q 'button "허용 안 함"' "$tmp/snapshot"; then r=$(ref 'button "허용 안 함"'); cli click "$r"; fi
fi
snapshot
r=$(ref 'button "새로운 상대 만나기"');cli click "$r"
snapshot
for text in '이용약관에 동의합니다' '개인정보 처리·AI' '상대는 AI' '만 18세 이상입니다'; do r=$(ref "checkbox \"$text");cli check "$r"; done
snapshot
r=$(ref 'button "동의하고 대화 시작하기"');cli click "$r"
# Wait for the character introduction and visible, nonzero textarea.
for _ in $(seq 1 15); do snapshot; if rg -q 'textbox "메시지 입력" \[ref=' "$tmp/snapshot"; then break; fi; sleep 1; done
cli eval "async () => {const opener=document.querySelector('#btnSend'),modal=document.querySelector('#avatarPreviewModal'),close=document.querySelector('#btnCloseAvatarPreview');opener.focus();window.openAvatarPreview({name:'테스트',avatar:'',age:30});if(document.activeElement!==close||modal.getAttribute('aria-labelledby')!=='avatarPreviewName')throw Error('AVATAR_FOCUS_OR_LABEL');const rect=close.getBoundingClientRect();if(rect.width<44||rect.height<44)throw Error('AVATAR_CLOSE_TOO_SMALL');const tab=new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true});document.dispatchEvent(tab);if(!tab.defaultPrevented||document.activeElement!==close)throw Error('AVATAR_FOCUS_TRAP');window.closeAvatarPreview();window.openAvatarPreview({name:'테스트'});await new Promise(r=>setTimeout(r,220));if(modal.classList.contains('hidden'))throw Error('AVATAR_REOPEN_HIDDEN');window.closeAvatarPreview();await new Promise(r=>setTimeout(r,220));if(!modal.classList.contains('hidden')||document.activeElement!==opener)throw Error('AVATAR_FOCUS_RETURN');return 'PASS';}"
cli eval "() => {const opener=document.querySelector('#btnSend'),modal=document.querySelector('#leaveConfirmModal');opener.focus();window.openLeaveRoomModal();const cancel=document.querySelector('#btnCancelLeaveRoom');if(modal.classList.contains('hidden')||document.activeElement!==cancel||modal.getAttribute('aria-labelledby')!=='leaveConfirmTitle')throw Error('LEAVE_DIALOG_FOCUS_OR_LABEL');const tab=new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true});cancel.dispatchEvent(tab);if(!tab.defaultPrevented||document.activeElement!==document.querySelector('#btnConfirmLeaveNow'))throw Error('LEAVE_DIALOG_TRAP');document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));if(!modal.classList.contains('hidden')||document.activeElement!==opener)throw Error('LEAVE_DIALOG_CANCEL');return 'PASS';}"
r=$(ref 'textbox "메시지 입력"');cli fill "$r" '테스트 메시지입니다'
snapshot
r=$(ref 'button "전송"');cli click "$r"
for _ in $(seq 1 15); do snapshot; if rg -q '보유 46\.3 하트' "$tmp/snapshot"; then break; fi; sleep 1; done
rg -q '보유 46\.3 하트' "$tmp/snapshot"
rg -q '테스트 메시지입니다' "$tmp/snapshot"
snapshot
r=$(ref 'textbox "메시지 입력"');cli fill "$r" '합성 답변 오류'
snapshot
r=$(ref 'button "전송"');cli click "$r"
cli eval "async () => {for(let i=0;i<100&&!document.querySelector('#generationErrorNotice');i++)await new Promise(r=>setTimeout(r,100));const n=document.querySelector('#generationErrorNotice'),container=document.querySelector('#chatContainer');if(!n||n.parentElement!==container||!n.textContent.includes('문제가 발생했습니다'))throw Error('SYSTEM_ERROR_NOT_SHOWN');if(getComputedStyle(n).textAlign!=='center'||n.querySelector('img'))throw Error('ERROR_NOT_CENTRAL_OR_HAS_SPEAKER');if(!document.body.textContent.includes('46.3 하트'))throw Error('FAILED_TURN_CHARGED');return 'PASS';}"
snapshot
r=$(ref 'textbox "메시지 입력"');cli fill "$r" '보관할 초안'
cli eval "() => {const event=new Event('beforeunload',{cancelable:true});window.dispatchEvent(event);if(!event.defaultPrevented)throw Error('UNSENT_DRAFT_WARNING_MISSING');return 'PASS';}"
snapshot
r=$(ref 'button "목록');cli click "$r"
cli eval "() => {const button=document.querySelector('.room-card-delete');if(!button)throw Error('ROOM_DELETE_MISSING');const box=button.getBoundingClientRect();if(box.width<44||box.height<44)throw Error('ROOM_DELETE_TOO_SMALL');const oldConfirm=window.confirm,oldRemove=window.ApiClient.removeRoom;let called=false;window.confirm=()=>false;window.ApiClient.removeRoom=async()=>{called=true;};button.click();window.confirm=oldConfirm;window.ApiClient.removeRoom=oldRemove;if(called||!button.isConnected||button.disabled)throw Error('ROOM_DELETE_CANCEL_FAILED');return 'PASS';}"
cli eval "() => {document.body.style.zoom='${AZIT_TEST_ZOOM:-1}';document.getElementById('btnListOpenAiPolicy').focus();document.getElementById('btnListOpenAiPolicy').click();if(document.activeElement.id!=='btnCloseAiPolicy')throw Error('SETTINGS_INITIAL_FOCUS');const modal=document.getElementById('aiPolicyModal'),panel=modal.firstElementChild;if(modal.classList.contains('hidden'))throw Error('SETTINGS_NOT_OPEN');for(const selector of ['#notificationStatus','#aiPolicyModal label','#aiPolicyModal p'])if(parseFloat(getComputedStyle(document.querySelector(selector)).fontSize)<16)throw Error('SETTINGS_TEXT_TOO_SMALL '+selector);const close=document.getElementById('btnCloseAiPolicy').getBoundingClientRect(),notify=document.getElementById('btnBrowserNotifications').getBoundingClientRect(),bounds=panel.getBoundingClientRect();if(close.width<44||close.height<44||notify.height<44)throw Error('SETTINGS_TARGET_TOO_SMALL');if(bounds.left<0||bounds.right>innerWidth+1||panel.scrollWidth>panel.clientWidth+1)throw Error('SETTINGS_OVERFLOW '+JSON.stringify({left:bounds.left,right:bounds.right,width:innerWidth,scroll:panel.scrollWidth,client:panel.clientWidth,offenders:[...panel.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>bounds.right+1).slice(0,4).map(e=>e.id||e.tagName)}));return 'PASS';}"
cli press Shift+Tab
cli eval "() => {const m=document.getElementById('aiPolicyModal'),all=[...m.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary,[tabindex]:not([tabindex=\"-1\"])')].filter(el=>el.getClientRects().length);if(document.activeElement!==all[all.length-1])throw Error('SETTINGS_FOCUS_WRAP');return 'PASS';}"
cli press Escape
cli eval "() => {if(!document.getElementById('aiPolicyModal').classList.contains('hidden')||document.activeElement.id!=='btnListOpenAiPolicy')throw Error('SETTINGS_FOCUS_RETURN');return 'PASS';}"
cli eval "() => {document.getElementById('btnListOpenAiPolicy').click();document.getElementById('btnSettingsOpenPhoneAuth').click();const modal=document.getElementById('phoneAuthModal'),input=document.getElementById('inputPhoneNumber'),panel=modal.firstElementChild;if(modal.classList.contains('hidden')||document.activeElement.id!=='btnClosePhoneAuth'||input.labels?.[0]?.htmlFor!=='inputPhoneNumber')throw Error('PHONE_DIALOG_OPEN_OR_LABEL');document.getElementById('smsCodeStepBox').classList.remove('hidden');for(const selector of ['#phoneAuthForm label','#smsExpiryNotice','#phoneAuthNotice','#btnSendSmsCode'])if(parseFloat(getComputedStyle(document.querySelector(selector)).fontSize)<16)throw Error('PHONE_TEXT_TOO_SMALL '+selector);if(panel.scrollWidth>panel.clientWidth+1)throw Error('PHONE_DIALOG_OVERFLOW '+panel.scrollWidth+'/'+panel.clientWidth);document.getElementById('smsCodeStepBox').classList.add('hidden');return 'PASS';}"
cli press Shift+Tab
cli eval "() => {const m=document.getElementById('phoneAuthModal'),all=[...m.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex=\"-1\"])')].filter(el=>el.getClientRects().length);if(document.activeElement!==all[all.length-1])throw Error('PHONE_FOCUS_WRAP');return 'PASS';}"
cli press Escape
cli eval "() => {if(!document.getElementById('phoneAuthModal').classList.contains('hidden')||document.activeElement.id!=='btnListOpenAiPolicy')throw Error('PHONE_DIALOG_FOCUS_RETURN');return 'PASS';}"
cli eval "() => {const candidates=['btnOpenMatchFilter','btnListFilterBadge','btnListOpenFilter'];const opener=candidates.map(id=>document.getElementById(id)).find(el=>el && el.getClientRects().length);if(!opener)throw Error('FILTER_OPENER_MISSING');opener.focus();window.__testFilterOpener=opener;opener.click();if(document.activeElement.id!=='btnCloseMatchFilter')throw Error('FILTER_INITIAL_FOCUS');return 'PASS';}"
cli press Shift+Tab
cli eval "() => {const m=document.getElementById('matchFilterModal');const all=[...m.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex=\"-1\"])')].filter(el=>el.getClientRects().length);if(document.activeElement!==all[all.length-1])throw Error('FILTER_SHIFT_TAB_WRAP');return 'PASS';}"
cli press Tab
cli eval "() => {if(document.activeElement.id!=='btnCloseMatchFilter')throw Error('FILTER_TAB_WRAP');return 'PASS';}"
cli press Escape
cli eval "() => {if(!document.getElementById('matchFilterModal').classList.contains('hidden')||document.activeElement!==window.__testFilterOpener)throw Error('FILTER_ESCAPE_RESTORE');return 'PASS';}"
snapshot
ref 'button "[^\"]+님과의 대화 열기"' >/dev/null;cli click '[data-role="open"]'
cli eval "async () => {for(let i=0;i<100&&![...document.querySelectorAll('#chatContainer .chat-system-message')].some(n=>n.textContent.includes('문제가 발생했습니다'));i++)await new Promise(r=>setTimeout(r,100));const n=[...document.querySelectorAll('#chatContainer .chat-system-message')].find(x=>x.textContent.includes('문제가 발생했습니다'));if(!n||n.querySelector('img')||getComputedStyle(n).textAlign!=='center')throw Error('REOPENED_SYSTEM_ERROR_MISSING');return 'PASS';}"
# A browser-evaluated assertion validates the actual rendered input after re-entry.
cli eval "() => {const e=document.querySelector('#chatInput'),send=document.querySelector('#btnSend'),info=document.querySelector('#headerInfoArea').getBoundingClientRect(),back=document.querySelector('#btnBackToChatList').getBoundingClientRect(),next=document.querySelector('#btnHeaderNextMatch').getBoundingClientRect();if(!e||e.disabled||e.getBoundingClientRect().height<10||e.getBoundingClientRect().width<80||e.value!=='보관할 초안')throw Error('CHAT_INPUT_OR_DRAFT_REGRESSION '+JSON.stringify({rect:e?.getBoundingClientRect().toJSON(),disabled:e?.disabled,value:e?.value}));if(e.scrollHeight>e.clientHeight+1)throw Error('SHORT_INPUT_UNNECESSARY_SCROLL '+JSON.stringify({scrollHeight:e.scrollHeight,clientHeight:e.clientHeight,rect:e.getBoundingClientRect().toJSON()}));const area=document.querySelector('#chatContainer').getBoundingClientRect(),micButton=document.querySelector('#wbDictate'),wasHidden=micButton.hidden;micButton.hidden=false;const mic=micButton.getBoundingClientRect(),inputWithMic=e.getBoundingClientRect();micButton.hidden=wasHidden;if(area.height<50)throw Error('CHAT_HISTORY_TOO_SMALL');if(mic.width<44||mic.height<44||inputWithMic.width<80)throw Error('MIC_OR_INPUT_TARGET_TOO_SMALL');const r=send.getBoundingClientRect();if(r.width<30||r.height<30||r.left<0||r.right>innerWidth||r.bottom>innerHeight)throw Error('SEND_BUTTON_OUTSIDE_VIEWPORT '+JSON.stringify({left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height,viewportWidth:innerWidth,viewportHeight:innerHeight,header:document.querySelector('#viewChatRoom>header').getBoundingClientRect().toJSON(),footer:document.querySelector('#viewChatRoom>footer').getBoundingClientRect().toJSON(),chat:area.toJSON(),view:document.querySelector('#viewChatRoom').getBoundingClientRect().toJSON(),meta:document.querySelector('.chat-footer-meta').getBoundingClientRect().toJSON()}));const overlap=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;if(overlap(info,back)||overlap(info,next)||overlap(back,next))throw Error('CHAT_HEADER_OVERLAP');return 'PASS';}"
cli eval "() => {const row=document.querySelector('#liveActionRow'),banner=document.querySelector('#notificationPromptBannerRoom'),hidden=row.classList.contains('hidden'),bannerWasVisible=getComputedStyle(banner).display!=='none',narrow=innerWidth/(parseFloat(getComputedStyle(document.body).zoom)||1)<=260;row.classList.remove('hidden');if(narrow&&bannerWasVisible&&getComputedStyle(banner).display!=='none')throw Error('NOTIFICATION_NOT_TEMPORARILY_HIDDEN');const r=document.querySelector('#btnSend').getBoundingClientRect(),history=document.querySelector('#chatContainer').getBoundingClientRect();if(hidden)row.classList.add('hidden');if(hidden&&bannerWasVisible&&getComputedStyle(banner).display==='none')throw Error('NOTIFICATION_DID_NOT_RETURN');if(r.bottom>innerHeight||history.height<50)throw Error('TYPING_OVERFLOWS_VIEWPORT '+JSON.stringify({send:r.toJSON(),history:history.toJSON(),viewportHeight:innerHeight}));return 'PASS';}"
cli eval "() => {const e=document.querySelector('#chatInput'),old=e.value;e.value=Array(8).fill('긴 메시지 시험입니다').join('\\n');e.dispatchEvent(new Event('input',{bubbles:true}));const row=document.querySelector('#liveActionRow'),wasHidden=row.classList.contains('hidden');row.classList.remove('hidden');const r=document.querySelector('#btnSend').getBoundingClientRect();if(wasHidden)row.classList.add('hidden');e.value=old;e.dispatchEvent(new Event('input',{bubbles:true}));if(r.bottom>innerHeight+1)throw Error('LONG_INPUT_SEND_OUTSIDE ' + JSON.stringify({send:r.toJSON(),viewportHeight:innerHeight}));return 'PASS';}"
cli eval "async () => {const e=document.querySelector('#chatInput'),old=e.value,err=document.querySelector('#chatInputError');e.value='가'.repeat(2001);e.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#chatForm').requestSubmit();await new Promise(r=>setTimeout(r,50));const er=err.getBoundingClientRect(),footer=document.querySelector('#viewChatRoom>footer').getBoundingClientRect();if(err.hidden||e.value.length!==2001||er.top>=footer.bottom||er.bottom>innerHeight)throw Error('INPUT_ERROR_NOT_VISIBLE '+JSON.stringify({error:er.toJSON(),footer:footer.toJSON(),viewportHeight:innerHeight}));e.value=old;e.dispatchEvent(new Event('input',{bubbles:true}));e.focus();const input=e.getBoundingClientRect(),send=document.querySelector('#btnSend').getBoundingClientRect();if(!err.hidden||input.top<0||input.bottom>innerHeight||send.bottom>innerHeight+1)throw Error('ERROR_RECOVERY_CONTROLS_HIDDEN '+JSON.stringify({input:input.toJSON(),send:send.toJSON(),viewportHeight:innerHeight}));return 'PASS';}"
cli eval "() => {const footer=document.querySelector('#viewChatRoom>footer');if(footer.scrollHeight>footer.clientHeight+1){for(const selector of ['#footerCreditText','.chat-footer-links']){const target=document.querySelector(selector);target.scrollIntoView({block:'nearest'});const f=footer.getBoundingClientRect(),r=target.getBoundingClientRect();if(r.bottom<=f.top||r.top>=f.bottom)throw Error('FOOTER_INFORMATION_UNREACHABLE '+selector);}footer.scrollTop=0;}return 'PASS';}"
rg -q 'PASS' "$tmp/last.log"
cli eval "() => {const status=document.getElementById('wbVoiceStatus'),error=document.getElementById('chatInputError');status.textContent='마이크 권한이 필요합니다. 브라우저 설정에서 허용해주세요.';error.hidden=false;error.textContent='입력 내용을 확인한 뒤 다시 보내주세요.';const input=document.getElementById('chatInput').getBoundingClientRect(),send=document.getElementById('btnSend').getBoundingClientRect(),history=document.getElementById('chatContainer').getBoundingClientRect();if(parseFloat(getComputedStyle(status).fontSize)<15)throw Error('VOICE_STATUS_TEXT_TOO_SMALL');if(input.top<0||send.bottom>innerHeight||send.right>innerWidth||history.height<50||document.documentElement.scrollWidth>innerWidth+1)throw Error('CHAT_NOTICE_LAYOUT_OVERFLOW');status.textContent='';error.textContent='';error.hidden=true;return 'PASS';}"
rg -q 'PASS' "$tmp/last.log"
cli eval "async () => {const chunks=[];let closed=false;window.showSaveFilePicker=async()=>({createWritable:async()=>({write:async value=>chunks.push(value),close:async()=>{closed=true;},abort:async()=>{throw Error('EXPORT_ABORTED');}})});const button=document.getElementById('btnExportHistory');button.click();for(let i=0;i<100&&button.disabled;i++)await new Promise(r=>setTimeout(r,100));const text=chunks.map(c=>new TextDecoder().decode(c,{stream:true})).join('');if(!closed||!text.includes('\"type\":\"complete\"')||!document.getElementById('historyExportStatus').textContent.includes('저장했습니다'))throw Error('STREAM_EXPORT_FAILED');return 'PASS';}"
cli eval "async () => {AzitChatDrafts.forget(state.currentChar.id);document.getElementById('chatInput').value='';appendMessage('user','첫 번째 대기',{id:'recover_one',awaitingReply:true});appendMessage('user','두 번째 대기',{id:'recover_two',awaitingReply:true});saveAccountState();await ApiClient.flushState();return 'PASS';}"
cli eval '() => { location.reload(); }'
for _ in $(seq 1 20); do snapshot; if rg -q '님과의 대화 열기' "$tmp/snapshot"; then break; fi; sleep 1; done
cli click '[data-role="open"]'
for _ in $(seq 1 20); do snapshot; if rg -q '답변 다시 요청하기' "$tmp/snapshot"; then break; fi; sleep 1; done
rg -q '3.7하트가 사용될 수 있어요' "$tmp/snapshot"
rg -q '보유 46\.3 하트' "$tmp/snapshot"
cli eval "() => {const n=[...document.querySelectorAll('#chatContainer .chat-system-message')].find(x=>x.textContent.includes('문제가 발생했습니다'));if(!n||n.querySelector('img')||getComputedStyle(n).textAlign!=='center')throw Error('RELOADED_SYSTEM_ERROR_MISSING');return 'PASS';}"
cli eval "() => {const panel=document.getElementById('pendingRecoveryNotice'),button=panel.querySelector('button'),rect=button.getBoundingClientRect(),parse=s=>s.match(/[\\d.]+/g).slice(0,3).map(Number),lum=c=>c.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0),a=lum(parse(getComputedStyle(button).color)),b=lum(parse(getComputedStyle(panel).backgroundColor));if((Math.max(a,b)+.05)/(Math.min(a,b)+.05)<4.5||rect.height<44||rect.width<44)throw Error('RECOVERY_ACTION_CONTRAST_OR_SIZE');return 'PASS';}"
r=$(ref 'button "답변 다시 요청하기"');cli click "$r"
for _ in $(seq 1 30); do snapshot; if rg -q '보유 42\.6 하트' "$tmp/snapshot"; then break; fi; sleep 1; done
rg -q '보유 42\.6 하트' "$tmp/snapshot"
cli eval "() => {const m=document.querySelector('.chat-footer-meta'),area=document.getElementById('chatContainer'),account=document.getElementById('btnOpenPhoneAuthFooter'),saved={text:account.textContent,hidden:account.classList.contains('hidden')};account.classList.remove('hidden');account.textContent='010-****-1234 (보관중)';const box=m.getBoundingClientRect(),chat=area.getBoundingClientRect();if(!box.width||m.scrollWidth>m.clientWidth+1||chat.height<50||parseFloat(getComputedStyle(m.querySelector('.chat-footer-links')).fontSize)<16)throw Error('CHAT_FOOTER_LAYOUT_REGRESSION');account.textContent=saved.text;if(saved.hidden)account.classList.add('hidden');return 'PASS';}"
if [ "${AZIT_TEST_ANALYTICS:-0}" != 0 ]; then
 python3 - "$tmp/test.sqlite" <<'PY'
import sqlite3,sys
db=sqlite3.connect('file:'+sys.argv[1]+'?mode=ro',uri=True)
names={r[0] for r in db.execute('SELECT DISTINCT name FROM journey_events')}
assert {'entry_shown','match_requested','match_succeeded','room_opened','message_sent'} <= names, names
print('PASS consented first-visit and matching events reached isolated DB')
PY
else
 python3 - "$tmp/test.sqlite" <<'PY'
import sqlite3,sys
db=sqlite3.connect('file:'+sys.argv[1]+'?mode=ro',uri=True)
assert db.execute('SELECT count(*) FROM journey_events').fetchone()[0] == 0
print('PASS declined analytics produces no journey records')
PY
fi
printf '%s\n' 'PASS isolated browser: first match, visible input, reply charge and draft re-entry'
