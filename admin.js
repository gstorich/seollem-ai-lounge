(()=>{'use strict';
const $=id=>document.getElementById(id),esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=value=>Number(value||0).toLocaleString('ko-KR',{maximumFractionDigits:1}),date=value=>value?new Date(value).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}):'-';
const labels={open:'접수',in_progress:'처리 중',answered:'답변 완료',closed:'종료',account:'계정·인증',hearts:'하트',chat:'대화',payment:'결제',privacy_access:'개인정보 열람',privacy_correct:'개인정보 정정',privacy_delete:'탈퇴·삭제',privacy_stop:'처리정지',other:'기타'};
let detailSequence=0;
let view='overview',page=0,query='',status='all',ticketCategory='all',ticketRetentionReview=false,ticketPrivacyAged=false,chatKind='all',engagement='all',chatCharacter='',eventFlow='all',eventTests=false,eventProblems=false;
async function api(route,method='GET',body){const r=await fetch('/api/admin'+route,{method,credentials:'same-origin',headers:{'Content-Type':'application/json','X-Azit-Admin':'1'},...(body===undefined?{}:{body:JSON.stringify(body)})});let d;try{d=await r.json();}catch{d={error:'요청을 처리하지 못했습니다.'};}if(!r.ok){if(r.status===401&&route!=='/session')showLogin();throw Error(d.error||'요청에 실패했습니다.');}return d;}
function phoneDisplay(phone,userId){if(!phone)return esc(userId);const masked=String(phone).replace(/(\d{3})\d{3,4}(\d{4})/,'$1-****-$2');return `<span class="admin-phone"><span>${esc(masked)}</span> <button type="button" data-phone-user="${esc(userId)}" data-phone-masked="${esc(masked)}" aria-expanded="false">전체 번호 보기</button></span>`;}
function bindPhones(){document.querySelectorAll('[data-phone-user]').forEach(b=>b.onclick=async()=>{if(b.getAttribute('aria-expanded')==='true'){b.previousElementSibling.textContent=b.dataset.phoneMasked;b.textContent='전체 번호 보기';b.setAttribute('aria-expanded','false');return;}b.disabled=true;try{const {customer}=await api('/customers/'+encodeURIComponent(b.dataset.phoneUser));if(!customer.phone)throw Error('연결된 전화번호가 없습니다.');b.previousElementSibling.textContent=customer.phone;b.textContent='번호 숨기기';b.setAttribute('aria-expanded','true');}catch(e){if($('detail').open)$('detailError').textContent=e.message;else $('error').textContent=e.message;}finally{b.disabled=false;}});}
function showLogin(){detailSequence++;$('login').hidden=false;$('app').hidden=true;if($('detail').open)$('detail').close();$('content').replaceChildren();}
async function load(){ $('error').textContent='';$('content').innerHTML='<p class="loading">불러오는 중…</p>';try{await render();bindPhones();}catch(e){$('error').textContent=e.message;$('content').replaceChildren();}}
function pager(total,size){return `<div class="pager"><button id="previous" ${page===0?'disabled':''}>이전</button><span class="muted">${page+1} 페이지 · ${fmt(total)}건</span><button id="next" ${(page+1)*size>=total?'disabled':''}>다음</button></div>`;}
function bindPager(){if($('previous'))$('previous').onclick=()=>{page--;load();};if($('next'))$('next').onclick=()=>{page++;load();};}
async function render(){
 if(view==='aiReports'){await window.AzitAiReportAdmin.render({api,esc,fmt,date});return;}
 if(view==='safety'){
  const d=await api('/safety-monitoring?page='+page+'&days='+$('days').value);
  const ages={adult_test:'테스트 권한 · 기관 인증 아님',unknown:'연령 미확인·미인증',under19:'기관 확인 19세 미만',adult:'기관 확인 19세 이상'},reasons={ADULT_VERIFICATION_REQUIRED:'성인인증 필요 · 전달 차단',CONTENT_NOT_ALLOWED:'제공 금지 내용 · 전달 차단',LLM_INVALID_SAFETY:'안전 검사 장애 · 전달 차단',SAFETY_CHECK_UNAVAILABLE:'안전 검사 통신·응답 장애 · 전달 차단'};
  const stages={input:'사용자 입력',output:'AI 답변 후보',unknown:'기존 기록·단계 미상'},categories={adultTransition:'성인 대화 진입',sexualContent:'성인 제한 내용',explicitContent:'공급자 제한 표현',sexualMinors:'미성년자 성적 대상화',nonConsensualSex:'비동의·강압적 성적 내용',realPersonSexualization:'실존 인물 성적 침해',seriousHarm:'중대한 위해',unknown:'기존 기록·분류 미상'};
  $('content').innerHTML=`<section class="card"><h2>연령·콘텐츠 보호 모니터링</h2><p>최근 최대 30일 기록 · ${fmt(d.total)}건</p>${d.recordingHealth?.failures?`<div class="notice" role="alert">서버 시작 이후 안전 기록 저장 실패 ${fmt(d.recordingHealth.failures)}건이 있어 아래 집계에 누락이 있을 수 있습니다. 최근 실패 ${date(d.recordingHealth.lastFailureAt)} · 서버 로그를 확인해 주세요.</div>`:''}<p class="muted">저장 장애 표시는 현재 서버 실행 이후만 확인할 수 있습니다. 재시작 전 장애 여부는 서버 로그를 확인해 주세요.</p><p class="muted">연령 미확인자를 미성년자로 단정하지 않습니다. 기관 확인 결과와 차단 당시 상태를 구분합니다. 도입 이후 발생 건부터 기록하며 과거 이력을 소급 생성하지 않습니다. 재시도는 별도 발생 건입니다. 차단 시 하트는 차감되지 않습니다.</p>${(d.stages||[]).map(x=>`<p>${esc(stages[x.stage]||stages.unknown)} · ${esc(x.kind)}: ${fmt(x.n)}건</p>`).join('')}${(d.characters||[]).length?`<p class="muted">캐릭터별 발생: ${(d.characters||[]).map(x=>esc(x.character_id)+' '+fmt(x.n)+'건').join(' · ')}</p>`:''}${d.counts.map(x=>`<p>${esc(ages[x.age_group])} · ${esc(reasons[x.reason])}: ${fmt(x.n)}건</p>`).join('')}<div class="table-scroll"><table><thead><tr><th>시각</th><th>고객 ID</th><th>인증 상태</th><th>종류·캐릭터</th><th>검사 단계·분류</th><th>처리 결과</th></tr></thead><tbody>${d.items.map(x=>`<tr><td>${date(x.created_at)}</td><td><button data-customer="${esc(x.user_id)}">${esc(/^01[0-9]{8,9}$/.test(x.user_id)?x.user_id.replace(/(\d{3})\d{4}(\d{4})/,'$1-****-$2'):x.user_id)}</button></td><td>${esc(ages[x.age_group])}</td><td>${esc(x.kind)} · ${esc(x.character_id)}</td><td>${esc(stages[x.stage]||stages.unknown)} · ${esc(categories[x.category]||categories.unknown)}</td><td>${esc(reasons[x.reason])}</td></tr>`).join('')}</tbody></table></div>${d.total?'':'<p>해당 기간에 기록된 차단·안전 검사 장애가 없습니다.</p>'}${pager(d.total,30)}</section>`;
  bindPager();document.querySelectorAll('[data-customer]').forEach(b=>b.onclick=()=>openCustomer(b.dataset.customer));return;
 }
 if(view==='events'){
  const d=await api('/commerce/events?days='+$('days').value+'&page='+page+'&flow='+eventFlow+'&tests='+(eventTests?'1':'0')+'&onlyProblems='+(eventProblems?'1':'0'));
  const flows={phone:'문자·로그인',identity:'본인·성인인증',payment:'결제',refund:'환불'},stages={entry_viewed:'진입 화면 조회',phone_required:'번호 연결 필요',confirmation_required:'구매 조건 확인 필요',service_unavailable:'개통 전·이용 불가 안내',prepared:'요청 생성',prepare_ok:'요청 생성 응답',prepare_failed:'요청 생성 실패',send_ok:'문자 발송 완료',send_failed:'문자 발송 실패',verify_ok:'결과 확인 완료',verify_failed:'결과 확인 실패',complete_ok:'인증 확인 완료',complete_failed:'인증 확인 실패',sdk_opened:'외부 창 호출',sdk_returned:'외부 창 응답',sdk_cancelled:'미완료·취소 응답',sdk_error:'외부 창 오류',return_received:'복귀 페이지 도착',paid:'결제 확정',ready:'승인 대기',pending:'승인 대기',failed:'결제 실패',refunded:'전액 취소 확정',partially_refunded:'일부 취소 확정',verified_adult:'19세 이상 확인',verified_under19:'19세 미만 확인',refund_pending:'환불 결과 대기',refund_ok:'환불 요청 처리',refund_failed:'환불 요청 실패',recovered:'기관 재조회 정상 확인',cancelled_before_credit:'지급 전 취소',completed:'환불 확정',error:'기관 조회·검증 오류'};
  const diagnostic=code=>({OTP_INVALID_INPUT:'번호·인증번호 입력 형식 확인',SMS_NOT_READY:'문자 서비스 개통·설정 확인',OTP_COOLDOWN:'60초 후 재발송 안내',OTP_DAILY_LIMIT:'당일 발송 한도: 다음 날 재시도 안내',SMS_SEND_FAILED:'문자 발송사 설정·잔액·연결 확인',OTP_INVALID_OR_EXPIRED:'5분 만료·5회 오입력 확인 후 새 인증 안내',ACCOUNT_MESSAGE_CONFLICT:'대화 기록 충돌: 두 계정의 기록을 보존하고 고객센터에서 확인',HTTP_400:'입력 오류·만료·시도 횟수 확인',HTTP_429:'발송·요청 제한: 잠시 후 직접 재시도 안내',HTTP_502:'문자 발송사 연결 실패: 설정·잔액 확인',HTTP_503:'서비스 개통·설정 또는 공급자 연결 확인',IDENTITY_EXPIRED:'인증 요청 만료: 고객이 새 인증 시작',IDENTITY_MISMATCH:'계정 번호·채널·기관 확인 불일치: 수동 성인 부여 금지',PAYMENT_MISMATCH:'주문·금액·상점 검증 불일치: PG 거래 내역 조사',REFUND_CHECK_PENDING:'환불 결과 불확실: PG 결과 재조회, 취소 중복 요청 금지',PROVIDER_ERROR:'공급자 연결·거래 내역 확인 필요'})[code]||code;
  const masked=id=>/^01[0-9]{8,9}$/.test(id)?id.replace(/(\d{3})\d{4}(\d{4})/,'$1-****-$2'):id;
  const row=x=>`<tr><td>${date(x.created_at)}</td><td>${esc(flows[x.flow])}<br><small>${esc(x.flow_id)}</small><br><button data-customer="${esc(x.user_id)}">${esc(masked(x.user_id))}</button></td><td>${esc(stages[x.stage]||x.stage)}<br><small>${esc(diagnostic(x.code||''))} · ${esc(x.source==='browser'?'브라우저 관측':'서버 확인')} · ${esc(x.mode)}</small></td><td>${esc(x.case_state==='resolved'?'처리 완료':'')}${x.note?'<p>'+esc(x.note)+'</p>':''}<button data-event-id="${x.id}">경과·대응</button></td></tr>`;
  $('content').innerHTML=`<div class="commerce-events"><section class="card"><h2>인증·결제 운영 이벤트</h2><p>문자 인증부터 결제·환불까지 단계별로 확인합니다. 기록은 최대 90일 보관하며 도입 이후 발생 건부터 집계합니다.</p><p class="muted">기본값은 테스트 계정·연결 기기·테스트 모드 제외입니다. 브라우저 관측은 실제 성공을 의미하지 않으며 결제·성인 여부는 서버의 기관 조회 결과로 확정합니다. 단계별 건수는 동일 기간의 발생 건수이며 순차 전환율이 아닙니다.</p><div class="row event-filters"><select id="eventFlow" aria-label="업무 종류"><option value="all">전체 업무</option>${Object.entries(flows).map(([k,v])=>`<option value="${k}" ${eventFlow===k?'selected':''}>${v}</option>`).join('')}</select><label><input id="eventTests" type="checkbox" ${eventTests?'checked':''}> 테스트 포함</label><label><input id="eventProblems" type="checkbox" ${eventProblems?'checked':''}> 오류·취소·환불 대기만</label></div></section><section class="card"><h2>확인 필요 · 최대 100건</h2><p class="muted">조회·발송 실패와 환불 확인 대기, 15분 이상 남은 미완료 요청입니다. 창을 닫은 이탈일 수도 있으므로 중복 결제·환불을 유도하지 마세요.</p>${d.problems.length?`<div class="table-scroll"><table><tbody>${d.problems.map(row).join('')}</tbody></table></div>`:'<p>현재 조건에서 확인이 필요한 기록이 없습니다.</p>'}</section><section class="card"><h2>단계별 발생 현황</h2><div class="table-scroll"><table><thead><tr><th>업무</th><th>단계</th><th>출처·코드</th><th>발생 / 요청 수</th></tr></thead><tbody>${d.counts.map(x=>`<tr><td>${esc(flows[x.flow])}</td><td>${esc(stages[x.stage]||x.stage)}</td><td>${esc(x.source)} ${esc(x.code)}</td><td>${fmt(x.n)} / ${fmt(x.attempts)}</td></tr>`).join('')}</tbody></table></div></section><section class="card"><h2>최근 이벤트 · ${fmt(d.total)}건</h2><div class="table-scroll"><table><thead><tr><th>시각</th><th>업무·요청·고객</th><th>단계</th><th>대응</th></tr></thead><tbody>${d.items.map(row).join('')}</tbody></table></div>${pager(d.total,30)}</section></div>`;
  bindPager();for(const id of ['eventFlow','eventTests','eventProblems'])$(id).onchange=()=>{eventFlow=$('eventFlow').value;eventTests=$('eventTests').checked;eventProblems=$('eventProblems').checked;page=0;load();};
  document.querySelectorAll('[data-customer]').forEach(b=>b.onclick=()=>openCustomer(b.dataset.customer));
  document.querySelectorAll('[data-event-id]').forEach(b=>b.onclick=async()=>{try{
   const x=[...d.items,...d.problems].find(x=>String(x.id)===b.dataset.eventId),route='/commerce/events/'+x.flow+'/'+encodeURIComponent(x.flow_id),t=await api(route);
   $('detailTitle').textContent=flows[x.flow]+' 처리 경과';$('detailError').textContent='';$('detailContent').innerHTML=`<p class="muted">${esc(x.flow_id)}</p><p>처리 완료 표시는 운영 메모입니다. 결제 승인이나 성인 권한을 변경하지 않습니다.</p><div class="row">${x.flow_id.startsWith('entry_')?'<p>화면 진입 기록입니다. 기관에 제출된 요청이 없습니다.</p>':['payment','refund'].includes(x.flow)?'<button id="eventCheck">PG 결과 재조회</button>':x.flow==='identity'?'<button id="eventCheck">인증기관 결과 재조회</button>':'<p>인증번호는 조회할 수 없습니다. 고객에게 발송 제한·만료 안내 후 직접 재인증하도록 안내하세요.</p>'}<a href="/support" target="_blank" rel="noopener">고객센터 안내 확인</a></div><label for="eventNote">처리 메모 · 인증번호·카드정보를 입력하지 마세요</label><textarea id="eventNote" maxlength="1000">${esc(x.note||'')}</textarea><div class="row"><button id="eventResolve">처리 완료로 표시</button><button id="eventReopen">다시 확인 필요</button></div><h3>최근 200개 경과</h3>${t.items.map(y=>`<p>${date(y.created_at)} · ${esc(stages[y.stage]||y.stage)} · ${esc(y.source)} ${esc(y.code)}</p>`).join('')}`;
   if(!$('detail').open)$('detail').showModal();
   for(const [id,state] of [['eventResolve','resolved'],['eventReopen','open']])$(id).onclick=async()=>{try{await api(route+'/case','POST',{state,note:$('eventNote').value});$('detail').close();await load();}catch(e){$('detailError').textContent=e.message;}};
   if($('eventCheck'))$('eventCheck').onclick=async()=>{const btn=$('eventCheck');btn.disabled=true;try{await api(x.flow==='identity'?'/commerce/identity/'+x.flow_id+'/check':'/commerce/'+x.flow_id+'/check','POST',{});$('detail').close();await load();}catch(e){$('detailError').textContent=e.message;btn.disabled=false;}};
  }catch(e){$('error').textContent=e.message;}});return;
 }
 if(view==='commerce'){
  const d=await api('/commerce?page='+page);
  $('content').innerHTML=`<section class="card"><h2>결제·환불 운영</h2><p>확인된 결제 ${fmt(d.totals.gross)}원 · 취소 ${fmt(d.totals.refunded)}원</p><p>카드 결제 ${d.paymentEnabled?'활성':'준비 중'} · 본인확인 ${d.identityEnabled?'활성':'준비 중'} · ${esc(d.mode)} 모드</p><p class="muted">구매 후 7일 이내이며 해당 구매분이 전량 미사용인 주문만 전액 환불합니다. 법정 환급 예외는 고객센터에서 별도 검토합니다. 결과 확인 중인 환불은 하트를 보류하고 중복 취소하지 않습니다. 확인 필요 건은 PG 취소 내역을 확인한 뒤 고객센터에서 안내하세요.</p></section><section class="card"><div class="table-scroll"><table><thead><tr><th>주문·고객</th><th>상품·금액</th><th>상태</th><th>미사용·환불</th><th>처리</th></tr></thead><tbody>${d.items.map(o=>`<tr><td>${esc(o.id)}<br>${esc(o.userId)}</td><td>${esc(o.name)}<br>${fmt(o.price)}원</td><td>${esc(o.status)}${o.refundPending?' · 환불 확인 중':''}${o.reviewRequired?' · 확인 필요':''}</td><td>${fmt(o.remainingPaidHearts)}하트<br>${fmt(o.refundableAmount)}원</td><td><button data-payment-check="${esc(o.id)}">결과 확인</button>${o.refundableAmount>0&&!o.refundPending?`<button data-payment-refund="${esc(o.id)}">전액 환불</button>`:''}</td></tr>`).join('')}</tbody></table></div>${pager(d.total,30)}</section>`;
  bindPager();document.querySelectorAll('[data-payment-check]').forEach(b=>b.onclick=async()=>{try{b.disabled=true;await api('/commerce/'+b.dataset.paymentCheck+'/check','POST',{});await load();}catch(e){$('error').textContent=e.message;b.disabled=false;}});
  document.querySelectorAll('[data-payment-refund]').forEach(b=>b.onclick=async()=>{if(!confirm('이 주문의 미사용 유료 하트를 환불할까요? 실제 PG 취소가 요청됩니다.'))return;try{b.disabled=true;await api('/commerce/'+b.dataset.paymentRefund+'/refund','POST',{});await load();}catch(e){$('error').textContent=e.message;b.disabled=false;}});return;
 }

 if(view==='overview'){
  const d=await api('/overview?days='+$('days').value),t=d.totals;
  const stats=[['전체 계정',t.customers,'인증 회원 + 게스트'],['휴대폰 인증 회원',t.members,'현재 보관 중인 인증 계정'],['게스트 세션',t.guests,'사람 수와 다릅니다 · 별도 목록에서 확인'],['대화한 게스트',t.engagedGuests,'사용자 메시지가 1개 이상'],['미사용 게스트',t.unusedGuests,'사용자 메시지가 없는 세션'],['기간 내 대화',t.chatTurns,'하트 차감이 발생한 대화'],['미처리 문의',t.openTickets,'접수 + 처리 중'],['활동 계정',t.activeAccounts,'기간 내 대화·재연결 사용'],['기간 내 신규 계정',t.newAccounts,'현재 남아 있는 계정 기준'],['보유 하트 총합',t.hearts,'현재 전체 계정 잔액']];
  $('content').innerHTML=`<div class="grid">${stats.map(([title,note,sub])=>`<div class="card"><div class="card-title">${title}</div><div class="stat">${fmt(note)}</div><small>${sub}</small></div>`).join('')}</div><div class="split"><section class="card"><h2>일별 대화 추이</h2><div class="bars">${d.daily.length?d.daily.map(x=>`<div class="bar" style="height:${Math.max(2,x.chatTurns/Math.max(...d.daily.map(v=>v.chatTurns))*100)}%" title="${esc(x.day)} · ${x.chatTurns}회"></div>`).join(''):'<p class="muted">기간 내 대화가 없습니다.</p>'}</div><div class="table-scroll"><table><thead><tr><th>날짜</th><th>대화</th><th>활동 계정</th><th>사용 하트</th></tr></thead><tbody>${d.daily.slice(-14).reverse().map(x=>`<tr><td>${esc(x.day)}</td><td>${fmt(x.chatTurns)}</td><td>${fmt(x.activeAccounts)}</td><td>${fmt(x.heartsUsed)}</td></tr>`).join('')}</tbody></table></div></section><section class="card"><h2>서비스 상태</h2><p><span class="pill">운영 중</span></p><p>대화 모델 <strong>${esc(d.runtime.model)}</strong></p><p>문자 인증 <strong>${d.runtime.smsConfigured?'연결됨':'설정 필요'}</strong></p><p>실결제 <strong>${d.runtime.paymentEnabled?'활성':'준비 중'}</strong></p><p>Google Analytics <strong>${d.analytics.measurementId?'연결 설정됨':'측정 ID 설정 필요'}</strong></p><hr class="divider"><h3>기간 내 인증·문의</h3>${d.events.length?d.events.map(x=>`<p class="muted">${esc({phone_verified:'첫 휴대폰 인증',phone_login:'휴대폰 로그인',support_created:'문의 접수'}[x.event]||x.event)} <strong>${fmt(x.count)}</strong></p>`).join(''):'<p class="muted">기능 적용 이후부터 집계됩니다.</p>'}<div class="notice">실제 사용 지표는 서버 데이터 기준입니다. 방문자·유입 경로는 방문 분석에서 확인할 수 있습니다.</div></section></div>`;
  $('content').insertAdjacentHTML('beforeend','<section class="card spaced" id="storageHealth" aria-live="polite"><h2>백업·대화 보관</h2><p class="muted">상태를 확인하고 있습니다.</p></section>');
  const panel=$('storageHealth');
  try{
   const health=await api('/storage-health');
   if(panel?.isConnected&&view==='overview'){
    const names={ok:'최근 실행 정상',stale:'최근 실행 오래됨',failed:'최근 실행 실패',running:'실행 중',timer_inactive:'예약 작업 비활성',unknown:'확인 불가'};
    const item=(label,s)=>`<p>${label} <strong>${esc(names[s?.state]||'확인 불가')}</strong><br><small>마지막 완료: ${esc(s?.lastCompletedAt?date(s.lastCompletedAt):'확인 불가')} · 마지막 결과: ${esc(s?.lastResult||'확인 불가')} · 예약: ${s?.timerActive===true?'활성':s?.timerActive===false?'비활성':'확인 불가'}</small></p>`;
    const disk=(label,d)=>{const names={ok:'여유 있음',warning:'용량 주의',critical:'용량 부족',unknown:'확인 불가'};return `<p>${label} <strong>${esc(names[d?.state]||'확인 불가')}</strong><br><small>${Number.isFinite(d?.availableBytes)&&Number.isFinite(d?.totalBytes)?`사용 가능 ${fmt(d.availableBytes/1073741824)} GiB / 전체 ${fmt(d.totalBytes/1073741824)} GiB · 사용률 ${fmt(d.usedPercent)}%`:'용량을 확인하지 못했습니다.'}</small></p>`;};
    const r=health.retention,retentionNames={ok:'검토 대상 없음',review:'검토 필요',stale:'확인 정보 오래됨',unknown:'확인 불가'},count=n=>Number.isSafeInteger(n)&&n>=0?fmt(n)+'건':'확인 불가';
    panel.innerHTML=`<h2>백업·대화 보관</h2>${item('데이터 백업',health.backup)}${item('대화 원문 보관',health.archive)}<p class="muted">서버 작업의 실행 상태입니다. 전체 복구 가능성이나 삭제 요청 재적용 완료를 뜻하지 않습니다.</p><p>백업 보관 검토 <strong>${esc(retentionNames[r?.state]||'확인 불가')}</strong><br><small>자동 정리 범위 밖 로컬 파일 ${count(r?.localFiles)} · 원격 객체 ${count(r?.remoteObjects)} · 확인: ${esc(r?.checkedAt?date(r.checkedAt):'확인 불가')}. 자동 삭제하지 않습니다.</small></p><h3>서버 디스크</h3>${disk('운영 데이터',health.disks?.database)}${disk('로컬 백업',health.disks?.backup)}<p class="muted">각 경로가 속한 서버 전체 저장공간입니다. 같은 디스크라면 수치가 중복되며, OCI 무료 한도나 요금을 뜻하지 않습니다.</p>`;
   }
  }catch{if(panel?.isConnected&&view==='overview')panel.innerHTML='<h2>백업·대화 보관</h2><p>상태를 확인하지 못했습니다. 서버 운영 상태를 확인해주세요.</p>';}
 }else if(view==='characters'){
  await window.AzitCharacterAdmin.render({api,esc,fmt,date});
 }else if(view==='conversations'){
  await renderConversations();
 }else if(view==='insights'){
  await renderInsights();
 }else if(view==='matching'){
  await renderMatchingInsights();
 }else if(view==='acquisitions'){
  await renderAcquisitions();
 }else if(view==='customers'||view==='guests'){
  const d=await api('/customers?q='+encodeURIComponent(query)+'&page='+page+'&kind='+(view==='guests'?'guests':'members')+'&engagement='+engagement);
  $('content').innerHTML=`<section class="card"><form id="searchForm" class="row"><input id="search" placeholder="휴대폰 번호 또는 고객 ID 검색" aria-label="고객 검색" value="${esc(query)}"><button class="primary">검색</button></form><p class="muted">${view==='guests'?'게스트는 브라우저별 세션이며 실제 사람 수가 아닙니다. 비공개 창·다른 브라우저·저장소 삭제 시 별도 세션이 생길 수 있습니다.':'휴대폰 인증 회원만 표시합니다. 게스트는 별도 메뉴에서 확인하세요.'}</p><select id="engagementFilter" aria-label="대화 활동"><option value="all">전체 활동</option><option value="active" ${engagement==='active'?'selected':''}>대화한 계정</option><option value="unused" ${engagement==='unused'?'selected':''}>사용자 메시지 없음</option></select><div class="table-scroll spaced"><table><thead><tr><th>고객</th><th>구분</th><th>유입 경로</th><th>잔액</th><th>사용자 메시지</th><th>가입일</th><th>최근 접속</th><th></th></tr></thead><tbody>${d.items.map(x=>`<tr><td>${phoneDisplay(x.phone,x.id)}</td><td>${x.phone?'인증 회원':'게스트'}${x.isAdult?' <span class="pill active" style="font-size:10px;padding:2px 5px;">19+</span>':''}</td><td><span class="pill" style="font-size:11px;padding:2px 6px;">${esc(x.utmSource||'direct')}</span>${x.utmCampaign?'<br><small class="muted">'+esc(x.utmCampaign)+'</small>':''}</td><td>${fmt(x.hearts)} 하트</td><td>${fmt(x.userTurns)}</td><td>${date(x.createdAt)}</td><td>${date(x.lastSeenAt)}</td><td><button data-customer="${esc(x.id)}">관리</button></td></tr>`).join('')}</tbody></table></div>${pager(d.total,30)}</section>`;
  $('engagementFilter').onchange=()=>{engagement=$('engagementFilter').value;page=0;load();};$('searchForm').onsubmit=e=>{e.preventDefault();query=$('search').value.trim();page=0;load();};document.querySelectorAll('[data-customer]').forEach(b=>b.onclick=()=>openCustomer(b.dataset.customer));bindPager();
 }else if(view==='tickets'){
  const d=await api('/tickets?status='+status+'&page='+page+'&category='+ticketCategory+'&review='+(ticketRetentionReview?'1':'0')+'&privacyAged='+(ticketPrivacyAged?'1':'0'));
  $('content').innerHTML=`<section class="card"><div class="row"><h2>문의함</h2><select id="ticketCategoryFilter" aria-label="문의 종류"><option value="all">전체 문의</option><option value="privacy" ${ticketCategory==='privacy'?'selected':''}>개인정보 권리 요청</option></select><select id="statusFilter" aria-label="문의 상태"><option value="all">전체 상태</option>${['open','in_progress','answered','closed'].map(x=>`<option value="${x}" ${x===status?'selected':''}>${labels[x]}</option>`).join('')}</select></div>${d.items.length?d.items.map(x=>`<button class="ticket" data-ticket="${esc(x.id)}"><span class="pill ${x.status}">${labels[x.status]}</span> <small>${labels[x.category]} · ${date(x.updated_at)}</small><strong>${esc(x.subject)}</strong><small>문의 번호 ${esc(x.id.slice(0,8))}</small></button>`).join(''):'<div class="empty">접수된 문의가 없습니다.</div>'}${pager(d.total,30)}</section>`;
  const notice=document.createElement('p');notice.className='notice';notice.textContent=d.retentionReview?'마지막 변경 후 3년이 지난 문의 '+fmt(d.retentionReview.total)+'건 (종료 '+fmt(d.retentionReview.closed)+'건). 보존 의무·진행 중 분쟁·권리 요청·백업을 확인한 뒤 처리하세요. 자동 삭제되지는 않습니다.':'오래된 문의 현황을 확인할 수 없습니다.';const toggle=document.createElement('button');toggle.type='button';toggle.textContent=ticketRetentionReview?'전체 문의 보기':'오래된 문의 검토';toggle.disabled=!d.retentionReview;toggle.onclick=()=>{ticketRetentionReview=!ticketRetentionReview;ticketPrivacyAged=false;page=0;status='all';ticketCategory='all';load();};notice.append(' ',toggle);$('content').querySelector('section').prepend(notice);
  const privacy=document.createElement('p');privacy.className='notice';privacy.textContent=d.privacyAttention?'접수 후 7일 이상 종료되지 않은 개인정보 요청 '+fmt(d.privacyAttention.total)+'건. 접수 시점 기준 내부 점검 알림이며 법정 기한 위반 판정은 아닙니다. 이메일·전화 접수는 별도 확인하세요.':'개인정보 요청 경과 현황을 확인할 수 없습니다.';const privacyToggle=document.createElement('button');privacyToggle.type='button';privacyToggle.textContent=ticketPrivacyAged?'전체 문의 보기':'오래된 개인정보 요청 보기';privacyToggle.disabled=!d.privacyAttention;privacyToggle.onclick=()=>{ticketPrivacyAged=!ticketPrivacyAged;ticketRetentionReview=false;page=0;status='all';ticketCategory='all';load();};privacy.append(' ',privacyToggle);$('content').querySelector('section').prepend(privacy);
  $('ticketCategoryFilter').onchange=()=>{ticketCategory=$('ticketCategoryFilter').value;page=0;load();};$('statusFilter').onchange=()=>{status=$('statusFilter').value;page=0;load();};document.querySelectorAll('[data-ticket]').forEach(b=>b.onclick=()=>openTicket(b.dataset.ticket));bindPager();
 }else if(view==='funnel'){
  await window.AzitFunnelAdmin.render({api,esc,fmt,date,days:$('days').value});
 }else if(view==='security'){
  await window.AzitAdminSecurity.render({host:$('content'),api,esc});
 }else if(view==='analytics'){
  const d=await api('/overview?days=30'),a=d.analytics;
  $('content').innerHTML=`<div class="split"><section class="card"><h2>Google Analytics 4</h2><p class="muted">방문자, 유입 경로, 기기, 재방문을 Google Analytics 보고서에서 확인하세요.</p><a class="pill" href="https://analytics.google.com/analytics/web/${/^\d+$/.test(a.propertyId)?'#/p'+a.propertyId+'/reports/intelligenthome':''}" target="_blank" rel="noopener">Analytics 보고서 열기 ↗</a><hr class="divider"><form id="analyticsForm"><label for="measurementId">측정 ID</label><input id="measurementId" value="${esc(a.measurementId)}" placeholder="G-XXXXXXXXXX"><label for="propertyId">속성 ID</label><input id="propertyId" value="${esc(a.propertyId)}" inputmode="numeric" placeholder="숫자 속성 ID"><button class="primary spaced">설정 저장</button><p id="settingsResult" class="muted" role="status"></p></form></section><section class="card"><h2>수집하는 이벤트</h2><p class="muted">페이지 방문 · 대화 전송 성공 · 상대 매칭 · 번호 인증 완료 · 고객 문의 접수 · 충전 화면 열기</p><div class="notice">전화번호, 고객 ID, 대화 내용, 문의 내용, 관리자 화면은 Analytics로 보내지 않습니다. 고객이 분석 수집에 동의한 경우에만 태그를 불러옵니다.</div><p class="muted">실제 결제가 연결되기 전에는 구매·매출 이벤트를 보내지 않습니다. 광고 개인 최적화와 Google Signals는 비활성화되어 있습니다.</p></section></div>`;
  $('analyticsForm').onsubmit=async e=>{e.preventDefault();try{await api('/analytics','PUT',{measurementId:$('measurementId').value,propertyId:$('propertyId').value});$('settingsResult').textContent='저장했습니다. 다음 서비스 방문부터 적용됩니다.';}catch(e){$('error').textContent=e.message;}};
 }else{
  const d=await api('/audit?page='+page);
  $('content').innerHTML=`<section class="card"><h2>관리자 처리 기록</h2><p class="muted">공용 비밀번호를 사용하는 관리자 작업은 operator로 기록됩니다.</p><div class="table-scroll"><table><thead><tr><th>일시</th><th>작업</th><th>대상</th><th>상세</th></tr></thead><tbody>${d.items.map(x=>`<tr><td>${date(x.created_at)}</td><td>${esc(x.action)}</td><td>${esc(x.target)}</td><td>${esc(JSON.stringify(x.details))}</td></tr>`).join('')}</tbody></table></div>${pager(page*50+d.items.length+(d.items.length===50?1:0),50)}</section>`;bindPager();
 }
}
async function openCustomer(id){const detailRequest=++detailSequence;try{const {customer:c}=await api('/customers/'+encodeURIComponent(id));if(detailRequest!==detailSequence)return;const chats=await api('/conversations?userId='+encodeURIComponent(id));if(detailRequest!==detailSequence)return;$('detailTitle').textContent='고객 관리';$('detailError').textContent='';
const acqInfo=c.acquisition?`<hr class="divider"><h3>유입 정보 (UTM)</h3><p><strong>소스 / 매체:</strong> <span class="pill" style="font-size:11px;">${esc(c.acquisition.utm_source||c.acquisition.source||'direct')}</span> / <code>${esc(c.acquisition.utm_medium||c.acquisition.medium||'none')}</code></p>${(c.acquisition.utm_campaign||c.acquisition.campaign)?`<p><strong>캠페인:</strong> <code>${esc(c.acquisition.utm_campaign||c.acquisition.campaign)}</code></p>`:''}${(c.acquisition.utm_content||c.acquisition.content)?`<p><strong>광고 소재:</strong> <code>${esc(c.acquisition.utm_content||c.acquisition.content)}</code></p>`:''}${(c.acquisition.utm_term||c.acquisition.term)?`<p><strong>키워드:</strong> <code>${esc(c.acquisition.utm_term||c.acquisition.term)}</code></p>`:''}${(c.acquisition.referrer||c.acquisition.ref)?`<p class="muted"><strong>리퍼러:</strong> <small style="word-break:break-all;">${esc(c.acquisition.referrer||c.acquisition.ref)}</small></p>`:''}${(c.acquisition.landing_path||c.acquisition.landingPath)?`<p class="muted"><strong>랜딩 경로:</strong> <small style="word-break:break-all;">${esc(c.acquisition.landing_path||c.acquisition.landingPath)}</small></p>`:''}`:'' ;
$('detailContent').innerHTML=`<p class="spaced"><strong>${phoneDisplay(c.phone,c.id)}</strong></p><p>보유 ${fmt(c.hearts)} 하트 · 대화방 ${fmt(c.roomCount)}개 · 메시지 ${fmt(c.messageCount)}개</p><small>가입 ${date(c.createdAt)} · 마지막 저장 ${date(c.updatedAt)}</small>${acqInfo}<hr class="divider"><h3>성인 인증 관리</h3><div class="row" style="align-items:center;justify-content:space-between;gap:12px;"><div><span class="pill ${c.isAdult?'active':'guest'}">${c.testAdultAccess?'임시 성인 기능 테스트 · 기관 인증 아님':c.isAdult?'성인 인증 완료 (19+)':'성인 미인증'}</span> <small class="muted">${c.testAdultAccess?('테스트 만료: '+date(c.testAdultAccess.expiresAt)):c.verification?.verifiedAt?('인증일: '+date(c.verification.verifiedAt)+(c.verification.method==='admin_manual'?' (관리자 수동)':' (본인인증)')):'인증 기록 없음'}</small></div><button id="toggleAdultBtn" ${c.isAdult?'':'disabled'} class="${c.isAdult?'':'primary'}">${c.testAdultAccess?'테스트 권한 해제':c.isAdult?'성인 인증 해제':'본인확인 기관 인증 필요'}</button></div><hr class="divider"><h3>대화 내역 (${fmt(chats.total)}개 방)</h3>${conversationTable(chats.items)}${chats.total>30?'<button id="allCustomerChats">이 고객의 모든 대화방 보기</button>':''}<hr class="divider"><h3>하트 보정</h3><p class="muted">새로 지급하는 하트는 지급 시점부터 1년간 유효합니다. 차감 시 먼저 받은 지급분부터 사용합니다.</p><form id="adjustForm"><div class="row"><input id="delta" type="number" step="0.1" min="-10000" max="10000" placeholder="지급 +10 / 차감 -10" aria-label="보정 하트" required><input id="reason" placeholder="처리 사유 (필수)" aria-label="처리 사유" minlength="3" maxlength="500" required></div><button class="primary spaced">보정 내용 확인</button></form><hr class="divider"><h3>내부 메모</h3><form id="noteForm"><textarea id="note" aria-label="고객 내부 메모" placeholder="고객에게 보이지 않는 운영 메모" maxlength="3000" required></textarea><button class="spaced">메모 저장</button></form>${c.notes.map(n=>`<div class="message internal">${esc(n.details.body)}<br><small>${date(n.created_at)}</small></div>`).join('')}<hr class="divider"><h3>하트 획득·만료 내역</h3><p class="muted">각 획득일로부터 1년 유효 · 먼저 받은 하트부터 사용됩니다. 최근 100개 지급분입니다.</p><div class="table-scroll"><table><thead><tr><th>획득</th><th>획득 하트</th><th>잔여</th><th>만료일</th><th>소멸</th></tr></thead><tbody>${(c.heartGrants||[]).map(g=>`<tr><td>${date(g.acquiredAt)}</td><td>${fmt(g.grantedHearts)}</td><td>${fmt(g.remainingHearts)}</td><td>${date(g.expiresAt)}</td><td>${fmt(g.expiredHearts)}</td></tr>`).join('')}</tbody></table></div><hr class="divider"><h3>최근 하트 내역</h3><div class="table-scroll"><table><thead><tr><th>시간</th><th>유형</th><th>변동</th></tr></thead><tbody>${c.ledger.map(x=>`<tr><td>${date(x.created_at)}</td><td>${esc(x.reason)}</td><td>${x.delta>0?'+':''}${fmt(x.delta)}</td></tr>`).join('')}</tbody></table></div>`;if(!$('detail').open)$('detail').showModal();
 bindPhones();bindConversations();if($('allCustomerChats'))$('allCustomerChats').onclick=()=>{query=id;chatKind='all';view='conversations';page=0;$('detail').close();$('pageTitle').textContent='전체 채팅';load();};
 $('toggleAdultBtn').onclick=async()=>{const nextState=!c.isAdult;if(!window.confirm(nextState?'이 고객에게 성인 인증(19+)을 부여할까요?\n모든 수위의 대화 제약이 해제됩니다.':'이 고객의 성인 인증을 해제할까요?'))return;try{await api('/customers/'+encodeURIComponent(id)+'/adult-verification','POST',{isAdult:nextState,reason:'관리자 화면에서 설정'});if(detailRequest===detailSequence){await openCustomer(id);load();}}catch(e){if(detailRequest===detailSequence)$('detailError').textContent=e.message;}};
 let adjustment=null;
 $('adjustForm').onsubmit=async e=>{e.preventDefault();const delta=Number($('delta').value),reason=$('reason').value.trim();if(!window.confirm(`${delta>0?'+':''}${delta} 하트를 보정합니다.\n사유: ${reason}\n계속할까요?`))return;const key=JSON.stringify({delta,reason});if(!adjustment||adjustment.key!==key)adjustment={key,requestId:crypto.randomUUID()};const button=e.submitter;button.disabled=true;try{await api('/customers/'+encodeURIComponent(id)+'/hearts','POST',{delta,reason,requestId:adjustment.requestId});if(detailRequest===detailSequence){await openCustomer(id);load();}}catch(e){if(detailRequest===detailSequence)$('detailError').textContent=e.message;}finally{button.disabled=false;}};
 $('noteForm').onsubmit=async e=>{e.preventDefault();try{await api('/customers/'+encodeURIComponent(id)+'/notes','POST',{body:$('note').value});if(detailRequest===detailSequence)openCustomer(id);}catch(e){if(detailRequest===detailSequence)$('detailError').textContent=e.message;}};
 }catch(e){if(detailRequest===detailSequence)$('error').textContent=e.message;}}
