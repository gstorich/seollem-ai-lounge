(()=>{'use strict';
async function render({host,api,esc}){
 const state=await api('/security/mfa');
 host.innerHTML=`<section class="card"><h2>관리자 추가 인증</h2><p class="notice">${state.enabled?'사용 중 · 로그인할 때 관리자 비밀번호와 인증 앱 번호 또는 복구 코드가 필요합니다.':'현재 비밀번호로만 로그인하고 있습니다. 인증 앱을 연결하면 비밀번호가 노출돼도 추가 인증 없이 관리 화면에 접근할 수 없습니다.'}</p><p class="muted">휴대폰 문자 로그인과 관계없는 관리자 전용 보안 설정입니다. Google Authenticator 등 시간 기반 인증 앱을 사용할 수 있습니다. 설정 완료 시 기존 관리자 로그인은 만료됩니다.</p>${state.enabled?`<p>남은 복구 코드 ${Number(state.recoveryRemaining)}개</p>`:''}<form id="mfaSettings"><label for="mfaPassword">현재 관리자 비밀번호</label><input id="mfaPassword" type="password" autocomplete="current-password" required maxlength="200"><label for="mfaSettingsCode">인증 앱의 새 6자리 번호 또는 복구 코드</label><input id="mfaSettingsCode" type="text" autocomplete="one-time-code" maxlength="80"><div id="mfaEnrollment" hidden class="notice"><p>인증 앱에서 계정을 직접 추가하고 아래 설정 키를 입력해주세요. 유형은 시간 기반입니다. 키는 10분간 유효하며 다른 사람에게 보내지 마세요.</p><code id="mfaSecret" style="display:block;word-break:break-all;font-size:17px;user-select:all"></code></div><div class="row spaced">${state.enabled?'<button data-action="recovery" class="primary">복구 코드 새로 발급</button><button data-action="disable">추가 인증 해제</button>':'<button data-action="setup" class="primary">인증 앱 연결 시작</button><button data-action="enable" class="primary" hidden>인증번호 확인 · 사용 시작</button>'}</div><p id="mfaResult" role="status"></p></form><section id="mfaRecovery" hidden class="notice"><h3>복구 코드를 따로 보관해주세요</h3><p>인증 앱을 사용할 수 없을 때 비밀번호와 함께 로그인에 사용할 수 있습니다. 각 코드는 한 번만 사용할 수 있고 다시 표시하지 않습니다. 새 코드를 발급하면 기존 코드는 모두 만료됩니다.</p><textarea id="mfaRecoveryCodes" readonly rows="8" aria-label="일회용 복구 코드"></textarea><button id="copyMfaRecovery" type="button">복구 코드 복사</button><p id="mfaCopyResult" role="status"></p></section><p class="muted">이미 사용한 인증번호는 다시 사용할 수 없습니다. 다음 번호로 바뀐 뒤 입력하거나 사용하지 않은 복구 코드를 이용하세요. 인증 앱과 복구 코드를 모두 잃어버린 경우 서버 운영자를 통한 별도 계정 소유 확인이 필요합니다.</p></section>`;
 const form=host.querySelector('#mfaSettings'),result=host.querySelector('#mfaResult');
 form.onsubmit=async event=>{event.preventDefault();const action=event.submitter?.dataset.action;if(!action)return;const buttons=[...form.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);result.textContent='확인하고 있습니다.';
 try{
  const response=await api('/security/mfa/'+action,'POST',{password:form.querySelector('#mfaPassword').value,code:form.querySelector('#mfaSettingsCode').value});
  form.querySelector('#mfaPassword').value='';form.querySelector('#mfaSettingsCode').value='';
  if(action==='setup'){host.querySelector('#mfaEnrollment').hidden=false;host.querySelector('#mfaSecret').textContent=response.secret;form.querySelector('[data-action=enable]').hidden=false;result.textContent='인증 앱에 키를 추가한 뒤 비밀번호와 현재 인증번호를 입력해주세요.';}
  else{
   await render({host,api,esc});
   host.querySelector('#mfaResult').textContent=action==='disable'?'추가 인증을 해제했습니다.':'추가 인증 설정을 저장했습니다.';
   if(response.recoveryCodes){host.querySelector('#mfaRecovery').hidden=false;host.querySelector('#mfaRecoveryCodes').value=response.recoveryCodes.join('\n');}
  }
 }catch(error){result.textContent=error.message;}finally{buttons.forEach(b=>b.disabled=false);}
 };
 host.querySelector('#copyMfaRecovery').onclick=async()=>{try{await navigator.clipboard.writeText(host.querySelector('#mfaRecoveryCodes').value);host.querySelector('#mfaCopyResult').textContent='복사했습니다. 안전한 곳에 보관해주세요.';}catch{host.querySelector('#mfaCopyResult').textContent='복사하지 못했습니다. 코드를 선택해 직접 보관해주세요.';}};
}
window.AzitAdminSecurity={render};
})();
