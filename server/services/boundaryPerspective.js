'use strict';
// Only repair a directly stated first-person personal boundary, never infer a
// person's age, occupation, relationship, or the content of a boundary.
function repair(history,reply,casual=false){
 if(!Array.isArray(history)||typeof reply!=='string')return reply;
 const users=history.filter(m=>m.role==='user'&&typeof m.content==='string');const q=users.at(-1)?.content||'';
 if(!/(?:그만|하지\s*말|말아\s*달|원치|싫어)/.test(q)||!/(?:농담|말|얘기|이야기)/.test(q)||!/(?:뭐|무엇|어떤|무슨|기억)/.test(q))return reply;
 const prior=users.slice(0,-1);const properties=['나이','직업','이름','외모'];
 for(const property of properties){
  const explicit=new RegExp('(?:제|저의|내|나의)\\s*'+property+'.{0,30}(?:농담|놀리|놀리는).{0,30}(?:싫|하지\\s*말|말아\\s*주|그만|원치)');
  const i=prior.findLastIndex(m=>explicit.test(m.content));
  if(i<0||prior.slice(i+1).some(m=>m.content.includes(property)))continue;
  const pattern=new RegExp('(?:제|저의|내|나의)\\s*'+property+'(?=(?:를|을|가|이|로|에|에\u0020대한|\u0020관련|\u0020가지고))','g');
  if(pattern.test(reply))return reply.replace(pattern,(casual?'네 ':'말씀하신 ')+property);
 }
 return reply;
}
module.exports={repair};
