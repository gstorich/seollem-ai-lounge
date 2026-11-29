'use strict';
// Offline presence checks only: never calls a provider or changes configuration.
function build(s){
 const present=value=>typeof value==='string'&&value.trim().length>0;
 const check=(name,ok)=>({name,ok:Boolean(ok)});
 const shared=[check('PORTONE_MODE=live',s.mode==='live'),check('PORTONE_APPROVED_ORIGIN=https://azitchat.com',s.approved)];
 const v2=[check('PORTONE_STORE_ID',present(s.storeId)),check('PORTONE_V2_API_SECRET',present(s.v2Secret))];
 const payment=[...shared,check('PORTONE_PAYMENT_ENABLED=true',s.payment),check('PORTONE_PAYMENT_CHANNEL_KEY',present(s.channelKey)),check(s.provider==='danal'?'PORTONE_DANAL_PG_ID':'PORTONE_INICIS_MID',present(s.pgId)),...(s.provider==='danal'?[check('PORTONE_V1_USER_CODE',present(s.userCode)),check('PORTONE_V1_API_KEY',present(s.apiKey)),check('PORTONE_V1_API_SECRET',present(s.apiSecret))]:v2)];
 const identity=[...shared,...v2,check('PORTONE_IDENTITY_ENABLED=true',s.identity),check('PORTONE_IDENTITY_CHANNEL_KEY',present(s.identityChannel)),...(s.identityProvider==='INICIS_UNIFIED'?[check('PORTONE_IDENTITY_MID',present(s.identityMid))]:[])];
 const summarize=checks=>({configurationReady:checks.every(x=>x.ok),checks,missing:checks.filter(x=>!x.ok).map(x=>x.name)});
 return {scope:'offline_configuration_presence_only',payment:summarize(payment),identity:summarize(identity),providerApprovalVerified:false,liveIdentityTestExecuted:false,livePaymentAndCancellationExecuted:false,notice:'설정 유무만 확인합니다. 승인 범위·키 유효성·실제 결제나 인증 성공을 확인한 결과가 아닙니다. 승인·검수 전에는 기능을 활성화하지 마세요.'};
}
module.exports={build};
if(require.main===module){require('../../server/config');const report=build(require('../../server/services/portoneGateway').settings);console.log(JSON.stringify(report,null,2));process.exitCode=report.payment.configurationReady||report.identity.configurationReady?0:2;}