async function openTicket(id){const detailRequest=++detailSequence;try{const {ticket:t}=await api('/tickets/'+encodeURIComponent(id));if(detailRequest!==detailSequence)return;$('detailTitle').textContent=t.subject;$('detailError').textContent='';$('detailContent').innerHTML=`<div class="row spaced"><select id="ticketStatus" aria-label="처리 상태">${['open','in_progress','answered','closed'].map(x=>`<option value="${x}" ${t.status===x?'selected':''}>${labels[x]}</option>`).join('')}</select><button id="saveStatus">상태 변경</button><button id="ticketCustomer">고객 관리</button></div><small>${labels[t.category]} · ${date(t.created_at)} · ${esc(t.user_id)}</small>${t.category.startsWith('privacy_')?'<p class="notice">개인정보 권리 요청입니다. 계정 소유와 요청 범위를 확인하고 법정 보관 대상 및 보관소 내역을 구분해 검토하세요. 문의 답변·종료 버튼은 데이터 삭제를 실행하지 않습니다. 종료하려면 최근 고객 요청 이후의 고객 답변과 확인한 범위·처리 결과 또는 보류 사유에 대한 내부 메모가 필요합니다. 진행 중인 요청은 처리 중으로 두세요.</p>':''}${t.messages.map(m=>`<div class="message ${m.internal?'internal':m.author==='admin'?'admin':''}"><small>${m.internal?'내부 메모':m.author==='admin'?'운영자 답변':'고객'} · ${date(m.created_at)}</small><br>${esc(m.body)}</div>`).join('')}<form id="replyForm"><label for="reply">문의 답변</label><textarea id="reply" maxlength="5000" required></textarea><label class="row"><input type="checkbox" id="internal" style="width:auto">내부 메모로 남기기 (고객에게 비공개)</label><button class="primary">답변 등록</button></form><p class="muted">고객은 사이트 고객센터에서 답변을 확인합니다. 문자는 자동 발송하지 않습니다.</p>`;if(!$('detail').open)$('detail').showModal();$('ticketCustomer').onclick=()=>openCustomer(t.user_id);if(t.category.startsWith('privacy_')){const section=document.createElement('section'),button=document.createElement('button'),result=document.createElement('p');button.type='button';button.textContent='서버 보관 범위 확인';result.setAttribute('role','status');section.append(button,result);$('replyForm').before(section);button.onclick=async()=>{button.disabled=true;result.textContent='확인 중입니다…';try{const {inventory:i}=await api('/tickets/'+encodeURIComponent(id)+'/privacy-inventory');if(detailRequest!==detailSequence)return;const c=i.counts,n=v=>v===null||v===undefined?'확인 불가':fmt(v)+'건';result.textContent='계정 '+n(c.accountRows)+' · 대화 메시지 '+n(c.conversation_messages)+' · 보관 참조 '+n(c.archive_message_refs)+' · 문의 '+n(c.support_tickets)+' · 신고 '+n(c.ai_content_reports)+' · 대화 요청 '+n(c.chat_requests)+'. 서버 DB 기준 조사이며 원격 객체·백업·외부 업체는 확인하지 않았고 삭제가 아닙니다. 미분류 항목 '+(Array.isArray(i.unclassifiedUserIdTables)&&Array.isArray(i.unclassifiedIdentityFields)?fmt(i.unclassifiedUserIdTables.length+i.unclassifiedIdentityFields.length)+'건':'확인 불가')+'은 별도 확인하세요.';}catch(e){if(detailRequest===detailSequence)result.textContent=e.message;}finally{button.disabled=false;}};}$('saveStatus').onclick=async()=>{try{await api('/tickets/'+id,'PATCH',{status:$('ticketStatus').value});load();if(detailRequest===detailSequence)openTicket(id);}catch(e){if(detailRequest===detailSequence)$('detailError').textContent=e.message;}};$('replyForm').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{await api('/tickets/'+id+'/replies','POST',{body:$('reply').value,internal:$('internal').checked});load();if(detailRequest===detailSequence)openTicket(id);}catch(e){if(detailRequest===detailSequence)$('detailError').textContent=e.message;}finally{b.disabled=false;}};}catch(e){if(detailRequest===detailSequence)$('error').textContent=e.message;}}
function kindSelect(){return `<select id="chatKind" aria-label="계정 구분"><option value="all" ${chatKind==='all'?'selected':''}>인증 회원 + 게스트</option><option value="members" ${chatKind==='members'?'selected':''}>인증 회원만</option><option value="guests" ${chatKind==='guests'?'selected':''}>게스트만</option></select>`;}
function conversationTable(items){return `<div class="table-scroll"><table><thead><tr><th>고객</th><th>캐릭터</th><th>사용자 메시지</th><th>최근 대화</th><th></th></tr></thead><tbody>${items.map(x=>`<tr><td>${phoneDisplay(x.phone,x.user_id)}<br><small>${x.phone?'인증 회원':'게스트'}</small></td><td>${esc(x.characterName)}<br><small>${esc(x.scenario)}</small></td><td>${fmt(x.userTurns)}</td><td>${date(x.lastAt)}<div class="chat-preview">${esc(x.preview)}</div></td><td><button data-chat-user="${esc(x.user_id)}" data-chat-character="${esc(x.character_id)}">채팅 보기</button></td></tr>`).join('')}</tbody></table></div>`;}
function bindConversations(){document.querySelectorAll('[data-chat-user]').forEach(b=>b.onclick=()=>openConversation(b.dataset.chatUser,b.dataset.chatCharacter));}
async function renderConversations(){
 const d=await api('/conversations?kind='+chatKind+'&q='+encodeURIComponent(query)+'&page='+page+'&characterId='+encodeURIComponent(chatCharacter));
 $('content').innerHTML=`<section class="card"><h2>전체 대화 기록</h2><p class="muted">인증 회원과 게스트의 서버 보관 대화를 조회합니다. 사용자가 대화한 방을 최근 메시지 순으로 표시하고, 첫 인사만 있는 방은 뒤에 표시합니다. 사용자 화면에서 나간 방도 보관 기록이 있으면 표시됩니다. 조회 작업은 관리자 처리 기록에 남습니다.</p><form id="conversationSearch" class="row"><input id="chatSearch" aria-label="대화 검색" value="${esc(query)}" placeholder="고객 ID · 번호 · 캐릭터 · 대화 내용 검색">${kindSelect()}<button class="primary">검색</button></form>${chatCharacter?'<p class="notice">선택한 캐릭터의 대화만 표시합니다. <button id="clearCharacter">캐릭터 조건 해제</button></p>':''}${d.items.length?conversationTable(d.items):'<p class="empty">조건에 맞는 대화가 없습니다.</p>'}${pager(d.total,30)}</section>`;
 $('conversationSearch').onsubmit=e=>{e.preventDefault();query=$('chatSearch').value.trim();chatKind=$('chatKind').value;page=0;load();};$('chatKind').onchange=()=>{chatKind=$('chatKind').value;page=0;load();};if($('clearCharacter'))$('clearCharacter').onclick=()=>{chatCharacter='';page=0;load();};bindPager();bindConversations();
}
async function openConversation(userId,characterId,messagePage=null){const detailRequest=++detailSequence;try{
 const {conversation:c}=await api('/conversations/'+encodeURIComponent(userId)+'/'+encodeURIComponent(characterId)+(messagePage===null?'?latest=1':'?page='+messagePage));
 if(detailRequest!==detailSequence)return;
 messagePage=c.page;
 $('detailTitle').textContent=c.characterName+' 대화';$('detailError').textContent='';
 $('detailContent').innerHTML=`<p><strong>${phoneDisplay(c.phone,c.userId)}</strong><br><small>${esc(c.scenario)} · 총 ${fmt(c.total)}개 메시지</small></p><button id="conversationCustomer">고객 관리로</button><div class="transcript">${c.messages.map(m=>`<div class="message ${m.sender==='system'?'system':m.sender==='ai'?'admin':'customer'}"><small>${m.sender==='system'?'시스템 안내':m.sender==='ai'?esc(c.characterName)+' · AI':'사용자'} · ${date(m.createdAt)}</small><br>${esc(m.text||'')}${m.mediaType?'<br><small>첨부: '+esc(m.mediaType)+' · '+esc(m.photoTitle||m.giftName||m.voiceText||'')+'</small>':''}</div>`).join('')}</div><div class="pager"><button id="olderMessages" ${messagePage===0?'disabled':''}>이전 메시지</button><span>${messagePage+1} / ${Math.max(1,Math.ceil(c.total/100))}</span><button id="newerMessages" ${(messagePage+1)*100>=c.total?'disabled':''}>다음 메시지</button></div>`;
 $('conversationCustomer').onclick=()=>openCustomer(userId);$('olderMessages').onclick=()=>openConversation(userId,characterId,messagePage-1);$('newerMessages').onclick=()=>openConversation(userId,characterId,messagePage+1);if(!$('detail').open)$('detail').showModal();bindPhones();$('detailContent').scrollTop=$('detailContent').scrollHeight;
 }catch(e){if(detailRequest===detailSequence)$('error').textContent=e.message;}}
