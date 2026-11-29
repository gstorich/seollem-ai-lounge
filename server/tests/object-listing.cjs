'use strict';
const assert=require('node:assert/strict');
const {listAll}=require('../services/objectListing');
const page=(truncated,contents='',token='')=>`<?xml version="1.0"?><ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><IsTruncated>${truncated}</IsTruncated>${contents}${token&&`<NextContinuationToken>${token}</NextContinuationToken>`}</ListBucketResult>`;
const entry=key=>`<Contents><Key>${key}</Key><Size>10</Size></Contents>`;
(async()=>{
 const seen=[];
 const result=await listAll('private/',async token=>{seen.push(token);return token ? page('false',entry('private/b&amp;c')) : page('true',entry('private/a'),'next&amp;token');});
 assert.deepEqual(seen,['','next&token']);assert.deepEqual(result,['private/a','private/b&c']);
 for (const bad of [page('true',entry('private/a')),page('false',entry('private/a'),'extra'),'<ListBucketResult>',page('false','<Contents><Size>10</Size></Contents>'),page('false',entry('wrong/key')),page('false',entry('private/a&bogus;'))]) await assert.rejects(listAll('private/',async()=>bad));
 await assert.rejects(listAll('private/',async()=>page('true','','repeat')),/PAGINATION_LOOP/);
 let count=0;await assert.rejects(listAll('private/',async()=>++count===1?page('true',entry('private/a'),'next'):page('false',entry('private/a'))),/DUPLICATE_KEY/);
 await assert.rejects(listAll('private/',async()=>page('false','<KeyCount>2</KeyCount>'+entry('private/a'))),/INVALID_XML/);
 const store=require('../services/objectStorage'), backup=require('../scripts/backup-store.cjs');
 let removals=0;store.list=async prefix=>listAll(prefix,async()=>page('true',entry(prefix+'20200101T000000Z/part')));store.remove=async()=>{removals++;};
 await assert.rejects(backup.prune(),/INVALID_PAGINATION/);assert.equal(removals,0,'incomplete inventory must not prune backups');
 console.log('PASS paginated listing, XML escapes, truncated and malformed responses, repeated tokens and duplicate objects');
})().catch(e=>{console.error(e);process.exitCode=1});
