const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../../support.js'),'utf8'),tick=()=>new Promise(r=>setImmediate(r));
async function scenario(mode){
 const elements=new Map(),get=id=>{if(!elements.has(id))elements.set(id,{hidden:false,disabled:false,value:'',textContent:'',options:[{value:'privacy_access'}],before(){},focus(){},reset(){}});return elements.get(id)};
 let sends=0,checks=0,committed=false;const storage=new Map([['seollem_auth_token','guest']]);const response=(status,value)=>({ok:status>=200&&status<300,status,json:async()=>value});
 const ctx={document:{getElementById:get,querySelectorAll:()=>[]},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},sessionStorage:{setItem(){}},location:{search:''},URLSearchParams,Date,setInterval(){return 1},clearInterval(){},fetch:async(url,opt)=>{
 if(url==='/api/auth/me')return committed&&opt.headers.Authorization==='Bearer guest'?response(401,{error:'expired'}):response(200,{user:{phone:false}});
 if(url==='/api/auth/guest')return response(200,{token:'new-guest',user:{phone:false}});
 if(url==='/api/support/tickets?page=0')return response(200,{items:[],total:0});
 if(url==='/api/auth/send-otp'){sends++;return response(200,{challengeId:'challenge'+sends,message:'발송',retryAfter:60});}
 if(url==='/api/auth/verify-otp'){checks++;if(mode==='network'){committed=true;throw Error('network');}return response(mode==='invalid'?400:503,{error:'인증번호 오류'});}
 throw Error('unexpected');}};
 vm.runInNewContext(source,ctx);await tick();await tick();get('phone').value='01000000000';await get('sendForm').onsubmit({preventDefault(){}});get('code').value='123456';await get('verifyForm').onsubmit({preventDefault(){},submitter:{}});
 assert.equal(checks,1);assert.equal(storage.get('seollem_auth_token'),'guest');
 if(mode==='invalid'){assert.equal(get('verifyForm').hidden,false);assert.equal(get('code').value,'123456');assert.equal(get('authStatus').textContent,'인증번호 오류');}
 else {assert.equal(get('verifyForm').hidden,true);assert.equal(get('code').value,'');assert.equal(get('auth').hidden,true);assert.equal(get('retryInit').hidden,false);assert.match(get('error').textContent,/인증 결과를 확인하지 못했습니다/);await get('retryInit').onclick();assert.equal(get('auth').hidden,false);assert.equal(storage.get('seollem_auth_token'),mode==='network'?'new-guest':'guest');assert.match(get('authStatus').textContent,/인증번호를 새로/);await get('sendForm').onsubmit({preventDefault(){}});assert.equal(sends,2);assert.equal(get('verifyForm').hidden,false);}
}
(async()=>{for(const mode of ['network','server','invalid'])await scenario(mode);console.log('PASS support OTP: uncertain verification requires a new code, invalid code remains retryable');})().catch(e=>{console.error(e);process.exitCode=1});