async function renderInsights(){
 const d=await api('/conversation-insights?kind='+chatKind+'&days='+$('days').value);
 const ranking=(title,rows,character=false)=>`<section class="card spaced"><h2>${title}</h2><div class="table-scroll"><table><thead><tr><th>순위 · 이름</th><th>사용자</th><th>대화방</th><th>메시지</th><th>방당 메시지</th><th>다른 날 재방문 방</th>${character?'<th></th>':''}</tr></thead><tbody>${rows.map((x,i)=>`<tr><td>${i+1}. ${esc(x.label)}${character?'<br><small>'+esc(x.gender==='male'?'남성':'여성')+' · '+esc(x.scenario)+'</small>':''}</td><td>${fmt(x.users)}</td><td>${fmt(x.rooms)}</td><td>${fmt(x.turns)}</td><td>${fmt(x.averageTurns)}</td><td>${fmt(x.returnRooms)}</td>${character?'<td><button data-insight-character="'+esc(x.key)+'">대화 보기</button></td>':''}</tr>`).join('')}</tbody></table></div>${rows.length?'':'<p class="empty">기간 내 사용자 메시지가 없습니다.</p>'}</section>`;
 $('content').innerHTML=`<section class="card"><div class="row"><h2>대화 선호·이용 분석</h2>${kindSelect()}</div><p class="muted">${esc(d.method)}</p><p>사용자 메시지 <strong>${fmt(d.totalTurns)}</strong>개 · 활동 계정 <strong>${fmt(d.activeUsers)}</strong>개 · 대화방 <strong>${fmt(d.activeRooms)}</strong>개</p>${d.truncated?'<div class="notice">최근 50,000개 사용자 메시지를 분석했습니다. 전체 기간 메시지는 '+fmt(d.totalTurns)+'개이며 아래 순위는 표본 기준입니다.</div>':''}<p class="muted">미사용 게스트와 AI의 첫 인사는 인기 집계에서 제외합니다. 게스트 수는 실제 사람 수를 뜻하지 않습니다.</p></section>${ranking('캐릭터 인기 · 사용자 메시지 순',d.characters,true)}${ranking('이용한 캐릭터 시나리오',d.scenarios)}${ranking('실제 대화 주제 · 사용자 발화 키워드',d.topics)}${ranking('대화 주제 전환 흐름 · 키워드 추정',d.flows||[])}<p class="muted">주제 전환 표의 메시지 수는 전환 발생 횟수입니다. 사용자 발화의 대표 주제가 바뀐 순서를 집계하며, 줄거리나 감정을 확정한 분석은 아닙니다.</p>`;
 $('chatKind').onchange=()=>{chatKind=$('chatKind').value;load();};document.querySelectorAll('[data-insight-character]').forEach(b=>b.onclick=()=>{chatCharacter=b.dataset.insightCharacter;query='';page=0;view='conversations';$('pageTitle').textContent='전체 채팅';load();});
}
async function renderMatchingInsights(){
 const d=await api('/matching-insights?days='+$('days').value);
 const b=d.bandit||{total:0,popular:0,cold:0,popularRatio:70,coldRatio:30};
 const t=d.traitsAnalysis||{traits:[],ageDecades:[]};
 const candidateTable=(candidates,typeNote)=>`
  <div class="table-scroll">
   <table>
    <thead>
     <tr>
      <th>캐릭터명</th>
      <th>나이 · 성별</th>
      <th>특징 / 태그</th>
      <th>대화 턴(사용자)</th>
      <th>대화자</th>
      <th>대화방</th>
      <th></th>
     </tr>
    </thead>
    <tbody>
     ${candidates.map(c=>`
      <tr>
       <td><strong>${esc(c.name)}</strong><br><small>${esc(c.role||c.id)}</small></td>
       <td>${c.age?c.age+'세':'미상'} · ${c.gender==='male'?'남성':'여성'}</td>
       <td><small>${esc((c.tags||[]).slice(0,4).join(', ') || '-')}</small></td>
       <td>${fmt(c.userTurns||0)}회</td>
       <td>${fmt(c.users||0)}명</td>
       <td>${fmt(c.rooms||0)}개</td>
       <td><button data-insight-character="${esc(c.id)}">대화 보기</button></td>
      </tr>
     `).join('')}
    </tbody>
   </table>
  </div>
  ${candidates.length?'':`<p class="empty">${typeNote}</p>`}
 `;

 $('content').innerHTML=`
  <div class="split">
   <section class="card">
    <h2>랜덤 매칭 현황</h2>
    <p class="muted">선택한 조건에 맞고 기존 대화방의 사진과 겹치지 않는 새 상대를 균등하게 추첨합니다. 이전 인기·탐색 매칭 기록은 과거 집계로 유지합니다.</p>
    <p>기간 내 랜덤 매칭 <strong>${fmt(b.random||0)}</strong>회 · 과거 인기 중심 ${fmt(b.popular||0)}회 · 과거 탐색 중심 ${fmt(b.cold||0)}회</p>
    <div class="grid" style="grid-template-columns:repeat(3,1fr);gap:8px;">
     <div class="card" style="padding:12px;"><div class="card-title">총 매칭 추천</div><div class="stat" style="font-size:20px;">${fmt(b.total||0)}</div><small>기간 내 추천 수</small></div>
     <div class="card" style="padding:12px;"><div class="card-title">대화가 있었던 캐릭터</div><div class="stat" style="font-size:20px;color:#ff6b8b;">${fmt(d.popularTotal||0)}</div><small>사용자 메시지 3턴 이상</small></div>
     <div class="card" style="padding:12px;"><div class="card-title">대화 정보가 적은 캐릭터</div><div class="stat" style="font-size:20px;color:#4dabf7;">${fmt(d.coldTotal||0)}</div><small>사용자 메시지 3턴 미만</small></div>
    </div>
   </section>

   <section class="card">
    <h2>인기 캐릭터 특성 군집</h2>
    <p class="muted">대화가 많이 발생하는 상위 캐릭터들의 선호 태그 및 연령대 분포입니다.</p>
    <div style="margin-bottom:12px;">
     <div class="card-title" style="margin-bottom:6px;">선호 태그 / 키워드</div>
     <div style="display:flex;flex-wrap:wrap;gap:6px;">
      ${(t.traits||[]).slice(0,10).map(x=>`<span class="pill active" style="font-size:12px;padding:3px 8px;">#${esc(x.key)} <strong>${fmt(x.count)}</strong></span>`).join('') || '<span class="muted">데이터 부족</span>'}
     </div>
    </div>
    <div>
     <div class="card-title" style="margin-bottom:6px;">선호 연령대</div>
     <div style="display:flex;flex-wrap:wrap;gap:6px;">
      ${(t.ageDecades||[]).map(x=>`<span class="pill" style="font-size:12px;padding:3px 8px;">${esc(x.key)}대 <strong>${fmt(x.count)}명</strong></span>`).join('') || '<span class="muted">데이터 부족</span>'}
     </div>
    </div>
   </section>
  </div>

  <section class="card spaced">
   <h2>🔥 인기 검증 캐릭터 풀 (Exploitation 70% 대상군)</h2>
   <p class="muted">대화 수 3턴 이상 발생하여 고객 몰입도가 입증된 캐릭터들입니다. 매칭 시 70% 가중 분배됩니다.</p>
   ${candidateTable(d.popularCandidates||[],'인기 검증 캐릭터 풀이 아직 없습니다.')}
  </section>

  <section class="card spaced">
   <h2>🧪 신규 및 정보 부족 캐릭터 풀 (Exploration 30% 대상군)</h2>
   <p class="muted">아직 고객 반응 데이터가 부족한 캐릭터들입니다. 인기 캐릭터 편중을 방지하고 새로운 반응을 수집하기 위해 30% 비율로 노출됩니다.</p>
   ${candidateTable(d.coldCandidates||[],'정보 부족 캐릭터가 없습니다. 모든 캐릭터가 검증되었습니다.')}
  </section>
 `;

 document.querySelectorAll('[data-insight-character]').forEach(b=>b.onclick=()=>{
  chatCharacter=b.dataset.insightCharacter;
  query='';
  page=0;
  view='conversations';
  $('pageTitle').textContent='전체 채팅';
  load();
 });
}
async function renderAcquisitions(){
  const days=$('days').value;
  const d=await api('/acquisitions?days='+days);
  const s=d.summary||{totalVisits:0,utmVisits:0,directVisits:0,bounceCount:0,bounceRate:0,chatStartedCount:0,chatStartRate:0,engagedCount:0,engagementRate:0,memberCount:0,conversionRate:0};
  const totalVisits=s.totalVisits||s.total||0;
  const kpis=[
    ['전체 유입 (총 방문)',totalVisits,'즉시 이탈자 포함 전체 인입 세션'],
    ['즉시 이탈 (Bounce)',`${fmt(s.bounceCount||0)} (${s.bounceRate||0}%)`,'대화 시작 없이 나간 방문자'],
    ['대화방 입장 (세션)',`${fmt(s.chatStartedCount||s.total||0)} (${s.chatStartRate||s.engagementRate||0}%)`,'게스트 세션 생성 및 대화 시작'],
    ['1회 이상 발화 (참여)',`${fmt(s.engagedCount||0)} (${s.engagementRate||0}%)`,'실제 사용자 메시지 전송 계정'],
    ['회원 인증 (전환)',`${fmt(s.memberCount||0)} (${s.conversionRate||0}%)`,'휴대폰 인증 완료 정회원']
  ];
  const maxDaily=Math.max(1,...(d.daily||[]).map(x=>x.total_visits||x.total||0));
  $('content').innerHTML=`
    <div class="grid">${kpis.map(([t,val,sub])=>`<div class="card"><div class="card-title">${t}</div><div class="stat">${typeof val==='number'?fmt(val):esc(val)}</div><small>${sub}</small></div>`).join('')}</div>
    <div class="split">
      <section class="card">
        <h2>📌 유입 소스·매체별 성과 (Source / Medium)</h2>
        <p class="muted">유입 채널별 방문 수, 이탈률, 대화 시작율, 실제 발화율, 회원 전환율입니다.</p>
        <div class="table-scroll">
          <table>
            <thead>
              <tr><th>소스 / 매체</th><th>총 유입</th><th>이탈 (이탈률)</th><th>대화 시작</th><th>1회 이상 발화</th><th>회원 전환</th></tr>
            </thead>
            <tbody>
              ${(d.sources||[]).map(x=>`<tr><td><strong>${esc(x.source)}</strong><br><small class="muted">${esc(x.medium)}</small></td><td>${fmt(x.visits||x.total)}</td><td>${fmt(x.bounces||0)} <small class="muted">(${x.bounceRate||0}%)</small></td><td>${fmt(x.chatStarted||x.engaged)} <small class="muted">(${x.chatStartRate||x.engagementRate}%)</small></td><td>${fmt(x.engaged)} <small class="muted">(${x.engagementRate}%)</small></td><td>${fmt(x.converted)} <small class="muted">(${x.conversionRate}%)</small></td></tr>`).join('')}
            </tbody>
          </table>
        </div>
        ${(d.sources||[]).length?'':'<p class="empty">해당 기간 유입 기록이 없습니다.</p>'}
      </section>
      <section class="card">
        <h2>🎯 캠페인별 성과 (UTM Campaign)</h2>
        <p class="muted">광고 집행 캠페인별 유입 볼륨과 단계별 퍼널 전환 성과입니다.</p>
        <div class="table-scroll">
          <table>
            <thead>
              <tr><th>캠페인명</th><th>주요 소스</th><th>총 유입</th><th>이탈 (이탈률)</th><th>대화 시작</th><th>회원 전환</th></tr>
            </thead>
            <tbody>
              ${(d.campaigns||[]).map(x=>`<tr><td><strong>${esc(x.campaign)}</strong></td><td><span class="pill" style="font-size:11px;">${esc(x.source)}</span></td><td>${fmt(x.visits||x.total)}</td><td>${fmt(x.bounces||0)} <small class="muted">(${x.bounceRate||0}%)</small></td><td>${fmt(x.chatStarted||x.engaged)} <small class="muted">(${x.chatStartRate||x.engagementRate}%)</small></td><td>${fmt(x.converted)} <small class="muted">(${x.conversionRate}%)</small></td></tr>`).join('')}
            </tbody>
          </table>
        </div>
        ${(d.campaigns||[]).length?'':'<p class="empty">설정된 캠페인 유입이 없습니다.</p>'}
      </section>
    </div>
    <div class="split">
      <section class="card">
        <h2>🖼 광고 소재별 성과 (UTM Content)</h2>
        <p class="muted">어떤 크리에이티브(이미지/소재)에서 유입 및 대화 전환이 일어났는지 분석합니다.</p>
        <div class="table-scroll">
          <table>
            <thead>
              <tr><th>소재명 (Content)</th><th>캠페인 / 소스</th><th>총 유입</th><th>이탈</th><th>대화 시작</th><th>회원 전환</th></tr>
            </thead>
            <tbody>
              ${(d.contents||[]).map(x=>`<tr><td><code>${esc(x.content)}</code></td><td>${esc(x.campaign||'-')}<br><small class="muted">${esc(x.source)}</small></td><td>${fmt(x.visits||x.total)}</td><td>${fmt(x.bounces||0)}</td><td>${fmt(x.chatStarted||x.engaged)} <small class="muted">(${x.chatStartRate||x.engagementRate}%)</small></td><td>${fmt(x.converted)} <small class="muted">(${x.conversionRate}%)</small></td></tr>`).join('')}
            </tbody>
          </table>
        </div>
        ${(d.contents||[]).length?'':'<p class="empty">기록된 광고 소재가 없습니다.</p>'}
      </section>
      <section class="card">
        <h2>🔍 검색 키워드별 성과 (UTM Term)</h2>
        <p class="muted">검색 광고 및 타겟 키워드 유입과 전환 분석입니다.</p>
        <div class="table-scroll">
          <table>
            <thead>
              <tr><th>키워드 (Term)</th><th>소스</th><th>총 유입</th><th>이탈</th><th>대화 시작</th><th>회원 전환</th></tr>
            </thead>
            <tbody>
              ${(d.terms||[]).map(x=>`<tr><td><strong>${esc(x.term)}</strong></td><td><span class="pill" style="font-size:11px;">${esc(x.source)}</span></td><td>${fmt(x.visits||x.total)}</td><td>${fmt(x.bounces||0)}</td><td>${fmt(x.chatStarted||x.engaged)} <small class="muted">(${x.chatStartRate||x.engagementRate}%)</small></td><td>${fmt(x.converted)} <small class="muted">(${x.conversionRate}%)</small></td></tr>`).join('')}
            </tbody>
          </table>
        </div>
        ${(d.terms||[]).length?'':'<p class="empty">기록된 검색 키워드가 없습니다.</p>'}
      </section>
    </div>
    <section class="card spaced">
      <h2>📈 일별 유입 및 퍼널 추이</h2>
      <div class="bars">
        ${(d.daily||[]).length?d.daily.map(x=>`<div class="bar" style="height:${Math.max(4,((x.total_visits||x.total)/maxDaily)*100)}%" title="${esc(x.day)} · 전체 ${x.total_visits||x.total}건 (이탈 ${x.bounce_count||0}건, 대화시작 ${x.chat_started_count||x.engaged||0}건)"></div>`).join(''):'<p class="muted">기간 내 유입 기록이 없습니다.</p>'}
      </div>
      <div class="table-scroll">
        <table>
          <thead>
            <tr><th>날짜</th><th>총 유입</th><th>이탈</th><th>대화 시작</th><th>1회 이상 발화</th><th>회원 전환</th></tr>
          </thead>
          <tbody>
            ${(d.daily||[]).slice(-14).reverse().map(x=>`<tr><td>${esc(x.day)}</td><td>${fmt(x.total_visits||x.total)}</td><td>${fmt(x.bounce_count||0)}</td><td>${fmt(x.chat_started_count||x.engaged)}</td><td>${fmt(x.engaged_count||x.engaged)}</td><td>${fmt(x.converted)}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>
    </section>
    <section class="card spaced">
      <h2>⏱ 실시간 최근 유입 상세 로그 (최근 50건)</h2>
      <p class="muted">방문자가 최초 인입되었을 때 기록된 상세 채널, 파라미터, 랜딩 URL입니다. 대화 미진행 이탈자도 모두 실시간 기록됩니다.</p>
      <div class="table-scroll">
        <table>
          <thead>
            <tr><th>유입 시각</th><th>고객 ID</th><th>소스 / 매체</th><th>캠페인 / 소재</th><th>검색어</th><th>랜딩 경로 / 리퍼러</th><th>퍼널 상태</th></tr>
          </thead>
          <tbody>
            ${(d.recentLogs||[]).map(x=>`<tr><td>${date(x.created_at)}</td><td>${x.user_id?`<button data-customer="${esc(x.user_id)}">${esc(x.phone?x.phone.replace(/(\d{3})\d{4}(\d{4})/,'$1-****-$2'):x.user_id.slice(0,16))}</button>`:'<span class="muted" style="font-size:11px;">방문자 (미생성)</span>'}</td><td><strong>${esc(x.utm_source)}</strong><br><small class="muted">${esc(x.utm_medium)}</small></td><td>${esc(x.utm_campaign||'-')}${x.utm_content?'<br><small class="muted">'+esc(x.utm_content)+'</small>':''}</td><td>${esc(x.utm_term||'-')}</td><td><small style="word-break:break-all;" title="${esc(x.referrer||x.landing_path)}">${esc(x.landing_path||x.referrer||'-')}</small></td><td>${x.phone?'<span class="pill active" style="font-size:10px;background:#2b8a3e;">회원 인증</span>':x.userTurns>0?`<span class="pill active" style="font-size:10px;">대화 ${fmt(x.userTurns)}턴</span>`:x.user_id?'<span class="pill" style="font-size:10px;background:#1864ab;">대화방 입장</span>':'<span class="pill" style="font-size:10px;background:#444;color:#aaa;">이탈 (대화 미진행)</span>'}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>
      ${(d.recentLogs||[]).length?'':'<p class="empty">최근 유입 로그가 없습니다.</p>'}
    </section>
  `;
  document.querySelectorAll('[data-customer]').forEach(b=>b.onclick=()=>openCustomer(b.dataset.customer));
}
function markTester(){localStorage.setItem('azit_tester','1');document.cookie='azit_tester=1; path=/; max-age=31536000; SameSite=Lax';}
$('loginForm').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{await api('/session','POST',{password:$('password').value,code:$('mfaCode').value});markTester();$('password').value='';$('mfaCode').value='';$('login').hidden=true;$('app').hidden=false;await load();}catch(e){$('loginError').textContent=e.message;}finally{b.disabled=false;}};
async function logout(){try{await api('/session','DELETE');}catch{}showLogin();}
$('detail').addEventListener('close',()=>{detailSequence++;});
$('logout').onclick=logout;$('mobileLogout').onclick=logout;$('closeDetail').onclick=()=>{detailSequence++;$('detail').close();};$('refresh').onclick=load;$('days').onchange=load;document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{view=b.dataset.view;page=0;query='';engagement='all';chatCharacter='';$('pageTitle').textContent=b.textContent.slice(2).trim();document.querySelectorAll('[data-view]').forEach(x=>x.classList.toggle('active',x===b));load();});
api('/session').then(()=>{markTester();$('login').hidden=true;$('app').hidden=false;load();}).catch(()=>{});
})();
