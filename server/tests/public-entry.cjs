'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..');
const source=fs.readFileSync(path.join(root,'publicEntry.js'),'utf8');
function run(search,referrer=''){
  const links=[{getAttribute:()=> '/?start=1'}];
  vm.runInNewContext(source,{URL,URLSearchParams,location:{origin:'https://azitchat.com',search},document:{referrer,querySelectorAll:()=>links}});
  return new URL(links[0].href,'https://azitchat.com');
}
let url=run('?utm_campaign=campaign&utm_content=ad02&gclid=click&phone=PRIVATE&message=PRIVATE&token=PRIVATE');
assert.equal(url.searchParams.get('start'),'1');assert.equal(url.searchParams.get('utm_content'),'ad02');assert.equal(url.searchParams.get('gclid'),'click');assert(!url.href.includes('PRIVATE'));
url=run('','https://www.google.com/search?q=PRIVATE');assert.equal(url.searchParams.get('utm_source'),'google');assert.equal(url.searchParams.get('utm_medium'),'organic');assert(!url.href.includes('PRIVATE'));
url=run('?audience=women&utm_source=meta');assert.equal(url.searchParams.get('audience'),'women');assert.equal(url.searchParams.get('utm_source'),'meta');
url=run('?audience=unexpected');assert.equal(url.searchParams.get('audience'),null);
url=run('?utm_source=custom','https://www.google.com/');assert.equal(url.searchParams.get('utm_source'),'custom');
url=run('','https://azitchat.com/about');assert.equal(url.searchParams.get('utm_source'),null);
url=run('','https://evilgoogle.com/search');assert.equal(url.searchParams.get('utm_source'),null);
const page=fs.readFileSync(path.join(root,'guide.html'),'utf8');assert(page.includes('data-chat-entry'));assert(page.includes('실제 사람을 연결'));assert(!page.includes('apiClient.js'));
console.log('PASS public entry: explicit start intent, campaign preservation, no query/private-referrer leaks, guide without guest creation');
