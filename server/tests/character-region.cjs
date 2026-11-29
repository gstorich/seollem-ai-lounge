'use strict';
const assert=require('node:assert/strict');
const service=require('../services/characterService');
const characters=service.getAllCharacters();
const seoul=characters.find(c=>c.area?.startsWith('서울'));
const busan=characters.find(c=>c.area?.startsWith('부산'));
assert(seoul&&busan);
const options=[{conversation:{kind:'chat'},testModel:'z-ai-glm-5-3-flash'},{conversation:{kind:'chat'}},{conversation:{kind:'greeting'},greeting:true}];
for(const c of [seoul,busan])for(const o of options){
 const area=c.area.split('·')[0].trim();const prompt=service.buildSystemPrompt(service.getCharacterById(c.id),o);
 assert(prompt.includes(area),`Prompt must include ${area}`);
 assert(prompt.includes('이용자의 지역으로 추정하거나 바꾸지 않습니다'));
 assert(!prompt.includes('아산'), 'Unrelated Asan example must not bias this profile');
}
const blank={...service.getCharacterById(seoul.id),area:''};
for(const o of options)assert(service.buildSystemPrompt(blank,o).includes('거주지를 추측하거나 만들어내지 않습니다'));
console.log('PASS: each model path uses its own broad region, no Asan example bias, unknown region is not invented');
