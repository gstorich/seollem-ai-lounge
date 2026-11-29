'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const jwt=id=>'e30.'+Buffer.from(JSON.stringify({userId:id})).toString('base64url')+'.sig',old=jwt('old-user'),refreshed=jwt('old-user'),newUser=jwt('new-user');
const listeners={},storage=new Map([['seollem_auth_token',old]]);let reloads=0;
const localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
const window={location:{protocol:'https:',origin:'https://test.invalid',reload(){reloads++;}},addEventListener(k,fn){listeners[k]=fn;},dispatchEvent(){}};
const ctx=vm.createContext({window,localStorage,document:{cookie:'',referrer:''},navigator:{},crypto:require('node:crypto').webcrypto,URL,URLSearchParams,atob:x=>Buffer.from(x,'base64').toString('binary'),setTimeout,clearTimeout,console,fetch:async()=>({ok:true,json:async()=>({success:true})})});vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../../apiClient.js'),'utf8'),ctx);
const api=window.ApiClient;api.user={id:'old-user'};
const sameRefreshed=refreshed+'x'; // signature changes without changing the JWT payload
listeners.storage({key:'seollem_auth_token',newValue:sameRefreshed,storageArea:localStorage});assert.equal(reloads,0);assert.equal(api.user.id,'old-user');assert.equal(api.getHeaders().Authorization,'Bearer '+sameRefreshed);
listeners.storage({key:'other',newValue:newUser,storageArea:localStorage});assert.equal(reloads,0);
listeners.storage({key:'seollem_auth_token',newValue:newUser,storageArea:localStorage});assert.equal(reloads,1);assert.equal(api.user,null);
listeners.storage({key:'seollem_auth_token',newValue:null,storageArea:localStorage});assert.equal(reloads,2);
console.log('PASS account tabs: same-account refresh without reload, account switch and logout clear state and reload');
