#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
command -v npx >/dev/null
pw="${CODEX_HOME:-$HOME/.codex}/skills/playwright/scripts/playwright_cli.sh"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/azit-admin-health-qa.XXXXXX")
port=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1]);s.close()')
session="azit-admin-health-$$";pid=''
cleanup(){ code=$?; "$pw" -s="$session" close >/dev/null 2>&1 || true; if [ -n "$pid" ]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi; if [ "$code" -ne 0 ] && [ "${AZIT_KEEP_FAILURE:-0}" = 1 ]; then printf 'Synthetic debug files: %s\n' "$tmp" >&2; else python3 -c 'import shutil,sys;shutil.rmtree(sys.argv[1],ignore_errors=True)' "$tmp"; fi; }
trap cleanup EXIT
hash=$(node -e "const c=require('crypto'),s='0123456789abcdef0123456789abcdef';process.stdout.write(s+':'+c.scryptSync('fixture-password',s,64).toString('hex'))")
NODE_ENV=test HOST=127.0.0.1 PORT="$port" ALLOWED_ORIGINS="http://127.0.0.1:$port" ADMIN_PASSWORD_HASH="$hash" DATABASE_FILE="$tmp/legacy.json" SQLITE_FILE="$tmp/test.sqlite" JWT_SECRET=isolated-test-only-secret-0123456789abcdef GEMINI_API_KEY='' OPENAI_API_KEY='' TYPESAFE_API_KEY='' AZIT_R2_ENDPOINT='' ALIGO_API_KEY='' ALIGO_USER_ID='' GA_MEASUREMENT_ID='' node server/tests/fixtures/mock-chat-server.cjs >"$tmp/server.log" 2>&1 &
pid=$!
for _ in $(seq 1 50); do if curl -fsS "http://127.0.0.1:$port/api/health" >/dev/null 2>&1; then break; fi; kill -0 "$pid"; sleep 0.1; done
cli(){ "$pw" -s="$session" "$@" >"$tmp/last.log"; if rg -q '^### Error' "$tmp/last.log"; then cat "$tmp/last.log" >&2; return 1; fi; }
cli open "http://127.0.0.1:$port/ops-manage-2026/admin"
cli fill '#password' 'fixture-password'
cli click '#loginForm button'
cli eval "async () => {for(let i=0;i<100;i++){const p=document.getElementById('storageHealth');if(p&&!p.textContent.includes('상태를 확인하고 있습니다')){if(!p.textContent.includes('데이터 백업')||!p.textContent.includes('대화 원문 보관')||!p.textContent.includes('전체 복구 가능성')||!p.textContent.includes('서버 디스크')||!p.textContent.includes('OCI 무료 한도')||!p.textContent.includes('백업 보관 검토')||!p.textContent.includes('자동 정리 범위 밖 로컬 파일'))throw Error('STATUS_CONTENT_MISSING');return 'PASS';}await new Promise(r=>setTimeout(r,100));}throw Error('STATUS_NOT_LOADED');}"
cli click '[data-view="funnel"]'
cli eval "async () => {for(let i=0;i<100;i++){const p=document.getElementById('content');if(p.textContent.includes('첫 대화 진입 진단')){if(!p.textContent.includes('전체 행동 횟수가 아닙니다')||!p.textContent.includes('현재 랜덤 매칭 화면에서 발생하지 않습니다')||!p.textContent.includes('상대 선택 (이전 화면)'))throw Error('JOURNEY_SCOPE_MISSING');return 'PASS';}await new Promise(r=>setTimeout(r,100));}throw Error('JOURNEY_NOT_LOADED');}"
cli click '[data-view="tickets"]'
cli eval "async () => {for(let i=0;i<100;i++){const notices=[...document.querySelectorAll('#content .notice')],p=notices.find(x=>x.textContent.includes('3년이 지난 문의'));if(p){if(!p.textContent.includes('3년이 지난 문의 0건')||!p.textContent.includes('자동 삭제되지는 않습니다')||!notices.some(x=>x.textContent.includes('7일 이상 종료되지 않은 개인정보 요청 0건')))throw Error('RETENTION_NOTICE_MISSING');p.querySelector('button').click();for(let j=0;j<100;j++){const next=[...document.querySelectorAll('#content .notice')].find(x=>x.textContent.includes('3년이 지난 문의'))?.querySelector('button');if(next?.textContent==='전체 문의 보기')return 'PASS';await new Promise(r=>setTimeout(r,50));}throw Error('RETENTION_FILTER_FAILED');}await new Promise(r=>setTimeout(r,100));}throw Error('RETENTION_NOTICE_NOT_LOADED');}"
cli eval "async () => {const p=[...document.querySelectorAll('#content .notice')].find(x=>x.textContent.includes('3년이 지난 문의'));p.querySelector('button').click();const guest=await (await fetch('/api/auth/guest',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).json();const created=await fetch('/api/support/tickets',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+guest.token},body:JSON.stringify({category:'privacy_access',subject:'합성 개인정보 요청',body:'합성 내용'})});if(!created.ok)throw Error('SYNTHETIC_TICKET_FAILED');document.querySelector('[data-view=tickets]').click();for(let i=0;i<100;i++){const ticket=document.querySelector('[data-ticket]');if(ticket){ticket.click();break;}await new Promise(r=>setTimeout(r,50));}for(let i=0;i<100;i++){const b=[...document.querySelectorAll('#detailContent button')].find(x=>x.textContent==='서버 보관 범위 확인');if(b){b.click();for(let j=0;j<100;j++){const s=b.parentElement.querySelector('[role=status]');if(s?.textContent.includes('서버 DB 기준')){if(!s.textContent.includes('삭제가 아닙니다')||!s.textContent.includes('원격 객체·백업'))throw Error('INVENTORY_LIMITS_MISSING');return 'PASS';}await new Promise(r=>setTimeout(r,50));}throw Error('INVENTORY_RESULT_MISSING');}await new Promise(r=>setTimeout(r,50));}throw Error('INVENTORY_BUTTON_MISSING');}"
printf '%s\n' 'PASS isolated browser: admin overview displays storage status and recovery limitation'
