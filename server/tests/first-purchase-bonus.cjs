'use strict';
// First paid order bonus (FIRST_PURCHASE_BONUS_PERCENT) and the first-N-days
// daily free hearts for new members (DAILY_FREE_HEARTS_DAYS).
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-first-bonus-'));
Object.assign(process.env,{NODE_ENV:'test',DATABASE_FILE:path.join(dir,'old.json'),SQLITE_FILE:path.join(dir,'test.sqlite'),PORTONE_MODE:'test',PORTONE_PAYMENT_PROVIDER:'danal',PORTONE_IDENTITY_PROVIDER:'DANAL',PORTONE_PAYMENT_ENABLED:'true',PORTONE_IDENTITY_ENABLED:'true',PORTONE_V1_USER_CODE:'imp_test',PORTONE_PAYMENT_CHANNEL_KEY:'channel_test',PORTONE_DANAL_PG_ID:'test-mid',PORTONE_V1_API_KEY:'test-key',PORTONE_V1_API_SECRET:'test-secret',PORTONE_STORE_ID:'store_test',PORTONE_IDENTITY_CHANNEL_KEY:'identity_channel_test',PORTONE_V2_API_SECRET:'test-secret'});
delete process.env.FIRST_PURCHASE_BONUS_PERCENT;delete process.env.DAILY_FREE_HEARTS_DAYS;
const db=require('../services/dbService'),gateway=require('../services/portoneGateway'),payments=require('../services/paymentService'),config=require('../config');
const cases=new Map();
function member(phone){const u=db.createUser({id:phone,phone,hearts:0,createdAt:Date.now()});require('../services/legalService').accept(u.id,{version:require('../services/legalService').version,atLeast18:true,termsAccepted:true,privacyAcknowledged:true,aiNoticeAcknowledged:true});return db.getUser(u.id);}
function prepare(u,pkg='starter'){const d=payments.create(u,pkg),id=d.order.id;cases.set(id,{merchant_uid:id,imp_uid:'imp_'+id,status:'paid',paid_at:Math.floor(Date.now()/1000),amount:d.request.amount,name:d.request.name,currency:'KRW',pay_method:'card',pg_provider:'danal_tpay',pg_id:'test-mid',custom_data:d.request.custom_data,cancel_amount:0});return d;}
gateway.payment=async imp=>structuredClone([...cases.values()].find(p=>p.imp_uid===imp));gateway.find=async id=>structuredClone(cases.get(id));
gateway.cancel=async(imp,amount)=>{const p=[...cases.values()].find(p=>p.imp_uid===imp);p.cancel_amount+=amount;p.status=p.cancel_amount===p.amount?'cancelled':'paid';return structuredClone(p);};
(async()=>{try{
 // 1. Off by default: no bonus.
 const a=member('01011110001');
 assert.equal(payments.firstPurchaseBonus(a.id),0);
 const plain=prepare(a);assert.equal(plain.order.hearts,2500);assert.equal(plain.order.bonusHearts,0);
 cases.delete(plain.order.id);

 // 2. 50%: the first credited order gets the bonus; a concurrent second order does not.
 process.env.FIRST_PURCHASE_BONUS_PERCENT='50';
 const b=member('01011110002');
 assert.equal(payments.firstPurchaseBonus(b.id),50);
 const first=prepare(b),second=prepare(b);
 assert.equal(first.order.hearts,3750);assert.equal(second.order.hearts,3750,'both promised at checkout');
 assert.equal(first.request.amount,19900,'price unchanged');
 await payments.reconcile(first.order.id);
 assert.equal(db.getUser(b.id).hearts,3750);
 assert.equal(payments.firstPurchaseBonus(b.id),0,'bonus used');
 const late=await payments.reconcile(second.order.id);
 assert.equal(late.hearts,2500);assert.equal(late.bonusHearts,0);
 assert.equal(db.getUser(b.id).hearts,6250);
 assert.equal(prepare(b).order.hearts,2500,'later orders have no bonus');

 // 3. Refunding an unused bonus order takes the bonus back too.
 const c=member('01011110003');
 const order=prepare(c,'popular');assert.equal(order.order.hearts,9750);
 await payments.reconcile(order.order.id);assert.equal(db.getUser(c.id).hearts,9750);
 const refunded=await payments.refund(order.order.id,c.id);
 assert.equal(refunded.status,'refunded');assert.equal(db.getUser(c.id).hearts,0);

 // 4. Daily free hearts: limited to the first 7 KST days for members who join with the limit on.
 const legacy=member('01011110004');
 process.env.DAILY_FREE_HEARTS_DAYS='7';
 assert.equal(config.dailyFreeHeartsDays,7);
 db.createUser({id:'guest_daily_1',hearts:50});
 const joined=db.linkPhone('guest_daily_1','01011110005').user;
 assert(Number.isSafeInteger(joined.memberSince));assert.equal(joined.dailyFreeHeartsDays,7);
 const wallet=require('../services/heartWallet'),day0=wallet.getStartOfDayKst(joined.memberSince);
 const firstDay=db.grantDailyFreeHeartsIfNeeded(joined.id,day0+3600000);assert.equal(firstDay.granted,true);assert.equal(firstDay.daysLeft,7);
 const lastDay=db.grantDailyFreeHeartsIfNeeded(joined.id,day0+6*86400000+3600000);
 assert.equal(lastDay.granted,true,'7th day still granted');assert.equal(lastDay.daysLeft,1,'last day');
 assert.equal(db.grantDailyFreeHeartsIfNeeded(legacy.id,Date.now()).daysLeft,null,'no limit for earlier members');
 const ended=db.grantDailyFreeHeartsIfNeeded(joined.id,day0+7*86400000+3600000);
 assert.equal(ended.granted,false);assert.equal(ended.reason,'DAILY_PERIOD_ENDED');
 assert.equal(db.grantDailyFreeHeartsIfNeeded(legacy.id,Date.now()+30*86400000).granted,true,'earlier members keep the daily grant');
 // Turning the limit off restores the grant for everyone.
 process.env.DAILY_FREE_HEARTS_DAYS='0';
 assert.equal(db.grantDailyFreeHeartsIfNeeded(joined.id,day0+8*86400000+3600000).granted,true);
 console.log('first purchase bonus and daily period: ok');process.exit(0);
}catch(e){console.error(e);process.exit(1);}})();
