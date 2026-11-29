// Temporary operator-only model evaluation. Expires 24 hours after startup.
const {createHash}=require('node:crypto');
const until=Date.now()+24*60*60*1000;
const ownerHash="c0fad5b3c3e33c8895e94ba51a6d48a94659f08b9afd6da3d2e21e0f309c4fa6";
const choices={glm:'z-ai-glm-5-3-flash',deepseek:'deepseek-v4-1-flash-uncensored',kimi:'kimi-k3-1-pro'};
const selections=new Map();
function eligible(user){return Date.now()<until&&user?.isTester===true&&typeof user.phone==='string'&&createHash('sha256').update(user.phone).digest('hex')===ownerHash;}
function get(user){return eligible(user)?(selections.get(user.id)||'glm'):null;}
function set(user,choice){if(!eligible(user)||!Object.hasOwn(choices,choice))return false;selections.set(user.id,choice);return true;}
function model(user){const choice=get(user);return choice?choices[choice]:null;}
module.exports={eligible,get,set,model,until};
