const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../../support.js'),'utf8'),tick=()=>new Promise(r=>setImmediate(r));
async function scenario(mode){
 const el=new Map(),get=id=>{if(!el.has(id))el.set(id,{hidden:false,disabled:false,textContent:'',innerHTML:'',value:'',options:[{value:'account'}],before(){},focus(){},reset(){},showModal(){this.open=true},close(){this.open=false}});return el.get(id)};
 let reads=0,posts=0;const response=(status,data)=>({ok:status>=200&&status<300,status,json:async()=>data});
 const ticket={id:'12345678',subject:'문의',status:'open',messages:[]};
 const context={document:{getElementById:get,querySelectorAll:()=>[]},localStorage:{getItem:()=> 'token',setItem(){}},sessionStorage:{setItem(){}},location:{search:''},URLSearchParams,Date,crypto:require('node:crypto'),setInterval,clearInterval,fetch:async(url,opt)=>{
 if(url==='/api/auth/me')return response(200,{user:{phone:true}});
 if(url==='/api/support/tickets?page=0')return response(200,{items:[ticket],total:1});
 if(url==='/api/support/tickets/12345678'){reads++;if(reads>1&&mode==='refresh-fails')return response(503,{error:'failed'});return response(200,{ticket});}
 if(url==='/api/support/tickets/12345678/replies'){posts++;if(mode==='uncertain')throw TypeError('network');if(mode==='invalid')return response(400,{error:'내용을 확인해주세요'});return response(200,{});}
 throw Error('unexpected');}};
 // Expose a simulated list button that opens the real detail handler.
 const fakeButton={dataset:{ticket:'12345678'}};context.document.querySelectorAll=()=>[fakeButton];vm.runInNewContext(source,context);await tick();await tick();await fakeButton.onclick();
 get('followup').value='추가 내용';const submit={disabled:false};await get('followupForm').onsubmit({preventDefault(){},submitter:submit});
 assert.equal(posts,1);assert.equal(submit.disabled,false);
 if(mode==='refresh-fails'){assert.equal(get('followup').value,'');assert.match(get('detailError').textContent,/접수됐습니다/);}
 if(mode==='uncertain'){assert.equal(get('followup').value,'추가 내용');assert.match(get('detailError').textContent,/접수 여부를 확인하지 못했습니다/);}
 if(mode==='invalid'){assert.equal(get('followup').value,'추가 내용');assert.equal(get('detailError').textContent,'내용을 확인해주세요');}
}
(async()=>{for(const mode of ['refresh-fails','uncertain','invalid'])await scenario(mode);console.log('PASS support replies: accepted, uncertain and rejected outcomes are distinguished');})().catch(e=>{console.error(e);process.exitCode=1});
