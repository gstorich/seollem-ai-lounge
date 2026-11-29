const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const html=fs.readFileSync(require('node:path').join(__dirname,'../../index.html'),'utf8');
const fn=html.slice(html.indexOf('    async function requestNewRandomMatch('),html.indexOf('    function handleRematchRequest()'));
assert(fn.includes('preferredCharacterId&&!nextChar'));
async function scenario(kind){
 let requests=0,toasts=[];const chars=kind==='missing'?[]:[{id:'chosen',name:'선택 상대',gender:'female'}];
 const state={isMatchingBusy:false,matchFilter:{gender:'female'},currentChar:null};
 const ApiClient={isHosted:()=>true,isConnected:()=>kind!=='offline',loadCharacters:async()=>{},getMatchEligibility:async()=>({canMatch:true}),flushState:async()=>{},requestMatch:async()=>{requests++;const e=Error('duplicate photo');e.code='MATCH_PHOTO_IN_USE';throw e}};
 const context={state,CHARACTERS:chars,ApiClient,serverStateReady:true,window:{ApiClient,AzitJourney:{track(){}}},document:{getElementById:()=>null},showToast:x=>toasts.push(x),escapeHtml:x=>x,updateMatchAccess(){},openHeartNeededModal(){},getRemainingMatchCooldown:()=>0,pickRandomCharacter:()=>null,saveAccountState(){},Date,setTimeout,clearTimeout};
 vm.createContext(context);vm.runInContext(fn,context);const result=await context.requestNewRandomMatch(false,'chosen');
 assert.equal(result.status,'error');assert.equal(state.isMatchingBusy,false);assert(toasts.length);
 if(kind==='photo'){assert.equal(requests,1);assert.match(result.message,/같은 사진/);}
 if(kind==='missing'){assert.equal(requests,0);assert.match(result.message,/더 이상 소개/);}
 if(kind==='offline'){assert.equal(requests,0);assert.match(result.message,/연결 중/);}
}
(async()=>{for(const kind of ['photo','missing','offline'])await scenario(kind);console.log('PASS selected matching: no silent replacement on photo conflict or unavailable character, recoverable error returned');})().catch(e=>{console.error(e);process.exitCode=1});
