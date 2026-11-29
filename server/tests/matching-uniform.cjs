'use strict';
const assert=require('node:assert/strict');
const service=require('../services/characterService');
const catalog=service.getAllCharacters();
const candidates=catalog.filter(c=>c.gender==='female').slice(0,4);
assert.equal(candidates.length,4);
const keep=new Set(candidates.map(c=>c.id));
const met=catalog.filter(c=>!keep.has(c.id)).map(c=>c.id);
const oldRandom=Math.random;
try {
 const selected=[];
 for(let i=0;i<candidates.length;i++){
  Math.random=()=>(i+0.5)/candidates.length;
  const result=service.findMatch({gender:'female'},met);
  assert.equal(result._matchMode,'random');
  selected.push(result.id);
 }
 assert.deepEqual(selected,candidates.map(c=>c.id),'each eligible candidate occupies an equal interval');
 assert.equal(service.findMatch({gender:'male'},met),null,'filters and seen exclusions stay enforced');
} finally {Math.random=oldRandom;}
console.log('PASS uniform candidate intervals, user filter and seen exclusion');
