'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../../index.html'),'utf8'),start=html.indexOf('      const genderFemaleActiveCls ='),end=html.indexOf('      const unmetPool =',start);assert(start>0&&end>start);
function button(key,value){return {attrs:{['data-'+key]:value},getAttribute(name){return this.attrs[name]},setAttribute(name,value){this.attrs[name]=value}};}
const groups={'.filter-gender-btn':[button('gender','female'),button('gender','male')],'.filter-age-btn':[button('age','all'),button('age','40')],'.filter-trait-btn':[button('trait','all'),button('trait','calm')],'.filter-region-btn':[button('region','all'),button('region','서울')]};
const ctx={document:{querySelectorAll:selector=>groups[selector]},state:{matchFilter:{gender:'male'}},localStorage:{getItem:()=>null},ages:['40'],traits:[],regions:['서울']};
vm.runInNewContext(html.slice(start,end),ctx);
for(const [selector,expected] of Object.entries({'.filter-gender-btn':['false','true'],'.filter-age-btn':['false','true'],'.filter-trait-btn':['true','false'],'.filter-region-btn':['false','true']}))assert.deepEqual(groups[selector].map(b=>b.attrs['aria-pressed']),expected,selector);
for(const id of ['filterGenderGroup','filterAgeGroup','filterTraitGroup','filterRegionGroup'])assert(new RegExp(`id="${id}" role="group" aria-label="[^"]+"`).test(html));
assert(html.includes('id="btnCloseMatchFilter" type="button" aria-label="대화 상대 조건 닫기"'));
console.log('PASS filter groups and selected states are exposed to assistive technology');
