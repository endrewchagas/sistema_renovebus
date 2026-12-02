/** Backup privado e prévia; esta função não apaga registros. */
function prepararEncerramentoRenoveBus_() {
  const p = PropertiesService.getScriptProperties();
  if (String(Session.getActiveUser().getEmail() || '').toLowerCase() !== p.getProperty('RB_OWNER_EMAIL')) throw new Error('Somente o proprietário pode preparar o encerramento.');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  let backup;
  const snapshot = {geradoEm:new Date().toISOString(),runtimeSha256:p.getProperty('RB_RUNTIME_SHA256'),modulos:{}};
  try {
    for (const modulo of ['operacao','clientes','acessos','parametros','historico']) {
      const id = p.getProperty('RB_DB_' + modulo);
      const planilha = SpreadsheetApp.openById(id);
      snapshot.modulos[modulo] = {id:id,abas:planilha.getSheets().map(aba => ({nome:aba.getName(),valores:aba.getDataRange().getValues()}))};
    }
    backup = DriveApp.getFolderById(p.getProperty('RB_SYSTEM_FOLDER')).createFile('BACKUP_RENOVEBUS_' + Utilities.formatDate(new Date(),'America/Sao_Paulo','yyyyMMdd_HHmmss') + '.json',JSON.stringify(snapshot),MimeType.PLAIN_TEXT);
    p.setProperty('RB_LAST_BACKUP_FILE',backup.getId());
  } finally { lock.releaseLock(); }
  const previa = carregarSistemaRenoveBus_().dispatch({op:'rpc',name:'previa_reset_demonstracao',args:{},requestId:Utilities.getUuid()});
  if (previa.error) throw new Error(previa.error.message);
  const tabela = snapshot.modulos.operacao.abas.find(aba => aba.nome === 'veiculos').valores;
  const h = tabela[0], pos = nome => h.indexOf(nome);
  const marcados = tabela.slice(1).filter(r => r[pos('demonstracao')] === true || String(r[pos('demonstracao')]).toLowerCase() === 'true').map(r => ({id:r[pos('id')],prefixo:r[pos('prefixo_frota')] || r[pos('prefixo')],placa:r[pos('placa')]}));
  const resultado = {backupId:backup.getId(),backupUrl:backup.getUrl(),marcados:marcados,previa:previa.data};
  p.setProperty('RB_CLOSURE_PREVIEW',JSON.stringify(resultado));
  console.log(JSON.stringify(resultado));
  return resultado;
}
