'use strict';
// Fail closed when an S3 listing page is incomplete or inconsistent.
function decode(value) {
  if (/&(?!#x[0-9a-fA-F]+;|#[0-9]+;|amp;|lt;|gt;|quot;|apos;)/.test(value)) throw Error('R2_LIST_INVALID_XML');
  return value.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g, (_, entity) => {
    const named = {amp:'&', lt:'<', gt:'>', quot:'"', apos:"'"};
    if (named[entity]) return named[entity];
    const n = entity[1] === 'x' ? parseInt(entity.slice(2),16) : parseInt(entity.slice(1),10);
    if (!Number.isInteger(n) || n < 1 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) throw Error('R2_LIST_INVALID_XML');
    return String.fromCodePoint(n);
  });
}
function one(xml,name,required=true) {
  const matches=[...xml.matchAll(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`,'g'))];
  if (matches.length > 1 || (required && matches.length !== 1)) throw Error('R2_LIST_INVALID_XML');
  return matches.length ? decode(matches[0][1]) : null;
}
function parsePage(xml,prefix) {
  if (typeof xml !== 'string' || !/^\s*(?:<\?xml[^>]*\?>\s*)?<ListBucketResult(?:\s[^>]*)?>[\s\S]*<\/ListBucketResult>\s*$/.test(xml)) throw Error('R2_LIST_INVALID_XML');
  const truncated=one(xml,'IsTruncated');
  if (truncated !== 'true' && truncated !== 'false') throw Error('R2_LIST_INVALID_XML');
  const token=one(xml,'NextContinuationToken',false);
  if ((truncated === 'true' && !token) || (truncated === 'false' && token !== null)) throw Error('R2_LIST_INVALID_PAGINATION');
  const blocks=[...xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)];
  if ((xml.match(/<Contents>/g)||[]).length !== blocks.length) throw Error('R2_LIST_INVALID_XML');
  const keys=blocks.map(m=>one(m[1],'Key'));
  const count=one(xml,'KeyCount',false);
  if (count !== null && (!/^\d+$/.test(count) || Number(count) !== keys.length)) throw Error('R2_LIST_INVALID_XML');
  if (keys.some(key=>!key || !key.startsWith(prefix))) throw Error('R2_LIST_INVALID_KEY');
  return {keys,token};
}
async function listAll(prefix,readPage) {
  if (typeof prefix !== 'string' || !prefix) throw Error('R2_LIST_INVALID_PREFIX');
  const keys=[],seenKeys=new Set(),seenTokens=new Set(); let token='';
  do {
    const page=parsePage(await readPage(token),prefix);
    for (const key of page.keys) {
      if (seenKeys.has(key)) throw Error('R2_LIST_DUPLICATE_KEY');
      seenKeys.add(key); keys.push(key);
    }
    token=page.token||'';
    if (token && seenTokens.has(token)) throw Error('R2_LIST_PAGINATION_LOOP');
    if (token) seenTokens.add(token);
  } while (token);
  return keys;
}
module.exports={parsePage,listAll};
