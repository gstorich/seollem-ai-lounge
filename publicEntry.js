(()=>{
  'use strict';
  // Preserve only campaign attribution when a visitor chooses to enter chat.
  // No account is created and no analytics request is made on this guide page.
  const allowed=['utm_source','utm_medium','utm_campaign','utm_content','utm_term','gclid','fbclid','audience'];
  const query=new URLSearchParams(location.search);
  const attribution=new URLSearchParams();
  for(const key of allowed){const value=query.get(key);if(value&&(key!=='audience'||value==='men'||value==='women'))attribution.set(key,value.slice(0,200));}
  if(!attribution.has('utm_source')&&!attribution.has('gclid')&&!attribution.has('fbclid')){
    try{
      const host=new URL(document.referrer).hostname;
      if(/(^|\.)google\.(com|co\.kr|co\.jp|co\.uk)$/.test(host)){
        attribution.set('utm_source','google');attribution.set('utm_medium','organic');
      }else if(/(^|\.)naver\.com$/.test(host)){
        attribution.set('utm_source','naver');attribution.set('utm_medium',host.includes('search.')?'organic':'referral');
      }
    }catch{}
  }
  document.querySelectorAll('a[data-chat-entry]').forEach(link=>{
    const url=new URL(link.getAttribute('href'),location.origin);
    for(const [key,value] of attribution)url.searchParams.set(key,value);
    link.href=url.pathname+url.search;
  });
})();
