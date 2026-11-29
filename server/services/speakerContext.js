'use strict';
// Native provider roles remain intact. Labels are assigned by the server;
// original user text is JSON-escaped data and cannot define its own speaker.
function forWriter(messages, sources = []) {
  let lastUser=null,lastAssistant=null;
  const records=[];
  const labelled=messages.map((message,index)=>{
    if(message.role!=='user' && message.role!=='assistant') return {...message};
    const source=`T${index+1}`,speaker=message.role==='user'?'USER':'CHARACTER';
    if(message.role==='user')lastUser=source;else lastAssistant=source;
    const sourceId=typeof sources[index]?.id==='string'?sources[index].id:null;
    const record={대화기록:source,근거ID:sourceId,화자:speaker,원문:message.content};
    records.push({role:message.role,record});
    return {...message,content:`[서버 발화 ${source} | 화자 ${speaker} | 근거 ${JSON.stringify(sourceId)}]\n`+JSON.stringify(message.content)};
  });
  return {messages:labelled,records,lastUser,lastAssistant};
}
module.exports={forWriter};
