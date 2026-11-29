#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
command -v npx >/dev/null
pw="${CODEX_HOME:-$HOME/.codex}/skills/playwright/scripts/playwright_cli.sh"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/azit-ga-qa.XXXXXX")
port=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1]);s.close()')
session="azit-ga-$$";pid=''
cleanup(){ "$pw" -s="$session" close >/dev/null 2>&1 || true; if [ -n "$pid" ]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi; rm -rf "$tmp"; }
trap cleanup EXIT
cp analytics.js "$tmp/analytics.js"
cat > "$tmp/index.html" <<'HTML'
<!doctype html><html><head><script>if(location.search){localStorage.removeItem('azit_analytics_consent');localStorage.removeItem('azit_ads_consent')}else{localStorage.setItem('azit_analytics_consent','granted');localStorage.setItem('azit_ads_consent','denied')}window.dataLayer=[['event','synthetic_ad',{send_to:'AW-TEST'}]];</script><script src="/analytics.js" defer></script></head><body></body></html>
HTML
python3 -m http.server "$port" --bind 127.0.0.1 --directory "$tmp" >"$tmp/server.log" 2>&1 & pid=$!
for _ in $(seq 1 50); do curl -fsS "http://127.0.0.1:$port/" >/dev/null 2>&1 && break; kill -0 "$pid"; sleep .1; done
cli(){ if ! "$pw" -s="$session" "$@" >"$tmp/last.log"; then cat "$tmp/last.log" >&2; return 1; fi; if rg -q '^### Error' "$tmp/last.log"; then cat "$tmp/last.log" >&2; return 1; fi; }
cli open about:blank
cli route '**/api/public-config' --status 200 --content-type application/json --body '{"gaMeasurementId":"G-TEST12345"}'
cli route 'https://www.googletagmanager.com/**' --status 503 --body 'unavailable'
cli goto "http://127.0.0.1:$port/"
cli eval "async () => {for(let i=0;i<50;i++){await new Promise(r=>setTimeout(r,40));if(window.gtag&&!document.querySelector('script[src*=googletagmanager]')){if(!window.dataLayer.some(a=>a[1]==='synthetic_ad'))throw Error('AD_QUEUE_LOST');if(window.dataLayer.some(a=>a[0]==='event'&&a[2]?.send_to==='G-TEST12345'))throw Error('FAILED_GA_QUEUE_RETAINED');return 'PASS';}}throw Error('TAG_FAILURE_NOT_DETECTED');}"
cli unroute 'https://www.googletagmanager.com/**'
cli route 'https://www.googletagmanager.com/**' --status 200 --content-type application/javascript --body 'window.syntheticTagLoaded=true;'
cli eval "async () => {window.dispatchEvent(new Event('online'));for(let i=0;i<50;i++){await new Promise(r=>setTimeout(r,40));if(window.syntheticTagLoaded)return 'PASS';}throw Error('TAG_RETRY_NOT_LOADED');}"
cli unroute 'https://www.googletagmanager.com/**'
cli route 'https://www.googletagmanager.com/**' --status 503 --body 'unavailable'
cli reload
cli eval "async () => {for(let i=0;i<50;i++){await new Promise(r=>setTimeout(r,40));if(window.gtag&&!document.querySelector('script[src*=googletagmanager]'))break;}localStorage.setItem('azit_analytics_consent','denied');window.dispatchEvent(new StorageEvent('storage',{key:'azit_analytics_consent',newValue:'denied'}));window.dispatchEvent(new Event('online'));await new Promise(r=>setTimeout(r,250));if(document.querySelector('script[src*=googletagmanager]'))throw Error('TAG_RELOADED_AFTER_WITHDRAWAL');if(!window['ga-disable-G-TEST12345'])throw Error('GA_NOT_DISABLED');return 'PASS';}"
cli resize 320 640
cli goto "http://127.0.0.1:$port/?notice=1"
cli eval "() => {document.body.style.zoom='2';const p=document.querySelector('#analyticsConsent');if(!p||p.hidden)throw Error('NOTICE_MISSING');if(parseFloat(getComputedStyle(p).fontSize)<16)throw Error('NOTICE_FONT_TOO_SMALL');const r=p.getBoundingClientRect();if(r.top<0||r.bottom>innerHeight+1||r.left<0||r.right>innerWidth+1)throw Error('NOTICE_OUTSIDE_VIEWPORT '+JSON.stringify({top:r.top,bottom:r.bottom,left:r.left,right:r.right,iw:innerWidth,ih:innerHeight}));for(const b of p.querySelectorAll('button'))if(b.getBoundingClientRect().height<44)throw Error('NOTICE_BUTTON_TOO_SMALL');if(document.querySelector('script[src*=googletagmanager]'))throw Error('TAG_LOADED_WITHOUT_CONSENT');const deny=p.querySelector('[data-choice=denied]');deny.scrollIntoView({block:'nearest'});const d=deny.getBoundingClientRect(),bounds=p.getBoundingClientRect();if(d.top<bounds.top-1||d.bottom>bounds.bottom+1)throw Error('NOTICE_DENIAL_UNREACHABLE');deny.click();if(localStorage.getItem('azit_analytics_consent')!=='denied'||!p.hidden)throw Error('NOTICE_DENIAL_FAILED');return 'PASS';}"
printf '%s\n' 'PASS real browser: failed GA script is retried without external measurement traffic'
