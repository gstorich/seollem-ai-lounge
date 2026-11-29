'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'azit-acquisition-privacy-'));
Object.assign(process.env,{NODE_ENV:'test',SQLITE_FILE:path.join(tmp,'data.sqlite'),DATABASE_FILE:path.join(tmp,'data.json')});
const db=require('../services/dbService');
try {
 const acq={source:'google',medium:'organic',campaign:'sample-campaign',fbclid:'PRIVATEFBCLICK',gclid:'PRIVATEGOOGLECLICK',referrer:'https://www.google.com/search?q=PRIVATE#SECRET',landingPath:'/?token=SECRET&utm_campaign=sample-campaign'};
 db.createUser({id:'privacy-test'});db.saveAcquisition('privacy-test',acq);const visit=db.recordVisit(acq);
 const user=db.getAcquisition('privacy-test'),row=db.sql.prepare('SELECT * FROM site_visits WHERE id=?').get(visit.id);
 for(const r of [user,row]){assert.equal(r.referrer,'https://www.google.com/');assert.equal(r.landing_path,'/');assert.equal(r.utm_campaign,'sample-campaign');assert.equal(r.fbclid,null);assert.equal(r.gclid,null);}
 db.saveAcquisition('privacy-test',{source:'direct',referrer:'javascript:alert(1)',landingPath:'//evil.example/SECRET'});
 db.createUser({id:'legacy-test',acquisition:{fbclid:'OLD_FB',gclid:'OLD_GOOGLE'}});db.saveAcquisition('legacy-test',{source:'google',fbclid:'NEW_FB',gclid:'NEW_GOOGLE'});assert.equal(db.getUser('legacy-test').acquisition.fbclid,'OLD_FB');assert.equal(db.getUser('legacy-test').acquisition.gclid,'OLD_GOOGLE');
 const invalid=db.recordVisit({referrer:'https://example.com/path?phone=PRIVATE',landingPath:'/unknown/SECRET?token=PRIVATE'});const checked=db.sql.prepare('SELECT * FROM site_visits WHERE id=?').get(invalid.id);
 assert.equal(checked.referrer,'https://example.com/');assert.equal(checked.landing_path,null);
 const values=new Map([['azit_acquisition',JSON.stringify(acq)]]),storage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)};
 const window={location:{protocol:'https:',origin:'https://azitchat.com',hostname:'azitchat.com',pathname:'/',search:'?phone=PRIVATE'},addEventListener(){}};
 const context={window,document:{referrer:'https://www.google.com/search?q=PRIVATE',cookie:''},localStorage:storage,navigator:{},URL,URLSearchParams,crypto:require('node:crypto').webcrypto,console};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../apiClient.js'),'utf8'),context);
 const result=window.ApiClient.getAcquisition();assert.equal(result.referrer,'https://www.google.com/');assert.equal(result.landingPath,'/');assert.equal(result.campaign,'sample-campaign');assert(!values.get('azit_acquisition').includes('SECRET'));assert(!values.get('azit_acquisition').includes('PRIVATE'));assert(!Object.hasOwn(result,'fbclid'));assert(!Object.hasOwn(result,'gclid'));
 function sourceFor(referrer){const map=new Map(),w={location:{protocol:'https:',origin:'https://azitchat.com',hostname:'azitchat.com',pathname:'/',search:''},addEventListener(){}};const ctx={window:w,document:{referrer,cookie:''},localStorage:{getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)},navigator:{},URL,URLSearchParams,crypto:require('node:crypto').webcrypto,console};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../apiClient.js'),'utf8'),ctx);return w.ApiClient.getAcquisition().source;}
 assert.equal(sourceFor('https://www.azitchat.com/'),'direct');
 assert.equal(sourceFor('https://azitchat.com.other.example/'),'azitchat.com.other.example','external lookalikes must not be mistaken for internal navigation');
 console.log('PASS acquisition: URL queries and unknown paths excluded at browser and server; source and campaign retained');
} finally {db.sql.close();fs.rmSync(tmp,{recursive:true,force:true});}
