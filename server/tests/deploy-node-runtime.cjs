'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const script=fs.readFileSync('ops/oci/deploy.sh','utf8'),start=script.indexOf('if ! node_environment='),end=script.indexOf('command -v node',start);assert(start>=0&&end>start);
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'azit-deploy-runtime-')),runtime=path.join(temp,'runtimes'),bin=path.join(runtime,'v-test','bin','node'),installed=path.join(temp,'installed.service');
try{
 fs.mkdirSync(path.dirname(bin),{recursive:true});fs.writeFileSync(bin,'#!/bin/sh\nexit 0\n',{mode:0o755});
 const block=script.slice(start,end).replaceAll('/etc/systemd/system/seollem-ai-lounge.service',installed).replaceAll('/opt/seollem-ai-lounge/runtimes',runtime);
 const setup=`systemctl() { case "$CASE" in good) printf 'AZIT_NODE_BIN=%s\\n' "$FAKE_NODE";; missing) printf '\\n';; badpath) printf 'AZIT_NODE_BIN=/tmp/not-allowed\\n';; failure) return 1;; esac; }\n`;
 const run=mode=>spawnSync('bash',['-c','set -euo pipefail\n'+setup+block+'\nprintf "selected=%s\\n" "${AZIT_NODE_BIN:-none}"'],{encoding:'utf8',env:{...process.env,CASE:mode,FAKE_NODE:bin,AZIT_NODE_BIN:''}});
 assert.equal(run('missing').status,0,'a new installation may use its existing system runtime');
 fs.writeFileSync(installed,'synthetic');
 assert.notEqual(run('failure').status,0,'an existing installation must not hide a systemd query failure');
 assert.notEqual(run('missing').status,0,'an existing installation must not silently use the shared runtime');
 assert.notEqual(run('badpath').status,0,'an invalid configured path must fail closed');
 const result=run('good');assert.equal(result.status,0,result.stderr);assert(result.stdout.includes('selected='+bin));
 console.log('PASS deploy runtime: installed service fails closed and configured runtime is selected');
}finally{fs.rmSync(temp,{recursive:true,force:true});}
