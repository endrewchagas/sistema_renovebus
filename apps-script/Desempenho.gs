/** Ativação verificável e medição; executar apenas no editor, pelo proprietário. */
function ativarMelhoriasDesempenhoRenoveBus_() {
  const p=PropertiesService.getScriptProperties();
  if(String(Session.getActiveUser().getEmail()||'').toLowerCase()!==p.getProperty('RB_OWNER_EMAIL'))throw new Error('Somente o proprietário pode atualizar este ambiente.');
  const next={RB_RUNTIME_FILE:p.getProperty('RB_NEXT_RUNTIME_FILE'),RB_RUNTIME_SHA256:p.getProperty('RB_NEXT_RUNTIME_SHA256'),RB_HTML_FILE:p.getProperty('RB_NEXT_HTML_FILE')};
  if(Object.values(next).some(v=>!v))throw new Error('Informe as três propriedades RB_NEXT antes da ativação.');
  const fonte=DriveApp.getFileById(next.RB_RUNTIME_FILE).getBlob().getDataAsString();
  const digest=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,fonte,Utilities.Charset.UTF_8).map(b=>(b+256).toString(16).slice(-2)).join('');
  if(digest!==next.RB_RUNTIME_SHA256)throw new Error('Assinatura da atualização inválida.');
  const html=DriveApp.getFileById(next.RB_HTML_FILE).getBlob().getDataAsString();
  if(!html.includes('renoveStyle.textContent='))throw new Error('Interface compilada inválida.');
  const requests=[{op:'session'},...['veiculos','clientes','chamados','config_sla','config_alcadas','notificacoes'].map(table=>({op:'query',query:{table:table,action:'select',columns:'id',filters:[]}}))];
  const measure=runtime=>{const start=Date.now(),results=runtime.readBatch(requests);if(results.some(r=>r.error))throw new Error(JSON.stringify(results.filter(r=>r.error)));return {ms:Date.now()-start,registros:results.slice(1).map(r=>r.data.length)};};
  const old=carregarSistemaRenoveBus_(),before=measure(old),previous={RB_RUNTIME_FILE:p.getProperty('RB_RUNTIME_FILE'),RB_RUNTIME_SHA256:p.getProperty('RB_RUNTIME_SHA256'),RB_HTML_FILE:p.getProperty('RB_HTML_FILE')};
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try{if(p.getProperty('RB_PENDING'))throw new Error('Aguarde a conclusão da gravação pendente.');p.setProperty('RB_PREVIOUS_RELEASE',JSON.stringify(previous));p.setProperties(next,false);}finally{lock.releaseLock();}
  try{
    const runtime=carregarSistemaRenoveBus_(),cold=measure(runtime),warm=measure(runtime);
    const preview=runtime.readBatch([{op:'rpc',name:'previa_reset_demonstracao',args:{}}])[0];
    if(preview.error)throw new Error(preview.error.message);
    const profile=runtime.readBatch([{op:'query',query:{table:'profiles',action:'select',columns:'id,nome_completo,email',filters:[{column:'email',op:'eq',value:p.getProperty('RB_OWNER_EMAIL')}],single:'required'}}])[0];
    if(profile.error)throw new Error(profile.error.message);
    const saved=runtime.dispatch({op:'query',requestId:Utilities.getUuid(),query:{table:'profiles',action:'update',values:{nome_completo:profile.data.nome_completo},filters:[{column:'id',op:'eq',value:profile.data.id}],columns:'id,nome_completo',returning:true}});
    if(saved.error)throw new Error(saved.error.message);
    const reread=runtime.readBatch([{op:'query',query:{table:'profiles',action:'select',columns:'id,nome_completo',filters:[{column:'id',op:'eq',value:profile.data.id}],single:'required'}}])[0];
    if(reread.error||reread.data.nome_completo!==profile.data.nome_completo)throw new Error('Conferência após gravação falhou.');
    const report={geradoEm:new Date().toISOString(),runtimeSha256:digest,consultasNoLote:requests.length,antes:before,depoisFrio:cold,depoisRepetido:warm,previaLimpeza:preview.data,gravacaoEReleitura:'OK',observacao:'Tempos do servidor em um lote de consulta; não incluem conexão, transferência da interface ou renderização. O nome do administrador foi gravado com o mesmo valor para validar a persistência sem criar testes.'};
    const file=DriveApp.getFolderById(p.getProperty('RB_SYSTEM_FOLDER')).createFile('DESEMPENHO_RENOVEBUS_'+Utilities.formatDate(new Date(),'America/Sao_Paulo','yyyyMMdd_HHmmss')+'.json',JSON.stringify(report),MimeType.PLAIN_TEXT);
    p.setProperty('RB_PERFORMANCE_REPORT',file.getId());console.log(JSON.stringify({...report,relatorioId:file.getId()}));return report;
  }catch(e){p.setProperties(previous,false);throw e;}
}
