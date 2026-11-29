(()=>{'use strict';
const button=document.getElementById('btnExportHistory'),status=document.getElementById('historyExportStatus');
if(!button)return;
button.addEventListener('click',async()=>{
 button.disabled=true;status.textContent='대화 내역을 준비하고 있습니다. 이 창을 닫지 마세요.';
 try{
  const authorization=ApiClient.getHeaders().Authorization||'';
  const ensureSameAccount=()=>{if((ApiClient.getHeaders().Authorization||'')!==authorization)throw Error('계정이 변경되어 내려받기를 중단했습니다. 다시 시도해주세요.');};
  const filename='azitchat-history-'+new Date().toISOString().slice(0,10)+'.jsonl';
  const file=window.showSaveFilePicker?await window.showSaveFilePicker({suggestedName:filename,types:[{description:'대화 내역',accept:{'application/x-ndjson':['.jsonl']}}]}):null;
  ensureSameAccount();
  await ApiClient.flushState();
  ensureSameAccount();
  const response=await fetch('/api/account/export',{headers:ApiClient.getHeaders()});
  ensureSameAccount();
  if(!response.ok){let data={};try{data=await response.json();}catch{}throw Error(data.error||'내려받지 못했습니다. 잠시 후 다시 시도해주세요.');}
  if(file&&response.body){
   const writable=await file.createWritable();let reader;
   try{
    ensureSameAccount();reader=response.body.getReader();
    for(;;){const chunk=await reader.read();ensureSameAccount();if(chunk.done)break;await writable.write(chunk.value);ensureSameAccount();}
    ensureSameAccount();await writable.close();
   }catch(error){if(reader)try{await reader.cancel();}catch{}try{await writable.abort();}catch{}throw error;}
   finally{reader?.releaseLock();}
   status.textContent='대화 내역을 저장했습니다. 사적인 내용이 포함되므로 안전하게 보관해주세요.';return;
  }
  const blob=await response.blob();ensureSameAccount();const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download='azitchat-history-'+new Date().toISOString().slice(0,10)+'.jsonl';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  status.textContent='대화 내역을 내려받았습니다. 사적인 내용이 포함되므로 안전하게 보관해주세요.';
 }catch(error){status.textContent=error.name==='AbortError'?'내려받기를 취소했습니다.':error.message;}
 finally{button.disabled=false;}
});
})();
