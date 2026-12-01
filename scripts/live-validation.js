import {Database,model,identify,check,uuid,now,today,clone} from '../apps-script/core.js';
import {insert,update,one,where,query,audit} from '../apps-script/data.js';
import {rpc} from '../apps-script/workflow.js';
import {storage,renameQuotePhotos} from '../apps-script/storage.js';

// Administrative regression fixture. Never called by the application or its
// scheduled routines. It creates only explicitly marked demonstration records.
const PIXEL='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0WQAAAAASUVORK5CYII=';
function testPdf(){
 const content='BT /F1 14 Tf 36 760 Td (HOMOLOGACAO - DOCUMENTO FICTICIO) Tj 0 -24 Td (SEM VALIDADE COMERCIAL, FISCAL OU CONTRATUAL) Tj ET';
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+content.length+' >>\nstream\n'+content+'\nendstream'];
 let pdf='%PDF-1.4\n',offsets=[0];objects.forEach((o,i)=>{offsets.push(pdf.length);pdf+=(i+1)+' 0 obj\n'+o+'\nendobj\n';});
 const xref=pdf.length;pdf+='xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';
 return Utilities.base64Encode(Utilities.newBlob(pdf,'application/pdf').getBytes());
}
export function run(){
 const props=PropertiesService.getScriptProperties(),email=String(Session.getActiveUser().getEmail()||'').toLowerCase();
 check(email&&email===props.getProperty('RB_OWNER_EMAIL'),'Somente o proprietário executa a homologação.');
 const lock=LockService.getScriptLock();lock.waitLock(30000);
 try{
  Database.recover();const db=new Database(),owner=identify(db);db.requireRole([]);
  for(const table of Object.keys(model))db.all(table);
  const previous=JSON.parse(props.getProperty('RB_FINAL_VALIDATION')||'null');
  if(previous?.runtimeSha256===props.getProperty('RB_RUNTIME_SHA256')&&db.find('veiculos',previous.vehicleId)&&db.find('chamado_transferencia_info',previous.transferId,'chamado_id')?.situacao==='TRANSFERIDO'){console.log(JSON.stringify({...previous,reutilizado:true}));return previous;}
  const results=[],files=[];
  const verify=(name,value)=>{check(value,'Falha de homologação: '+name);results.push({teste:name,resultado:'OK'});};
  const reject=(name,fn,pattern)=>{let error;try{fn();}catch(e){error=e;}verify(name,!!error&&pattern.test(error.message));};
  const as=(perfil,fn)=>{const old=db.profile;db.profile={...owner,perfil};try{return fn();}finally{db.profile=old;}};
  const call=(name,args)=>rpc(db,name,args);
  const stamp=uuid().slice(0,6).toUpperCase(),date=today();
  const vehicle=insert(db,'veiculos',{prefixo:'HOM-FINAL-'+stamp,prefixo_frota:'HOM-FINAL-'+stamp,placa:'H'+stamp,modelo:'HOMOLOGACAO - SEM VALIDADE',preco_ata:100000,uf:'SP',demonstracao:true,observ_veiculo:'Cenário técnico fictício do orçamento à transferência. Não representa uma venda real.'});
  const client=insert(db,'clientes',{nome:'HOM FINAL SEM VALIDADE '+stamp,tipo_cliente:'PF',uf:'RJ',vendedor_id:owner.id,origem:'Homologação técnica',observacoes:'Cadastro fictício; nenhum documento ou compromisso real.'});
  insert(db,'cliente_interesses',{cliente_id:client.id,veiculo_id:vehicle.id,custo:101000});
  reject('Interesse duplicado recusado',()=>insert(db,'cliente_interesses',{cliente_id:client.id,veiculo_id:vehicle.id}),/Já existe/);
  reject('Consulta não abre orçamento',()=>as('consulta',()=>call('solicitar_orcamento',{p_veiculo:vehicle.id,p_fotos:[{url:'teste'}]})),/perfil/);
  const upload=(entity,bucket,pdf=false)=>{
   const path=owner.id+'/chamados/'+entity+'/'+uuid()+(pdf?'.pdf':'.png');
   const result=storage(db,{action:'upload',bucket,path,name:'HOMOLOGACAO-SEM-VALIDADE'+(pdf?'.pdf':'.png'),contentType:pdf?'application/pdf':'image/png',bytes:pdf?testPdf():PIXEL});files.push({id:result.id,path,bucket});return path;
  };
  const photo=upload(vehicle.id,'laudo-fotos');
  const quoteTicket=call('solicitar_orcamento',{p_veiculo:vehicle.id,p_observacoes:'HOMOLOGACAO FICTICIA - SEM VALIDADE',p_fotos:[{url:photo,legenda:'Imagem de teste técnico; não é evidência de um veículo real.',data_captura:now()}]});
  const quoteId=call('abrir_orcamento',{p_chamado:quoteTicket}),quote=db.need('orcamentos',quoteId),attachment=where(db,'anexos','entidade_id',quoteTicket)[0];
  call('salvar_rascunho_orcamento',{id:quoteId,updated_at:quote.updated_at,cab:{responsavel_id:owner.id,data_orcamento:date,parecer:'HOMOLOGACAO SEM VALIDADE'},itens:[{id:uuid(),tipo_servico:'HOM Polimento fictício',classificacao_custo:'CUSTO_COMERCIAL',valor:120.50,anexos:[attachment.id]},{id:uuid(),tipo_servico:'HOM Revisão fictícia',classificacao_custo:'CUSTO_MANUTENCAO',valor:879.50,anexos:[attachment.id]}]});
  verify('Rascunho mantém total e responsável',quote.valor_total===1000&&quote.responsavel_id===owner.id);
  call('concluir_orcamento',{p_orcamento:quoteId});verify('Orçamento concluído',quote.status==='CONCLUIDO'&&vehicle.custo_preparacao_orcado===1000);
  const opId=call('garantir_oportunidade',{p_veiculo:vehicle.id,p_cliente:client.id});
  call('propor_valor_venda',{p_veiculo:vehicle.id,p_valor:100000,p_cliente:client.nome});
  update(db,'oportunidade_veiculos',where(db,'oportunidade_veiculos','oportunidade_id',opId)[0],{valor_individual:100000});update(db,'oportunidades',db.need('oportunidades',opId),{valor_total_proposto:100000,valor_proposto:100000});
  verify('Proposta vinculada ao cliente',db.need('oportunidades',opId).cliente_id===client.id&&vehicle.valor_de_venda===100000);
  reject('Documentação exige documento do veículo',()=>call('abrir_chamado_area',{p_veiculo:vehicle.id,p_tipo:'DOCUMENTACAO'}),/CRLV/);
  const document=upload(vehicle.id,'documentos-restritos',true);insert(db,'anexos',{entidade_tipo:'veiculo',entidade_id:vehicle.id,arquivo_url:document,tipo:'DOCUMENTO',origem:'DOCUMENTO_VEICULO',bucket:'documentos-restritos',legenda:'Documento fictício, sem validade'});
  const docs=call('abrir_chamado_area',{p_veiculo:vehicle.id,p_tipo:'DOCUMENTACAO'}),fines=call('abrir_chamado_area',{p_veiculo:vehicle.id,p_tipo:'MULTAS_DEBITOS'}),finance=call('abrir_chamado_area',{p_veiculo:vehicle.id,p_tipo:'FINANCEIRO'});
  reject('Áreas não são abertas em duplicidade',()=>insert(db,'cliente_interesses',{cliente_id:client.id,veiculo_id:vehicle.id}),/Já existe/);
  verify('Abertura de área é idempotente',call('abrir_chamado_area',{p_veiculo:vehicle.id,p_tipo:'DOCUMENTACAO'})===docs);
  reject('Preparação exige pagamento',()=>call('abrir_chamado_area',{p_veiculo:vehicle.id,p_tipo:'PREPARACAO'}),/sinal/);
  const receipt=upload(finance,'documentos-restritos',true);insert(db,'anexos',{entidade_tipo:'chamado',entidade_id:finance,arquivo_url:receipt,tipo:'COMPROVANTE',origem:'COMPROVANTE_RECEBIMENTO',bucket:'documentos-restritos',legenda:'Comprovante simulado; nenhum pagamento real'});
  call('confirmar_recebimento',{p_chamado:finance,p_tipo:'SINAL',p_valor:10000,p_data:date,p_comprovante:receipt,p_forma:'SIMULACAO - NENHUM PAGAMENTO REAL'});
  const prep=call('abrir_chamado_area',{p_veiculo:vehicle.id,p_tipo:'PREPARACAO'}),contract=call('abrir_chamado_area',{p_veiculo:vehicle.id,p_tipo:'CONTRATO'});
  reject('Documentação exige checklist',()=>call('concluir_chamado_area',{p_chamado:docs}),/checklist/);
  insert(db,'documentacao_itens',{chamado_id:docs,orgao:'HOMOLOGACAO SEM VALIDADE',status:'CONCLUIDO'});call('concluir_chamado_area',{p_chamado:docs});
  reject('Documentação não conclui Multas',()=>as('documentacao',()=>call('concluir_chamado_area',{p_chamado:fines})),/perfil/);call('concluir_chamado_area',{p_chamado:fines});
  call('confirmar_recebimento',{p_chamado:finance,p_tipo:'QUITACAO',p_valor:90000,p_data:date,p_comprovante:receipt,p_forma:'SIMULACAO - NENHUM PAGAMENTO REAL'});call('concluir_chamado_area',{p_chamado:finance});
  verify('Financeiro fecha com sinal e quitação simulados',db.need('chamados',finance).status==='CONCLUIDO');
  const prepItem=where(db,'preparacao_itens','chamado_id',prep)[0];verify('Preparação copia serviços de manutenção',!!prepItem&&prepItem.custo_estimado===879.50);
  update(db,'preparacao_itens',prepItem,{executado:true,custo_realizado:900});call('definir_data_prevista_entrega',{p_chamado:prep,p_data:date});
  reject('Preparação exige foto',()=>call('concluir_chamado_area',{p_chamado:prep}),/fotográfica/);
  const prepPhoto=upload(prep,'laudo-fotos');insert(db,'anexos',{entidade_tipo:'preparacao_item',entidade_id:prepItem.id,arquivo_url:prepPhoto,tipo:'FOTO',legenda:'Imagem técnica fictícia de homologação'});call('concluir_chamado_area',{p_chamado:prep});
  const equipment=db.all('chamados').find(c=>c.veiculo_id===vehicle.id&&c.tipo==='RETIRADA_EMBARCADOS');update(db,'chamado_embarcados_info',one(db,'chamado_embarcados_info','chamado_id',equipment.id),{data_retirada:date,responsavel_tecnico_id:owner.id,sem_equipamento_embarcado:true,justificativa_sem_equipamento:'Cenário fictício sem equipamentos físicos.'});call('concluir_retirada_embarcados',{p_chamado:equipment.id});
  reject('Nota fiscal bloqueada sem contrato',()=>call('abrir_chamado_area',{p_veiculo:vehicle.id,p_tipo:'NOTA_FISCAL'}),/contrato/);
  const contractPdf=upload(contract,'documentos-restritos',true);insert(db,'anexos',{entidade_tipo:'chamado',entidade_id:contract,arquivo_url:contractPdf,tipo:'DOCUMENTO',origem:'CONTRATO_ASSINADO',bucket:'documentos-restritos',legenda:'Não é contrato nem assinatura real; teste de campos.'});
  for(const d of where(db,'contrato_docs_itens','chamado_id',contract))update(db,'contrato_docs_itens',d,{status:'CONCLUIDO'});
  update(db,'chamado_contrato_info',one(db,'chamado_contrato_info','chamado_id',contract),{assinatura_vendedora_em:date,assinatura_compradora_em:date,contrato_assinado_url:contractPdf});call('concluir_chamado_area',{p_chamado:contract});
  verify('Gate libera somente após concluir todas as condições',vehicle.status_veiculo==='PRONTO_PARA_ENTREGA');
  const invoice=call('abrir_chamado_area',{p_veiculo:vehicle.id,p_tipo:'NOTA_FISCAL'});call('agendar_entrega_nf',{p_chamado:invoice,p_data:date,p_hora:'14:00',p_local:'LOCAL FICTICIO DE HOMOLOGACAO',p_recebedor_nome:'RECEBEDOR FICTICIO',p_recebedor_cpf:'00000000000',p_confirmacao:'SIMULACAO TECNICA - SEM ENTREGA REAL'});
  const invoicePdf=upload(invoice,'documentos-restritos',true);insert(db,'anexos',{entidade_tipo:'chamado',entidade_id:invoice,arquivo_url:invoicePdf,tipo:'DOCUMENTO',origem:'NOTA_FISCAL',bucket:'documentos-restritos',legenda:'Documento de teste, não é uma nota fiscal'});
  const delivery=call('registrar_nota_fiscal',{p_chamado:invoice,p_numero:'HOM-SEM-VALIDADE',p_serie:'TESTE',p_arquivo:invoicePdf});
  reject('Entrega exige checklist',()=>call('registrar_entrega',{p_chamado:delivery,p_recebedor_nome:'RECEBEDOR FICTICIO',p_recebedor_cpf:'00000000000',p_aceite:true}),/Confira/);
  for(const d of where(db,'entrega_checklist_itens','chamado_id',delivery))update(db,'entrega_checklist_itens',d,{conferido:true});
  call('registrar_entrega',{p_chamado:delivery,p_recebedor_nome:'RECEBEDOR FICTICIO',p_recebedor_cpf:'00000000000',p_aceite:true});verify('Entrega conclui oportunidade',vehicle.status_veiculo==='ENTREGUE'&&db.need('oportunidades',opId).status_oportunidade==='CONCLUIDA');
  const transfer=db.all('chamados').find(c=>c.veiculo_id===vehicle.id&&c.tipo==='ENTREGA_POSVENDA');verify('Transferência cria os quatro alertas',where(db,'transferencia_alertas','chamado_id',transfer.id).length===4);
  const transferPdf=upload(transfer.id,'documentos-restritos',true);insert(db,'anexos',{entidade_tipo:'chamado',entidade_id:transfer.id,arquivo_url:transferPdf,tipo:'DOCUMENTO',origem:'TRANSFERENCIA',bucket:'documentos-restritos',legenda:'Evidência fictícia sem consulta real ao DETRAN'});call('concluir_transferencia',{p_chamado:transfer.id,p_data:date,p_evidencia:transferPdf});
  verify('Transferência encerrada',one(db,'chamado_transferencia_info','chamado_id',transfer.id).situacao==='TRANSFERIDO');
  const masked=as('consulta',()=>query(db,{table:'veiculos_seg',action:'select',columns:'id,preco_ata,valor_de_venda',filters:[{column:'id',op:'eq',value:vehicle.id}],single:'required'}));verify('Consulta recebe valores financeiros mascarados',masked.data.preco_ata===null&&masked.data.valor_de_venda===null);
  const available=query(db,{table:'veiculos_seg',action:'select',columns:'id',filters:[{column:'id',op:'eq',value:vehicle.id},{column:'status_veiculo',op:'not.in',value:'("ENTREGUE","CANCELADO")'}]});verify('Veículo entregue sai dos disponíveis',available.data.length===0);
  const summary={tipo:'HOMOLOGACAO TECNICA FICTICIA',executadoEm:now(),runtimeSha256:props.getProperty('RB_RUNTIME_SHA256'),vehicleId:vehicle.id,prefixo:vehicle.prefixo,clientId:client.id,opportunityId:opId,quoteId,transferId:transfer.id,tabelas:Object.keys(model).length,verificacoes:results.length,resultados:results,arquivos:files};
  audit(db,'homologacao',vehicle.id,'fluxo_final_validado',null,null,JSON.stringify({verificacoes:results.length}));db.commit(uuid(),{data:{vehicleId:vehicle.id,verificacoes:results.length},error:null});renameQuotePhotos([photo],db.need('chamados',quoteTicket).codigo);
  const persisted=new Database();identify(persisted);
  verify('Leitura após gravação em múltiplos arquivos',persisted.need('veiculos',vehicle.id).status_veiculo==='ENTREGUE'&&persisted.need('orcamentos',quoteId).valor_total===1000&&persisted.need('clientes',client.id).nome===client.nome&&persisted.need('chamado_transferencia_info',transfer.id,'chamado_id').situacao==='TRANSFERIDO');
  for(const f of files){const read=storage(persisted,{action:'read',bucket:f.bucket,path:f.path});check(read.url.startsWith('data:'),'Arquivo de teste não pôde ser relido.');}verify('Arquivos privados podem ser relidos pela sessão',true);
  summary.verificacoes=results.length;summary.resultados=results;
  const report=DriveApp.getFolderById(props.getProperty('RB_SYSTEM_FOLDER')).createFile('VALIDACAO_FINAL_'+stamp+'.json',JSON.stringify(summary,null,2),MimeType.PLAIN_TEXT);summary.reportFileId=report.getId();
  props.setProperty('RB_FINAL_VALIDATION',JSON.stringify({runtimeSha256:summary.runtimeSha256,vehicleId:vehicle.id,transferId:transfer.id,reportFileId:report.getId(),verificacoes:results.length,executadoEm:summary.executadoEm}));
  const result={verificacoes:results.length,tabelas:summary.tabelas,prefixo:vehicle.prefixo,vehicleId:vehicle.id,transferId:transfer.id,reportFileId:report.getId(),situacao:'TRANSFERIDO'};console.log(JSON.stringify(result));return clone(result);
 }finally{lock.releaseLock();}
}
