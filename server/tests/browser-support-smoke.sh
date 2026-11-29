#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
command -v npx >/dev/null
pw="${CODEX_HOME:-$HOME/.codex}/skills/playwright/scripts/playwright_cli.sh"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/azit-support-qa.XXXXXX")
port=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1]);s.close()')
session="azit-support-$$";pid=''
cleanup(){ code=$?; "$pw" -s="$session" close >/dev/null 2>&1 || true; if [ -n "$pid" ]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi; if [ "$code" -ne 0 ] && [ "${AZIT_KEEP_FAILURE:-0}" = 1 ]; then printf 'Synthetic debug files: %s\n' "$tmp" >&2; else python3 -c 'import shutil,sys;shutil.rmtree(sys.argv[1],ignore_errors=True)' "$tmp"; fi; }
trap cleanup EXIT
NODE_ENV=test HOST=127.0.0.1 PORT="$port" DATABASE_FILE="$tmp/legacy.json" SQLITE_FILE="$tmp/test.sqlite" JWT_SECRET=isolated-test-only-secret-0123456789abcdef GEMINI_API_KEY='' OPENAI_API_KEY='' TYPESAFE_API_KEY='' AZIT_R2_ENDPOINT='' ALIGO_API_KEY='' ALIGO_USER_ID='' GA_MEASUREMENT_ID='' node server/tests/fixtures/mock-chat-server.cjs >"$tmp/server.log" 2>&1 &
pid=$!
for _ in $(seq 1 50); do if curl -fsS "http://127.0.0.1:$port/api/health" >/dev/null 2>&1; then break; fi; kill -0 "$pid"; sleep 0.1; done
cli(){ "$pw" -s="$session" "$@" >"$tmp/last.log"; if rg -q '^### Error' "$tmp/last.log"; then cat "$tmp/last.log" >&2; return 1; fi; }
cli open "http://127.0.0.1:$port/support?category=privacy_access"
cli resize 320 640
cli eval "async () => {document.body.style.zoom='${AZIT_SUPPORT_ZOOM:-2}';for(let i=0;i<100&&document.getElementById('workspace').hidden;i++)await new Promise(r=>setTimeout(r,100));if(document.getElementById('workspace').hidden)throw Error('SUPPORT_NOT_READY');return 'PASS';}"
cli eval "() => {const doc=document.documentElement;if(doc.scrollWidth>doc.clientWidth+1){const bad=[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.right>innerWidth+1}).slice(0,8).map(e=>e.tagName+'#'+e.id+'.'+e.className);throw Error('HORIZONTAL_OVERFLOW '+doc.scrollWidth+'/'+doc.clientWidth+' '+bad.join(','));}for(const sel of ['#category','#subject','#body','#newTicket button']){const e=document.querySelector(sel),r=e.getBoundingClientRect();if(r.width<80||r.height<44||r.left<0||r.right>innerWidth+1)throw Error('SUPPORT_CONTROL_LAYOUT '+sel);}if(parseFloat(getComputedStyle(document.querySelector('label[for=subject]')).fontSize)<16)throw Error('SUPPORT_LABEL_TOO_SMALL');return 'PASS';}"
cli fill '#subject' '합성 테스트 문의'
cli fill '#body' '이 내용은 테스트용이며 실제 개인정보가 아닙니다.'
cli click '#newTicket button'
cli eval "async () => {for(let i=0;i<100&&!document.getElementById('ticketDetail').open;i++)await new Promise(r=>setTimeout(r,100));const d=document.getElementById('ticketDetail');if(!d.open||!d.textContent.includes('합성 테스트 문의'))throw Error('TICKET_NOT_CONFIRMED');const r=d.getBoundingClientRect();if(r.left<0||r.right>innerWidth+1||r.top<0||r.bottom>innerHeight+1)throw Error('DIALOG_OUTSIDE_VIEWPORT '+JSON.stringify({top:r.top,bottom:r.bottom,height:innerHeight}));const close=document.getElementById('closeDetail').getBoundingClientRect();if(close.width<44||close.height<44)throw Error('DIALOG_CLOSE_TOO_SMALL');return 'PASS';}"
cli fill '#followup' '추가로 확인할 시험 내용입니다.'
cli click '#followupForm button'
cli eval "async () => {for(let i=0;i<100&&!document.getElementById('detailContent').textContent.includes('추가로 확인할 시험 내용입니다.');i++)await new Promise(r=>setTimeout(r,100));if(!document.getElementById('detailContent').textContent.includes('추가로 확인할 시험 내용입니다.'))throw Error('FOLLOWUP_NOT_CONFIRMED');return 'PASS';}"
cli click '#closeDetail'
cli reload
cli eval "async () => {for(let i=0;i<100&&!document.getElementById('ticketList').textContent.includes('합성 테스트 문의');i++)await new Promise(r=>setTimeout(r,100));if(!document.getElementById('ticketList').textContent.includes('합성 테스트 문의'))throw Error('TICKET_NOT_PERSISTED');return 'PASS';}"
printf '%s\n' 'PASS isolated browser: senior-sized support form and synthetic request persistence'
