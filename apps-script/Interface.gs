/** Ativação e conferência da interface; executar apenas pelo proprietário. */
function ativarInterfaceCompactaRenoveBus_() {
  const p=PropertiesService.getScriptProperties();
  if(String(Session.getActiveUser().getEmail()||'').toLowerCase()!==p.getProperty('RB_OWNER_EMAIL'))throw new Error('Somente o proprietário pode atualizar a interface.');
  const id=p.getProperty('RB_NEXT_HTML_FILE'),expected=p.getProperty('RB_NEXT_HTML_SHA256');
  if(!id||!expected)throw new Error('Configure RB_NEXT_HTML_FILE e RB_NEXT_HTML_SHA256.');
  const html=DriveApp.getFileById(id).getBlob().getDataAsString();
  const digest=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,html,Utilities.Charset.UTF_8).map(b=>(b+256).toString(16).slice(-2)).join('');
  if(digest!==expected||!html.includes('id="rb-packed"')||!html.includes('<!--RB_BOOTSTRAP-->'))throw new Error('Interface compactada inválida.');
  const previous={file:p.getProperty('RB_HTML_FILE'),sha:p.getProperty('RB_HTML_SHA256')||''},lock=LockService.getScriptLock();lock.waitLock(30000);
  try{p.setProperty('RB_PREVIOUS_INTERFACE',JSON.stringify(previous));p.setProperties({RB_HTML_FILE:id,RB_HTML_SHA256:digest},false);}finally{lock.releaseLock();}
  try{
    const start=Date.now(),first=doGet().getContent(),coldMs=Date.now()-start;
    const warmStart=Date.now(),second=doGet().getContent(),warmMs=Date.now()-warmStart;
    if(!first.includes('id="rb-bootstrap"')||!second.includes('id="rb-bootstrap"')||first.includes('<!--RB_BOOTSTRAP-->'))throw new Error('Sessão inicial não incorporada.');
    const report={geradoEm:new Date().toISOString(),arquivoInterface:id,sha256:digest,bytesInterface:Utilities.newBlob(html).getBytes().length,doGetFrioMs:coldMs,doGetRepetidoMs:warmMs,observacao:'Tempos do servidor; a medição da abertura e navegação deve ser feita no navegador.'};
    const file=DriveApp.getFolderById(p.getProperty('RB_SYSTEM_FOLDER')).createFile('INTERFACE_RENOVEBUS_'+Utilities.formatDate(new Date(),'America/Sao_Paulo','yyyyMMdd_HHmmss')+'.json',JSON.stringify(report),MimeType.PLAIN_TEXT);
    p.setProperty('RB_INTERFACE_REPORT',file.getId());console.log(JSON.stringify({...report,relatorioId:file.getId()}));return report;
  }catch(e){p.setProperties({RB_HTML_FILE:previous.file,RB_HTML_SHA256:previous.sha},false);throw e;}
}
