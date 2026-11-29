#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
command -v npx >/dev/null
pw="${CODEX_HOME:-$HOME/.codex}/skills/playwright/scripts/playwright_cli.sh"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/azit-lock-qa.XXXXXX")
port=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1]);s.close()')
session="azit-lock-$$";pid=''
cleanup(){ code=$?; "$pw" -s="$session" close >/dev/null 2>&1 || true; if [ -n "$pid" ]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi; if [ "$code" -ne 0 ] && [ "${AZIT_KEEP_FAILURE:-0}" = 1 ]; then printf 'Synthetic debug files: %s\n' "$tmp" >&2; else python3 -c 'import shutil,sys;shutil.rmtree(sys.argv[1],ignore_errors=True)' "$tmp"; fi; }
trap cleanup EXIT
NODE_ENV=test HOST=127.0.0.1 PORT="$port" DATABASE_FILE="$tmp/legacy.json" SQLITE_FILE="$tmp/test.sqlite" JWT_SECRET=isolated-test-only-secret-0123456789abcdef GEMINI_API_KEY='' OPENAI_API_KEY='' TYPESAFE_API_KEY='' AZIT_R2_ENDPOINT='' ALIGO_API_KEY='' ALIGO_USER_ID='' GA_MEASUREMENT_ID='' node server/tests/fixtures/mock-chat-server.cjs >"$tmp/server.log" 2>&1 &
pid=$!
for _ in $(seq 1 50); do if curl -fsS "http://127.0.0.1:$port/api/health" >/dev/null 2>&1; then break; fi; kill -0 "$pid"; sleep 0.1; done
cli(){ "$pw" -s="$session" "$@" >"$tmp/last.log"; if rg -q '^### Error' "$tmp/last.log"; then cat "$tmp/last.log" >&2; return 1; fi; }
cli open "http://127.0.0.1:$port/"
cli eval "async () => {for(let i=0;i<100&&!window.ApiClient?.isConnected();i++)await new Promise(r=>setTimeout(r,100));if(!window.ApiClient?.isConnected()||!navigator.locks)throw Error('SETUP_FAILED');window.__held=false;navigator.locks.request('azit-session-bootstrap',()=>new Promise(r=>{window.__releaseLock=r;window.__held=true;}));for(let i=0;i<100&&!window.__held;i++)await new Promise(r=>setTimeout(r,20));if(!window.__held)throw Error('LOCK_NOT_HELD');return 'PASS';}"
cli tab-new "http://127.0.0.1:$port/"
cli eval "async () => {for(let i=0;i<250&&document.getElementById('startupError').hidden;i++)await new Promise(r=>setTimeout(r,100));if(document.getElementById('startupError').hidden||window.ApiClient.isConnected())throw Error('LOCK_TIMEOUT_NOT_SHOWN');return 'PASS';}"
cli tab-select 0
cli eval "() => {if(!window.__releaseLock)throw Error('RELEASE_MISSING');window.__releaseLock();return 'PASS';}"
cli tab-select 1
cli click '#startupRetry'
cli eval "async () => {for(let i=0;i<100&&!window.ApiClient.isConnected();i++)await new Promise(r=>setTimeout(r,100));if(!window.ApiClient.isConnected()||!document.getElementById('startupError').hidden)throw Error('RETRY_FAILED');return 'PASS';}"
python3 - "$tmp/test.sqlite" <<'PY'
import sqlite3,sys
db=sqlite3.connect('file:'+sys.argv[1]+'?mode=ro',uri=True)
count=db.execute('SELECT COUNT(*) FROM users').fetchone()[0]
db.close()
assert count==1, 'two-tab retry created more than one synthetic account'
PY
printf '%s\n' 'PASS isolated browser: held lock times out and second tab reconnects after release'
