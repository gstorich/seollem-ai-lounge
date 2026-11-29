const router=require('express').Router(),{requireAuth}=require('../middleware/auth'),service=require('../services/journeyService');
router.use(requireAuth);
router.post('/events',require('express-rate-limit').rateLimit({windowMs:60000,limit:30,standardHeaders:true,legacyHeaders:false}), (req,res)=>{if(req.body.measurementConsent!==true)return res.status(403).json({success:false,error:'MEASUREMENT_CONSENT_REQUIRED'});try{service.record(req.user,req.body.name);res.json({success:true});}catch{res.status(400).json({success:false,error:'INVALID_JOURNEY_EVENT'});}});
module.exports=router;
