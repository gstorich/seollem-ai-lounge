(()=>{'use strict';let pending=null;
function ensure(options={}){if(pending)return pending;pending=new Promise((resolve,reject)=>{
 let versionRequest=ApiClient.request('/legal/status');versionRequest.catch(()=>{});
 const dialog=document.createElement('dialog');dialog.className='legal-dialog';dialog.setAttribute('aria-labelledby','legalTitle');
 dialog.style.cssText='max-height:calc(100dvh - 32px);overflow-y:auto;max-width:380px;width:calc(100% - 36px);padding:24px 20px 20px;border:1px solid rgba(0,0,0,0.08);border-radius:22px;color:#1c1917;background:#fff9ef;font:16px/1.6 -apple-system,BlinkMacSystemFont,sans-serif;box-shadow:0 20px 50px rgba(0,0,0,0.22);';
 dialog.innerHTML = `
  <h2 id="legalTitle" style="margin:0 0 8px;font-size:21px;font-weight:700;color:#1c1917;">아지트챗 시작하기</h2>
  <p style="margin:0 0 16px;font-size:16px;color:#554b41;line-height:1.5;">아래 내용을 확인하고 동의하면 시작할 수 있어요.</p>
  <ul style="margin:0;background:#f2e8da;border-radius:12px;padding:14px 16px 14px 30px;font-size:15px;color:#302820;line-height:1.65;">
    <li style="margin-bottom:8px;"><a href="/terms" target="_blank" rel="noopener">이용약관</a>에 동의합니다. <a href="/terms#hearts" target="_blank" rel="noopener">하트 차감·유효기간</a>과 <a href="/refund" target="_blank" rel="noopener">환불 기준</a>을 확인할 수 있습니다.</li>
    <li style="margin-bottom:8px;"><a href="/privacy" target="_blank" rel="noopener">개인정보처리방침</a>과 <a href="/privacy#overseas" target="_blank" rel="noopener">AI 국외처리 안내</a>를 확인했습니다. 답변 생성에 필요한 대화 내용은 Venice.ai로 전송됩니다.</li>
    <li style="margin-bottom:8px;">대화 상대는 AI이며 답변이 사실과 다를 수 있습니다.</li>
    <li><strong>저는 만 18세 이상입니다.</strong></li>
  </ul>
  <form style="display:flex;flex-direction:column;gap:8px;margin-top:16px;">
    <p data-error role="alert" style="margin:0;font-size:15px;color:#b42318;text-align:center;"></p>
    <button type="submit" style="width:100%;min-height:54px;background:#c48726;color:#20180f;border:0;border-radius:13px;font-size:17px;font-weight:700;cursor:pointer;">모두 확인하고 동의하기</button>
    <button type="button" data-close style="width:100%;min-height:48px;background:transparent;color:#655545;border:0;font-size:15px;cursor:pointer;">다음에 하기</button>
  </form>`;
 window.AzitJourney?.track('legal_shown');
 let settled=false;function finish(error){if(settled)return;settled=true;dialog.close();dialog.remove();pending=null;window.AzitJourney?.track(error?'legal_cancelled':'legal_accepted');error?reject(error):resolve();}
 dialog.addEventListener('cancel',e=>{e.preventDefault();finish(Error('안내 확인 후 대화를 이용할 수 있습니다.'));});
 dialog.querySelector('[data-close]').onclick=()=>finish(Error('안내 확인 후 대화를 이용할 수 있습니다.'));
 dialog.querySelector('form').onsubmit=async e=>{e.preventDefault();const button=e.target.querySelector('[type=submit]');button.disabled=true;button.textContent='시작하는 중...';try{let acceptance;if(options.legalVersion){acceptance=ApiClient.request('/legal/accept','POST',{version:options.legalVersion,atLeast18:true,termsAccepted:true,privacyAcknowledged:true,aiNoticeAcknowledged:true},{keepalive:true});options.onConfirm?.();}else{const s=await (versionRequest||(versionRequest=ApiClient.request('/legal/status')));acceptance=ApiClient.request('/legal/accept','POST',{version:s.version,atLeast18:true,termsAccepted:true,privacyAcknowledged:true,aiNoticeAcknowledged:true},{keepalive:true});}await acceptance;finish();}catch(error){versionRequest=null;window.AzitJourney?.track('legal_failed');dialog.querySelector('[data-error]').textContent=error.message;button.disabled=false;button.textContent='모두 확인하고 동의하기';}};
 document.body.appendChild(dialog);dialog.showModal();
 });return pending;}
window.AzitLegal={ensure};
})();
