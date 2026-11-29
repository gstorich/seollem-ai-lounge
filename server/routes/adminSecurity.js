const router=require('express').Router(),{rateLimit}=require('express-rate-limit'),{checkPassword}=require('../middleware/admin'),mfa=require('../services/adminMfa'),ops=require('../services/operationsService');
router.get('/mfa',(req,res)=>res.json({success:true,...mfa.status()}));
router.use(rateLimit({windowMs:15*60000,limit:10,standardHeaders:true,legacyHeaders:false,message:{error:'보안 설정 시도가 많습니다. 15분 후 다시 시도해주세요.'}}));
router.post('/mfa/:action',(req,res)=>{
 if(!checkPassword(req.body.password))return res.status(403).json({error:'현재 관리자 비밀번호를 확인해주세요.'});
 const action=req.params.action,actions={setup:()=>mfa.setup(),enable:()=>mfa.enable(req.body.code),disable:()=>mfa.disable(req.body.code),recovery:()=>mfa.rotateRecovery(req.body.code)};
 if(!Object.hasOwn(actions,action))return res.status(404).json({error:'지원하지 않는 설정입니다.'});
 try{
  const result=actions[action]()||{};
  if(action!=='setup'){
   const jwt=require('jsonwebtoken'),config=require('../config'),{passwordVersion,cookieName}=require('../middleware/admin');
   res.cookie(cookieName,jwt.sign({role:'admin',version:passwordVersion(),...mfa.claims()},config.jwtSecret,{audience:'azit-admin',expiresIn:'1h',jwtid:require('node:crypto').randomUUID()}),{httpOnly:true,secure:config.nodeEnv==='production',sameSite:'strict',path:'/',maxAge:3600000});
  }
  ops.audit(req.admin.id,'admin_mfa_'+action,'security');
  res.json({success:true,...result});
 }catch{res.status(400).json({error:'설정 상태와 새 인증번호를 확인해주세요. 등록 시작 후 10분이 지났다면 다시 시작해주세요.'});}
});
module.exports=router;
