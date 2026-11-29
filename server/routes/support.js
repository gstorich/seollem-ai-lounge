const router=require('express').Router();
const {rateLimit}=require('express-rate-limit');
const {requireAuth}=require('../middleware/auth');
const ops=require('../services/operationsService');
router.use(requireAuth,(req,res,next)=>{res.set('Cache-Control','no-store');next();});
router.use(rateLimit({windowMs:60000,limit:30,standardHeaders:true,legacyHeaders:false}));
router.get('/tickets',(req,res)=>res.json({success:true,...ops.tickets(req.user.id,'all',Math.max(0,Math.min(10000,parseInt(req.query.page)||0)))}));
router.get('/tickets/:id',(req,res)=>{const ticket=ops.getTicket(req.params.id,req.user.id);if(!ticket)return res.status(404).json({error:'문의를 찾을 수 없습니다.'});res.json({success:true,ticket});});
router.post('/tickets',(req,res)=>{
 if(!req.user.phone&&!['privacy_access','privacy_correct','privacy_delete','privacy_stop'].includes(req.body.category))return res.status(403).json({error:'다른 기기에서도 답변을 확인할 수 있도록 휴대폰 인증 후 문의해주세요.'});
 const {category,subject,body}=req.body;
 if(!ops.categoryList.includes(category)||typeof subject!=='string'||!subject.trim()||subject.length>100||typeof body!=='string'||!body.trim()||body.length>5000)return res.status(400).json({error:'제목 100자, 내용 5,000자 이내로 작성해주세요.'});
 const requestId=req.body.requestId;
 if(requestId!==undefined&&(typeof requestId!=='string'||!/^s_[0-9a-f-]{36}$/i.test(requestId)))return res.status(400).json({error:'문의 요청을 확인해주세요.'});
 let ticket;
 try{ticket=ops.createTicket(req.user.id,category,subject.trim(),body.trim(),requestId);}
 catch(e){if(e.status===409)return res.status(409).json({error:e.message});if(e.message==='하루에 문의를 10개까지 등록할 수 있습니다.')return res.status(400).json({error:e.message});return res.status(500).json({error:'문의를 접수하지 못했습니다. 잠시 후 다시 시도해주세요.'});}
 // The ticket has committed. A diagnostic event failure must not misreport
 // the successful submission or encourage the customer to submit it again.
 if(!ticket._replayed)try{ops.track('support_created',req.user.id);}catch{console.error('Support event recording failed');}
 return res.status(201).json({success:true,ticket});
});
router.post('/tickets/:id/replies',(req,res)=>{
 const {body,requestId}=req.body;
 if(typeof body!=='string'||!body.trim()||body.length>5000)return res.status(400).json({error:'내용을 5,000자 이내로 작성해주세요.'});
 if(requestId!==undefined&&(typeof requestId!=='string'||!/^r_[0-9a-f-]{36}$/i.test(requestId)))return res.status(400).json({error:'답변 요청을 확인해주세요.'});
 try{const ticket=ops.reply(req.params.id,req.user.id,body.trim(),false,null,req.user.id,requestId);if(!ticket)return res.status(404).json({error:'문의를 찾을 수 없습니다.'});res.json({success:true,ticket});}
 catch(e){if(e.status===409)return res.status(409).json({error:e.message});if(e.message==='문의 답변 수가 너무 많습니다. 새 문의를 등록해주세요.')return res.status(400).json({error:e.message});return res.status(500).json({error:'답변을 등록하지 못했습니다. 잠시 후 다시 시도해주세요.'});}
});
module.exports=router;
