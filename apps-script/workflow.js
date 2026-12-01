import {check,fail,uuid,now,today,addDays,areas,commercial,round,sum,active,clone,model,canRead} from './core.js';
import {insert,update,upsert,remove,byId,one,where,audit,notify,notifyRoles} from './data.js';

const sellers=['comercial','gerente_comercial'];
const state=(db,id,value)=>update(db,'veiculos',byId(db,'veiculos',id),{status_veiculo:value});
const requireTicket=(db,id,type)=>{const c=byId(db,'chamados',id);check(!type||c.tipo===type,'Tipo de chamado inválido.');db.requireRole(areas[c.tipo]||[]);check(active(c),'Chamado já encerrado.');return c;};
export function code(db,prefix){const ano=Number(today().slice(0,4));let s=db.all('codigo_sequencia').find(r=>r.prefixo===prefix&&r.ano===ano);if(s)update(db,'codigo_sequencia',s,{ultimo:Number(s.ultimo)+1});else s=insert(db,'codigo_sequencia',{prefixo:prefix,ano,ultimo:1},true);return `${prefix}-${ano}-${String(s.ultimo).padStart(4,'0')}`;}
export function opportunity(db,vehicle){return db.all('oportunidade_veiculos').filter(r=>r.veiculo_id===vehicle).map(r=>db.find('oportunidades',r.oportunidade_id)).filter(Boolean).filter(r=>!['CANCELADA','PERDIDA'].includes(r.status_oportunidade)).sort((a,b)=>String(b.criado_em).localeCompare(String(a.criado_em)))[0]||null;}
const quote=(db,id)=>db.all('orcamentos').filter(r=>r.veiculo_id===id&&r.situacao_versao==='VIGENTE'&&r.status==='CONCLUIDO').sort((a,b)=>b.versao-a.versao)[0];
function priceApproved(db,id){const v=byId(db,'veiculos',id),o=quote(db,id);return Number(v.valor_de_venda)>0&&!db.all('aprovacoes').some(r=>r.veiculo_id===id&&r.decisao==='PENDENTE'&&!r.invalidada_em)&&(!o||v.preco_orcamento_id===o.id);}
const done=(db,v,type)=>db.all('chamados').some(c=>c.veiculo_id===v&&c.tipo===type&&c.status==='CONCLUIDO');
const opDone=(db,v,op,type)=>db.all('chamados').some(c=>(op&&c.oportunidade_id===op||c.veiculo_id===v)&&c.tipo===type&&c.status==='CONCLUIDO');
const opVehicles=(db,op,v)=>op?where(db,'oportunidade_veiculos','oportunidade_id',op).map(r=>r.veiculo_id):[v];
const receipts=(db,op,v)=>{const ids=opVehicles(db,op,v);return db.all('recebimentos').filter(r=>op&&r.oportunidade_id===op||ids.includes(r.veiculo_id));};
const totalPrice=(db,op,v)=>op?(Number(byId(db,'oportunidades',op).valor_total_proposto)||sum(where(db,'oportunidade_veiculos','oportunidade_id',op),'valor_individual')||Number(byId(db,'oportunidades',op).valor_proposto)||0):Number(byId(db,'veiculos',v).valor_de_venda||0);
const hasPayment=(db,op,v)=>receipts(db,op,v).some(r=>['SINAL','QUITACAO'].includes(r.tipo));
const hasSettlement=(db,op,v)=>receipts(db,op,v).some(r=>r.tipo==='QUITACAO');
function gate(db,v){const op=opportunity(db,v)?.id,ok=['DOCUMENTACAO','MULTAS_DEBITOS','PREPARACAO','RETIRADA_EMBARCADOS'].every(t=>done(db,v,t))&&['FINANCEIRO','CONTRATO'].every(t=>opDone(db,v,op,t));if(ok&&!['PRONTO_PARA_ENTREGA','ENTREGA_AGENDADA','ENTREGUE','CANCELADO'].includes(byId(db,'veiculos',v).status_veiculo))state(db,v,'PRONTO_PARA_ENTREGA');return ok;}
function ticket(db,v,type,observacoes,op=null){const hours=Number(one(db,'config_sla','tipo_chamado',type)?.prazo_horas||0);return insert(db,'chamados',{codigo:code(db,'CH'),veiculo_id:v,oportunidade_id:op,tipo:type,solicitante_id:db.profile.id,escopo:['FINANCEIRO','CONTRATO'].includes(type)?'OPORTUNIDADE':'VEICULO',observacoes:observacoes||null,prazo_sla:hours?new Date(Date.now()+hours*3600000).toISOString():null});}
function finish(db,c,comment){update(db,'chamados',c,{status:'CONCLUIDO',concluido_em:now(),responsavel_id:c.responsavel_id||db.profile.id});if(comment?.trim())insert(db,'comentarios',{chamado_id:c.id,texto:comment.trim()});}
function comment(db,c,text){insert(db,'comentarios',{chamado_id:c,texto:text});}

export function requestQuote(db,p){
 db.requireRole(sellers);const v=byId(db,'veiculos',p.p_veiculo);
 check(['DISPONIVEL','EM_NEGOCIACAO','ORCAMENTO_CONCLUIDO'].includes(v.status_veiculo),'O veículo não está disponível para orçamento.');
 check(!db.all('chamados').some(c=>c.veiculo_id===v.id&&c.tipo==='ORCAMENTO'&&active(c)),'Já existe um orçamento aberto para este veículo.');
 check(Array.isArray(p.p_fotos)&&p.p_fotos.length>=1&&p.p_fotos.length<=30,'Envie entre 1 e 30 fotos deste veículo.');
 const c=ticket(db,v.id,'ORCAMENTO',p.p_observacoes);
 for(const f of p.p_fotos)insert(db,'anexos',{entidade_tipo:'chamado',entidade_id:c.id,arquivo_url:f.url,tipo:'FOTO',legenda:f.legenda||null,data_captura:f.data_captura||now()});
 state(db,v.id,'EM_ORCAMENTO');
 if(!db.all('chamados').some(r=>r.veiculo_id===v.id&&r.tipo==='RETIRADA_EMBARCADOS'&&r.status!=='CANCELADO')){
  const e=ticket(db,v.id,'RETIRADA_EMBARCADOS','Aberto automaticamente junto com a solicitação de orçamento.');
  insert(db,'chamado_embarcados_info',{chamado_id:e.id});
  for(const t of db.all('tipos_equipamento_embarcado').filter(t=>t.ativo))insert(db,'embarcado_itens',{chamado_id:e.id,tipo_equipamento_id:t.id,retirado:false});
 }
 // A renomeação física da pasta é feita após a confirmação da transação.
 db.renamePhotos={photos:p.p_fotos.map(f=>f.url),code:c.codigo};return c.id;
}
export function openQuote(db,p){
 const c=requireTicket(db,p.p_chamado,'ORCAMENTO');let o=where(db,'orcamentos','chamado_id',c.id).find(r=>r.situacao_versao==='VIGENTE');if(o)return o.id;
 o=insert(db,'orcamentos',{chamado_id:c.id,veiculo_id:c.veiculo_id,responsavel_id:null,data_orcamento:today(),status:'RASCUNHO'});
 update(db,'chamados',c,{status:'EM_ANDAMENTO',responsavel_id:c.responsavel_id||db.profile.id});return o.id;
}
export function saveDraft(db,p){
 db.requireRole(['manutencao']);const o=byId(db,'orcamentos',p.id);check(o.status!=='CONCLUIDO'&&o.situacao_versao!=='SUPERADA','Orçamento encerrado.');
 check(!p.updated_at||p.updated_at===o.updated_at,'O orçamento foi alterado em outra aba. Atualize a página antes de salvar.');
 check(Array.isArray(p.itens),'Itens inválidos.');
 for(const i of p.itens){check(i.tipo_servico?.trim()&&Number(i.valor)>0,'Informe serviço, classificação e valor de cada item.');check(['CUSTO_COMERCIAL','CUSTO_MANUTENCAO'].includes(i.classificacao_custo),'Classificação inválida.');}
 const existing=where(db,'orcamento_itens','orcamento_id',o.id),kept=new Set(p.itens.map(i=>i.id));remove(db,'orcamento_itens',existing.filter(i=>!kept.has(i.id)));
 for(const i of p.itens){const old=db.find('orcamento_itens',i.id);check(!old||old.orcamento_id===o.id,'Item de outro orçamento.');
  const data={orcamento_id:o.id,tipo_servico:i.tipo_servico.trim(),valor:round(i.valor),classificacao_custo:i.classificacao_custo,observacao:i.observacao||null};
  const r=old?update(db,'orcamento_itens',old,data):insert(db,'orcamento_itens',{...data,id:i.id||uuid()});
  remove(db,'orcamento_item_anexos',where(db,'orcamento_item_anexos','orcamento_item_id',r.id));
  for(const id of i.anexos||[]){const a=byId(db,'anexos',id);check(a.entidade_id===o.chamado_id,'Foto não pertence a este chamado.');insert(db,'orcamento_item_anexos',{orcamento_item_id:r.id,anexo_id:id});}
 }
 const cs=sum(p.itens.filter(i=>i.classificacao_custo==='CUSTO_COMERCIAL'),'valor'),ms=sum(p.itens.filter(i=>i.classificacao_custo==='CUSTO_MANUTENCAO'),'valor');
 if(p.cab.responsavel_id){const resp=byId(db,'profiles',p.cab.responsavel_id);check(resp.ativo&&['manutencao','administrador'].includes(resp.perfil),'Responsável técnico inválido.');}
 update(db,'orcamentos',o,{data_orcamento:p.cab.data_orcamento||null,parecer_tecnico:p.cab.parecer||null,responsavel_id:p.cab.responsavel_id||null,subtotal_custo_comercial:cs,subtotal_custo_manutencao:ms,valor_total:round(cs+ms)});
 audit(db,'orcamento',o.id,'rascunho_salvo','valor_total',null,o.valor_total);return {updated_at:o.updated_at,itens:where(db,'orcamento_itens','orcamento_id',o.id)};
}
export function completeQuote(db,p,revisao=false){
 db.requireRole(['manutencao']);const o=revisao?where(db,'orcamentos','chamado_id',p.p_chamado).sort((a,b)=>b.versao-a.versao)[0]:byId(db,'orcamentos',p.p_orcamento);
 check(o,'Orçamento não encontrado.');check(o.situacao_versao!=='SUPERADA','Versão superada.');check(o.status!=='CONCLUIDO','Orçamento já concluído.');
 check(o.responsavel_id,'Informe o responsável técnico pela precificação.');const resp=byId(db,'profiles',o.responsavel_id);check(resp.ativo,'Responsável técnico inativo.');
 const items=where(db,'orcamento_itens','orcamento_id',o.id);check(items.some(i=>Number(i.valor)>0),'Inclua ao menos um serviço com valor.');
 const cs=sum(items.filter(i=>i.classificacao_custo==='CUSTO_COMERCIAL'),'valor'),ms=sum(items.filter(i=>i.classificacao_custo==='CUSTO_MANUTENCAO'),'valor'),total=round(cs+ms);
 if(revisao)for(const prev of db.all('orcamentos').filter(r=>r.veiculo_id===o.veiculo_id&&r.id!==o.id&&r.situacao_versao==='VIGENTE'))update(db,'orcamentos',prev,{situacao_versao:'SUPERADA'});
 update(db,'orcamentos',o,{status:'CONCLUIDO',situacao_versao:'VIGENTE',subtotal_custo_comercial:cs,subtotal_custo_manutencao:ms,valor_total:total,concluido_por:db.profile.id,concluido_em:now()});
 const v=byId(db,'veiculos',o.veiculo_id);update(db,'veiculos',v,{custo_comercial_orcado:cs,custo_manutencao_orcado:ms,custo_preparacao_orcado:total,...(v.status_veiculo==='EM_ORCAMENTO'?{status_veiculo:'ORCAMENTO_CONCLUIDO'}:{})});
 if(o.chamado_id)finish(db,byId(db,'chamados',o.chamado_id),`Orçamento v${o.versao} concluído por ${resp.nome_completo||resp.nome||resp.email}. Comercial: R$ ${cs.toFixed(2)} · Manutenção: R$ ${ms.toFixed(2)} · Total: R$ ${total.toFixed(2)}.`);
 if(revisao){
  for(const a of db.all('aprovacoes').filter(a=>a.veiculo_id===v.id&&!a.invalidada_em&&a.orcamento_id!==o.id&&['PENDENTE','APROVADO'].includes(a.decisao)))update(db,'aprovacoes',a,{invalidada_em:now(),invalidada_motivo:'Custo revisado: orçamento v'+o.versao});
  if(Number(v.valor_de_venda)>0)update(db,'veiculos',v,{preco_orcamento_id:null,...(['EM_NEGOCIACAO','AGUARDANDO_APROVACAO'].includes(v.status_veiculo)?{status_veiculo:'ORCAMENTO_CONCLUIDO'}:{})});
  const op=opportunity(db,v.id);if(op&&['EM_APROVACAO','VENDA_CONFIRMADA','ABERTA'].includes(op.status_oportunidade))update(db,'oportunidades',op,{status_oportunidade:'ABERTA'});
  notifyRoles(db,sellers,'orcamento_revisao_concluida','Custo revisado — veículo '+(v.prefixo_frota||v.placa),'Novo orçamento: R$ '+total,'veiculo',v.id,'/analise-preco/'+v.id,db.profile.id);
  if(p.p_comentario)comment(db,o.chamado_id,p.p_comentario);
 }
 audit(db,'orcamento',o.id,revisao?'conclusao_revisao':'conclusao','valor_total',null,total);return null;
}
export function requestRevision(db,p){
 db.requireRole(sellers);check(p.p_descricao?.trim(),'Descreva o motivo da revisão.');const v=byId(db,'veiculos',p.p_veiculo),o=quote(db,v.id);check(o,'Não há orçamento concluído para revisar.');
 check(!db.all('chamados').some(c=>c.veiculo_id===v.id&&['ORCAMENTO','ORCAMENTO_REVISAO'].includes(c.tipo)&&active(c)),'Já existe orçamento em aberto.');check(!done(db,v.id,'PREPARACAO'),'Preparação já concluída; registre uma divergência.');
 const op=opportunity(db,v.id)?.id;if(op&&opDone(db,v.id,op,'CONTRATO')){check(p.p_confirmar_contrato,'Confirme a revisão de custo com contrato concluído.');db.requireRole(['gerente_comercial']);}
 const c=ticket(db,v.id,'ORCAMENTO_REVISAO',p.p_descricao,op);
 const n=insert(db,'orcamentos',{chamado_id:c.id,veiculo_id:v.id,versao:o.versao+1,situacao_versao:'EM_REVISAO',orcamento_anterior_id:o.id,motivo_revisao:p.p_motivo,descricao_motivo:p.p_descricao,solicitado_por_id:db.profile.id,solicitado_em:now(),data_orcamento:today()});
 for(const i of where(db,'orcamento_itens','orcamento_id',o.id))insert(db,'orcamento_itens',{orcamento_id:n.id,tipo_servico:i.tipo_servico,classificacao_custo:i.classificacao_custo,valor:i.valor,observacao:i.observacao});
 audit(db,'orcamento',n.id,'solicitacao_revisao','motivo_revisao',null,p.p_descricao);return c.id;
}
export function ensureOpportunity(db,p){
 db.requireRole(sellers);byId(db,'veiculos',p.p_veiculo);const client=byId(db,'clientes',p.p_cliente);check(canRead(db,'clientes',client),'Cliente fora da sua carteira.');let op=opportunity(db,p.p_veiculo);
 if(op){check(!op.cliente_id||op.cliente_id===client.id,'O veículo já tem oportunidade com outro cliente.');if(!op.cliente_id)update(db,'oportunidades',op,{cliente_id:client.id});return op.id;}
 op=insert(db,'oportunidades',{codigo:code(db,'OP'),cliente_id:client.id,cliente_nome:client.nome,cliente_documento:client.documento,tipo_cliente:client.tipo_cliente||'PJ',responsavel_comercial_id:db.profile.id,criado_por:db.profile.id});
 insert(db,'oportunidade_veiculos',{oportunidade_id:op.id,veiculo_id:p.p_veiculo});audit(db,'oportunidade',op.id,'oportunidade_criada','codigo',null,op.codigo);return op.id;
}
export function propose(db,p){
 db.requireRole(sellers);check(Number(p.p_valor)>0,'Informe um valor proposto válido.');const v=byId(db,'veiculos',p.p_veiculo),o=quote(db,v.id);check(o,'É necessário orçamento concluído pela Manutenção.');
 check(!db.all('aprovacoes').some(a=>a.veiculo_id===v.id&&a.decisao==='PENDENTE'&&!a.invalidada_em),'Existe uma aprovação pendente.');
 const suggested=Number(v.preco_ata||0)+Number(v.custo_preparacao_orcado||0),value=round(p.p_valor),discount=suggested>0?round((suggested-value)/suggested*100):0;
 const nivel=db.profile.perfil==='comercial'?'COMERCIAL':db.profile.perfil==='gerente_comercial'?'GERENTE_COMERCIAL':'DIRETORIA',limit=Number(one(db,'config_alcadas','nivel',nivel)?.desconto_maximo_percentual||0);
 let pending=null,level=null;
 if(discount>limit){check(p.p_justificativa?.trim(),'Justificativa obrigatória para aprovação.');level=discount<=Number(one(db,'config_alcadas','nivel','GERENTE_COMERCIAL')?.desconto_maximo_percentual??12)?'GERENTE':'DIRETORIA';
  pending=insert(db,'aprovacoes',{veiculo_id:v.id,nivel:level,justificativa:p.p_justificativa,solicitante_id:db.profile.id,cliente_nome:p.p_cliente||null,preco_ata:v.preco_ata||0,custo_preparacao:v.custo_preparacao_orcado||0,preco_sugerido:suggested,valor_proposto:value,desconto_percentual:discount,margem_valor:round(value-suggested),margem_percentual:round((value-suggested)/value*100),orcamento_id:o.id});
  notifyRoles(db,[level==='GERENTE'?'gerente_comercial':'diretoria','administrador'],'APROVACAO_PENDENTE','Aprovação de desconto solicitada',v.placa+' — '+discount+'%','aprovacao',pending.id,'/aprovacoes',db.profile.id);
 }
 update(db,'veiculos',v,{valor_de_venda:value,desconto_pct:discount,preco_sugerido_venda:suggested,preco_orcamento_id:o.id,status_veiculo:pending?'AGUARDANDO_APROVACAO':'EM_NEGOCIACAO'});
 audit(db,'veiculo',v.id,pending?'solicitacao_aprovacao':'proposta','valor_de_venda',null,value);return {aprovacao_necessaria:!!pending,aprovacao_id:pending?.id,nivel:level,desconto:discount,limite:limit};
}
export function decide(db,p){
 check(['APROVADO','REPROVADO'].includes(p.p_decisao),'Decisão inválida.');check(p.p_comentario?.trim(),'Comentário obrigatório.');const a=byId(db,'aprovacoes',p.p_aprovacao);
 db.requireRole(a.nivel==='GERENTE'?['gerente_comercial','diretoria']:['diretoria']);check(a.decisao==='PENDENTE'&&!a.invalidada_em,'Aprovação já decidida ou invalidada.');
 update(db,'aprovacoes',a,{decisao:p.p_decisao,aprovador_id:db.profile.id,decidido_em:now(),comentario_decisao:p.p_comentario});if(a.veiculo_id)state(db,a.veiculo_id,'EM_NEGOCIACAO');
 audit(db,'aprovacao',a.id,'decisao','decisao','PENDENTE',p.p_decisao);notify(db,a.solicitante_id,'APROVACAO_DECIDIDA','Solicitação '+p.p_decisao.toLowerCase(),p.p_comentario,'aprovacao',a.id,'/analise-preco/'+a.veiculo_id);return null;
}

export function openArea(db,p){
 db.requireRole(sellers);check(['DOCUMENTACAO','MULTAS_DEBITOS','FINANCEIRO','PREPARACAO','CONTRATO','NOTA_FISCAL','ENTREGA'].includes(p.p_tipo),'Tipo de acionamento inválido.');const v=byId(db,'veiculos',p.p_veiculo),type=p.p_tipo,op=opportunity(db,v.id),opid=op?.id;
 if(['DOCUMENTACAO','MULTAS_DEBITOS','FINANCEIRO'].includes(type))check(priceApproved(db,v.id),'Defina o preço e aguarde a aprovação do desconto.');
 if(['DOCUMENTACAO','MULTAS_DEBITOS'].includes(type))check(db.all('anexos').some(a=>a.entidade_tipo==='veiculo'&&a.entidade_id===v.id&&a.origem==='DOCUMENTO_VEICULO'),'Anexe o documento do veículo (CRLV) antes de acionar esta área.');
 if(type==='CONTRATO'){check(op&&(op.cliente_id||op.cliente_nome)&&totalPrice(db,opid,v.id)>0,'Defina cliente e valor na análise de preço.');check(hasPayment(db,opid,v.id),'Contrato aguarda confirmação do sinal ou quitação pelo Financeiro.');}
 const same=db.all('chamados').find(c=>c.tipo===type&&active(c)&&(['CONTRATO','FINANCEIRO'].includes(type)&&opid?c.oportunidade_id===opid:c.veiculo_id===v.id));if(same)return same.id;
 if(type==='PREPARACAO'){check(quote(db,v.id),'Preparação exige orçamento concluído.');check(hasPayment(db,opid,v.id),'Preparação aguarda confirmação do sinal ou quitação.');}
 if(type==='NOTA_FISCAL'){
  const missing=['DOCUMENTACAO','MULTAS_DEBITOS','PREPARACAO','RETIRADA_EMBARCADOS'].filter(t=>!done(db,v.id,t));
  if(!hasSettlement(db,opid,v.id))missing.push('quitação integral');if(!opDone(db,v.id,opid,'CONTRATO'))missing.push('contrato concluído');check(!missing.length,'Nota fiscal bloqueada — falta: '+missing.join(', '));gate(db,v.id);
 }
 if(type==='ENTREGA')check(done(db,v.id,'NOTA_FISCAL'),'Emita a nota fiscal antes da entrega.');
 const c=ticket(db,v.id,type,p.p_observacoes,opid);
 if(type==='MULTAS_DEBITOS')insert(db,'chamado_multas_info',{chamado_id:c.id});
 if(type==='NOTA_FISCAL')insert(db,'chamado_nf_info',{chamado_id:c.id,veiculo_id:v.id,valor_nf:db.all('oportunidade_veiculos').find(r=>r.veiculo_id===v.id&&(!opid||r.oportunidade_id===opid))?.valor_individual||v.valor_de_venda||null});
 if(type==='ENTREGA'){insert(db,'chamado_entrega_info',{chamado_id:c.id,veiculo_id:v.id});deliveryChecklist(db,{p_chamado:c.id});}
 if(type==='CONTRATO'){
  insert(db,'chamado_contrato_info',{chamado_id:c.id,oportunidade_id:opid,quantidade_veiculos:Math.max(opVehicles(db,opid,v.id).length,1),valor_total:totalPrice(db,opid,v.id)});
  const docs=op.tipo_cliente==='PJ'?['Contrato social ou última alteração','Cartão CNPJ','RG e CPF do representante legal','Procuração (quando aplicável)','Comprovante de endereço']:['RG e CPF','Comprovante de endereço','Comprovante de estado civil'];docs.forEach((d,i)=>insert(db,'contrato_docs_itens',{chamado_id:c.id,documento:d,aplicavel_a:op.tipo_cliente==='PJ'?'PJ':'PF',ordem:i+1}));
 }
 if(type==='PREPARACAO'){
  insert(db,'chamado_preparacao_info',{chamado_id:c.id,data_inicio:today()});const o=quote(db,v.id);where(db,'orcamento_itens','orcamento_id',o.id).filter(i=>i.classificacao_custo==='CUSTO_MANUTENCAO').forEach((i,n)=>insert(db,'preparacao_itens',{chamado_id:c.id,laudo_item_id:i.id,titulo:i.tipo_servico,servico:i.tipo_servico,custo_estimado:i.valor||0,observacao:i.observacao,ordem:n+1}));
 }
 return c.id;
}
export function completeArea(db,p){
 const c=requireTicket(db,p.p_chamado),v=c.veiculo_id,op=c.oportunidade_id||opportunity(db,v)?.id;
 check(!['ENTREGA','ENTREGA_POSVENDA','ORCAMENTO','ORCAMENTO_REVISAO','RETIRADA_EMBARCADOS'].includes(c.tipo),'Use a conclusão específica deste chamado.');
 if(c.tipo==='DOCUMENTACAO'){const items=where(db,'documentacao_itens','chamado_id',c.id);check(items.length,'Inclua ao menos um item no checklist.');check(items.every(i=>i.status==='CONCLUIDO'),'Existem itens de documentação pendentes.');}
 if(c.tipo==='MULTAS_DEBITOS'){check(!one(db,'chamado_multas_info','chamado_id',c.id)?.bloqueio_impeditivo,'Regularize o bloqueio impeditivo.');check(where(db,'debitos_itens','chamado_id',c.id).every(i=>i.status==='CONCLUIDO'),'Existem débitos pendentes.');}
 if(c.tipo==='FINANCEIRO')check(hasSettlement(db,op,v)&&sum(receipts(db,op,v),'valor')>=totalPrice(db,op,v),'Registre a quitação integral antes de concluir.');
 if(c.tipo==='CONTRATO'){const i=one(db,'chamado_contrato_info','chamado_id',c.id);check(i&&i.assinatura_vendedora_em&&i.assinatura_compradora_em&&i.contrato_assinado_url,'Informe assinaturas de ambas as partes e anexe o contrato assinado.');check(where(db,'contrato_docs_itens','chamado_id',c.id).every(r=>r.aplicavel_a==='NAO_APLICAVEL'||r.status==='CONCLUIDO'),'Documentos do cliente pendentes.');}
 if(c.tipo==='NOTA_FISCAL'){const i=one(db,'chamado_nf_info','chamado_id',c.id);check(i&&i.data_entrega_agendada&&i.hora_entrega_agendada&&i.local_entrega&&i.recebedor_nome&&i.recebedor_cpf,'Complete o agendamento de entrega.');check(i.numero_nf&&i.serie_nf&&i.arquivo_nf_url&&i.data_emissao_nf===i.data_entrega_agendada,'Complete a nota fiscal emitida na data da entrega.');}
 if(c.tipo==='PREPARACAO'){
  const items=where(db,'preparacao_itens','chamado_id',c.id),i=one(db,'chamado_preparacao_info','chamado_id',c.id);check(items.length,'A preparação não possui itens.');check(i?.data_prevista_entrega,'Informe a data prevista de entrega.');
  check(items.every(x=>x.executado&&x.custo_realizado!=null),'Existem itens sem execução ou custo realizado.');check(items.every(x=>db.all('anexos').some(a=>a.entidade_tipo==='preparacao_item'&&a.entidade_id===x.id&&a.tipo==='FOTO')),'Anexe evidência fotográfica de cada serviço executado.');
  update(db,'veiculos',byId(db,'veiculos',v),{custo_preparacao_realizado:sum(items,'custo_realizado')});update(db,'chamado_preparacao_info',i,{data_conclusao_real:today()});
 }
 finish(db,c,p.p_comentario);
 if(c.tipo==='FINANCEIRO'&&op)update(db,'oportunidades',byId(db,'oportunidades',op),{status_oportunidade:'EM_EXECUCAO'});
 if(c.tipo==='NOTA_FISCAL'){state(db,v,'ENTREGA_AGENDADA');return null;}
 if(c.tipo==='CONTRATO'&&op)for(const id of opVehicles(db,op,v)){if(!['EM_CONTRATACAO','PRONTO_PARA_ENTREGA','ENTREGA_AGENDADA','ENTREGUE','CANCELADO'].includes(byId(db,'veiculos',id).status_veiculo))state(db,id,'EM_CONTRATACAO');gate(db,id);}else gate(db,v);return null;
}
export function confirmReceipt(db,p){
 db.requireRole(['financeiro']);const c=requireTicket(db,p.p_chamado,'FINANCEIRO'),v=c.veiculo_id,op=c.oportunidade_id||opportunity(db,v)?.id;
 check(['SINAL','QUITACAO'].includes(p.p_tipo)&&Number(p.p_valor)>0,'Informe tipo e valor do recebimento.');check(!hasSettlement(db,op,v),'Quitação já registrada para esta oportunidade.');
 if(p.p_tipo==='QUITACAO'){check(p.p_comprovante?.trim(),'Comprovante obrigatório para quitação.');check(receipts(db,op,v).some(r=>r.tipo==='SINAL')||Number(p.p_valor)>=totalPrice(db,op,v)&&totalPrice(db,op,v)>0,'Registre o sinal ou informe o valor total à vista.');}
 const r=insert(db,'recebimentos',{chamado_id:c.id,veiculo_id:v,oportunidade_id:op||null,tipo:p.p_tipo,valor:round(p.p_valor),data_recebimento:p.p_data||today(),comprovante_url:p.p_comprovante||null,forma_recebimento:p.p_forma||null,observacao:p.p_forma||null,registrado_por:db.profile.id});
 update(db,'chamados',c,{status:c.status==='ABERTO'?'EM_ANDAMENTO':c.status,responsavel_id:c.responsavel_id||db.profile.id});audit(db,'chamado',c.id,'recebimento',p.p_tipo,null,p.p_valor);for(const id of opVehicles(db,op,v))gate(db,id);return r.id;
}
export function completeEquipment(db,p){
 const c=requireTicket(db,p.p_chamado,'RETIRADA_EMBARCADOS'),i=one(db,'chamado_embarcados_info','chamado_id',c.id);check(i?.data_retirada&&i.responsavel_tecnico_id,'Informe data e responsável técnico.');
 const items=where(db,'embarcado_itens','chamado_id',c.id);
 if(i.sem_equipamento_embarcado)check(i.justificativa_sem_equipamento?.trim(),'Justifique a ausência de equipamentos.');
 else{check(items.length,'Liste os equipamentos.');for(const r of items)if(r.retirado){check(r.identificacao?.trim()&&r.destino,'Informe identificação e destino de cada equipamento retirado.');check(where(db,'embarcado_item_anexos','embarcado_item_id',r.id).length,'Anexe foto de cada equipamento retirado.');}else check(r.justificativa_nao_retirado?.trim(),'Justifique cada equipamento não retirado.');}
 finish(db,c,p.p_comentario);gate(db,c.veiculo_id);return null;
}
export function setDeliveryDate(db,p){
 const c=requireTicket(db,p.p_chamado,'PREPARACAO');check(p.p_data,'Informe a data prevista.');const old=one(db,'chamado_preparacao_info','chamado_id',c.id),before=old?.data_prevista_entrega;
 if(before&&before!==p.p_data)check(p.p_motivo?.trim(),'Informe o motivo da alteração.');
 upsert(db,'chamado_preparacao_info',{chamado_id:c.id,data_prevista_entrega:p.p_data},['chamado_id']);if(before!==p.p_data){if(before)insert(db,'prep_data_prevista_historico',{chamado_id:c.id,data_anterior:before,data_nova:p.p_data,motivo:p.p_motivo,autor_id:db.profile.id});audit(db,'chamado',c.id,'data_prevista_entrega','data_prevista_entrega',before,p.p_data);notifyRoles(db,sellers,'PREVISAO_ENTREGA','Previsão de entrega atualizada',c.codigo+' — '+p.p_data,'chamado',c.id,'/chamados/'+c.id,db.profile.id);}return null;
}
export function scheduleInvoice(db,p){
 const c=requireTicket(db,p.p_chamado,'NOTA_FISCAL'),i=one(db,'chamado_nf_info','chamado_id',c.id);check(i,'Dados fiscais ausentes.');check(!i.numero_nf&&!i.arquivo_nf_url,'A nota já foi emitida para esta data.');
 check(p.p_data&&p.p_hora&&p.p_local?.trim()&&p.p_recebedor_nome?.trim()&&p.p_recebedor_cpf?.trim()&&p.p_confirmacao?.trim(),'Preencha data, hora, local, recebedor, CPF e confirmação do cliente.');
 if(i.data_entrega_agendada)check(p.p_motivo?.trim(),'Informe o motivo do reagendamento.');
 const before=i.data_entrega_agendada;update(db,'chamado_nf_info',i,{data_entrega_agendada:p.p_data,hora_entrega_agendada:p.p_hora,local_entrega:p.p_local,recebedor_nome:p.p_recebedor_nome,recebedor_cpf:p.p_recebedor_cpf,confirmacao_cliente:p.p_confirmacao});state(db,c.veiculo_id,'ENTREGA_AGENDADA');audit(db,'chamado',c.id,before?'reagendamento_entrega':'agendamento_entrega','data_entrega_agendada',before,p.p_data);notifyRoles(db,['manutencao'],'ENTREGA_AGENDADA','Entrega agendada',c.codigo+' — '+p.p_data+' '+p.p_hora,'chamado',c.id,'/chamados/'+c.id,db.profile.id);return null;
}
export function registerInvoice(db,p){
 const c=requireTicket(db,p.p_chamado,'NOTA_FISCAL'),i=one(db,'chamado_nf_info','chamado_id',c.id);check(i?.data_entrega_agendada===today(),'A nota deve ser emitida na data agendada da entrega.');check(p.p_numero?.trim()&&p.p_serie?.trim()&&p.p_arquivo?.trim(),'Informe número, série e arquivo da nota fiscal.');
 update(db,'chamado_nf_info',i,{numero_nf:p.p_numero,serie_nf:p.p_serie,arquivo_nf_url:p.p_arquivo,data_emissao_nf:today()});completeArea(db,p);return openArea(db,{p_veiculo:c.veiculo_id,p_tipo:'ENTREGA',p_observacoes:'Aberto automaticamente após a emissão da nota fiscal.'});
}
export function deliveryChecklist(db,p){
 const c=requireTicket(db,p.p_chamado,'ENTREGA'),v=byId(db,'veiculos',c.veiculo_id);remove(db,'entrega_checklist_itens',where(db,'entrega_checklist_itens','chamado_id',c.id));let order=0;
 const add=(origem,descricao)=>insert(db,'entrega_checklist_itens',{chamado_id:c.id,origem,descricao,ordem:++order});
 const prepIds=db.all('chamados').filter(r=>r.veiculo_id===v.id&&r.tipo==='PREPARACAO').map(r=>r.id);
 for(const i of db.all('preparacao_itens').filter(r=>prepIds.includes(r.chamado_id)&&r.executado).sort((a,b)=>a.ordem-b.ordem))add('PREPARACAO',i.titulo||i.servico||'Serviço executado');
 for(const a of String(v.acessorios||'').split(/[;,/\n]/).map(s=>s.trim()).filter(Boolean))add('ACESSORIO',a);
 add('DOCUMENTACAO','Documentos de transferência entregues');add('DEBITOS','Sem débitos, multas ou bloqueios pendentes');
 const nf=where(db,'chamado_nf_info','veiculo_id',v.id).filter(n=>n.numero_nf).sort((a,b)=>String(b.data_emissao_nf).localeCompare(String(a.data_emissao_nf)))[0];add('FISCAL','Nota fiscal nº '+(nf?.numero_nf||'—')+' emitida em '+(nf?.data_emissao_nf||'—'));return order;
}
export function registerDelivery(db,p){
 const c=requireTicket(db,p.p_chamado,'ENTREGA'),items=where(db,'entrega_checklist_itens','chamado_id',c.id),v=c.veiculo_id,op=c.oportunidade_id||opportunity(db,v)?.id;
 check(items.length&&items.every(i=>i.conferido||i.divergencia?.trim()),'Confira todos os itens ou registre suas divergências.');check(p.p_recebedor_nome?.trim()&&p.p_recebedor_cpf?.trim(),'Informe nome e CPF do recebedor.');check(p.p_aceite===true,'A entrega exige o aceite do comprador.');
 const i=one(db,'chamado_entrega_info','chamado_id',c.id);upsert(db,'chamado_entrega_info',{chamado_id:c.id,veiculo_id:v,recebedor_nome:p.p_recebedor_nome,recebedor_cpf:p.p_recebedor_cpf,km_entrega:p.p_km||i?.km_entrega||null,data_entrega:i?.data_entrega||today(),hora_entrega:i?.hora_entrega||Utilities.formatDate(new Date(),'America/Sao_Paulo','HH:mm:ss'),aceite_comprador:true,aceite_em:now()},['chamado_id']);finish(db,c);state(db,v,'ENTREGUE');openTransfer(db,{p_veiculo:v,p_data:today()});
 if(op)update(db,'oportunidades',byId(db,'oportunidades',op),{status_oportunidade:opVehicles(db,op,v).some(id=>byId(db,'veiculos',id).status_veiculo!=='ENTREGUE')?'ENTREGA_PARCIAL':'CONCLUIDA'});
 const divergences=items.filter(i=>i.divergencia?.trim());if(divergences.length)notifyRoles(db,[...sellers,'manutencao'],'entrega_divergencia','Entrega concluída com divergências',divergences.map(i=>i.descricao+': '+i.divergencia).join('; '),'chamado',c.id,'/chamados/'+c.id);return null;
}
export function openTransfer(db,p){
 db.requireRole(sellers);const existing=db.all('chamados').find(c=>c.veiculo_id===p.p_veiculo&&c.tipo==='ENTREGA_POSVENDA'&&c.status!=='CANCELADO');if(existing)return existing.id;
 const op=opportunity(db,p.p_veiculo),date=p.p_data||today(),limit=addDays(date,30),c=ticket(db,p.p_veiculo,'ENTREGA_POSVENDA','Acompanhamento da transferência de propriedade — prazo de 30 dias.',op?.id);
 insert(db,'chamado_transferencia_info',{chamado_id:c.id,veiculo_id:p.p_veiculo,oportunidade_id:op?.id||null,data_entrega:date,prazo_limite:limit,responsavel_transferencia:op?.cliente_nome||null});
 for(const [marco,days,destinatarios]of [['D-15',-15,'Comercial, Gerência comercial'],['D-5',-5,'Comercial, Gerência comercial'],['D+1',1,'Gerência comercial, Diretoria'],['D+30',30,'Gerência comercial, Diretoria']])insert(db,'transferencia_alertas',{chamado_id:c.id,marco,data_prevista:addDays(limit,days),destinatarios});
 return c.id;
}
export function completeTransfer(db,p){
 const c=requireTicket(db,p.p_chamado,'ENTREGA_POSVENDA'),i=one(db,'chamado_transferencia_info','chamado_id',c.id);check(p.p_data,'Informe a data da transferência.');check(p.p_evidencia||i?.evidencia_url,'Anexe a consulta do DETRAN ou comprovante.');
 update(db,'chamado_transferencia_info',i,{situacao:'TRANSFERIDO',data_transferencia:p.p_data,evidencia_url:p.p_evidencia||i.evidencia_url,nps_enviado_em:i.nps_enviado_em||today()});finish(db,c);audit(db,'veiculo',c.veiculo_id,'transferencia_concluida','data_transferencia',null,p.p_data);return null;
}
export function alerts(db){
 let total=0;for(const a of db.all('transferencia_alertas').filter(r=>!r.enviado_em&&r.data_prevista<=today())){
  const i=one(db,'chamado_transferencia_info','chamado_id',a.chamado_id);if(!i||i.situacao==='TRANSFERIDO')continue;
  let rr=sellers,title='Transferência pendente';if(a.marco==='D+1'){rr=['gerente_comercial','diretoria'];title='Transferência em atraso';if(i.situacao!=='TRATATIVA_JURIDICA')update(db,'chamado_transferencia_info',i,{situacao:'EM_ATRASO'});}if(a.marco==='D+30'){rr=['gerente_comercial','diretoria','administrador'];title='Pendência jurídica de transferência';update(db,'chamado_transferencia_info',i,{situacao:'TRATATIVA_JURIDICA'});}
  notifyRoles(db,rr,'transferencia_prazo',title,'Prazo até '+i.prazo_limite,'chamado',a.chamado_id,'/chamados/'+a.chamado_id);update(db,'transferencia_alertas',a,{enviado_em:now()});total++;
 }return total;
}
export function slaAlerts(db){let n=0;for(const c of db.all('chamados').filter(c=>active(c)&&c.prazo_sla&&c.prazo_sla<now())){const ids=new Set([...db.all('profiles').filter(p=>p.ativo&&(areas[c.tipo]||[]).includes(p.perfil)).map(p=>p.id),c.responsavel_id,c.solicitante_id].filter(Boolean));for(const id of ids)if(!db.all('notificacoes').some(n=>n.destinatario_id===id&&n.entidade_id===c.id&&n.tipo==='SLA_VENCIDO')){notify(db,id,'SLA_VENCIDO','Prazo vencido — '+c.codigo,c.tipo,'chamado',c.id,'/chamados/'+c.id);n++;}}return n;}

export function rpc(db,name,p={}){
 const handlers={solicitar_orcamento:requestQuote,abrir_orcamento:openQuote,salvar_rascunho_orcamento:saveDraft,concluir_orcamento:completeQuote,solicitar_revisao_orcamento:requestRevision,concluir_revisao_orcamento:(d,x)=>completeQuote(d,x,true),garantir_oportunidade:ensureOpportunity,propor_valor_venda:propose,decidir_aprovacao:decide,abrir_chamado_area:openArea,concluir_chamado_area:completeArea,confirmar_recebimento:confirmReceipt,concluir_retirada_embarcados:completeEquipment,definir_data_prevista_entrega:setDeliveryDate,agendar_entrega_nf:scheduleInvoice,registrar_nota_fiscal:registerInvoice,gerar_checklist_entrega:deliveryChecklist,registrar_entrega:registerDelivery,abrir_transferencia_pos_entrega:openTransfer,concluir_transferencia:completeTransfer,processar_alertas_transferencia:alerts,notificar_chamados_vencidos:slaAlerts};
 if(handlers[name])return handlers[name](db,p);
 if(name==='iniciar_negociacao'){
  db.requireRole(sellers);check(Array.isArray(p.p_veiculos)&&p.p_veiculos.length,'Selecione veículos.');let op;
  for(const id of p.p_veiculos){const v=byId(db,'veiculos',id);check(['DISPONIVEL','EM_NEGOCIACAO'].includes(v.status_veiculo),'Veículo indisponível.');op=ensureOpportunity(db,{p_veiculo:id,p_cliente:p.p_cliente});state(db,id,'EM_NEGOCIACAO');}
  if(p.p_prazo_entrega)update(db,'oportunidades',byId(db,'oportunidades',op),{prazo_entrega_prometido:p.p_prazo_entrega});return op;
 }
 if(name==='auditar'){audit(db,p._ent_tipo,p._ent_id,p._acao,p._campo,p._antes,p._depois);return null;}
 if(name==='meu_telefone')return db.profile.telefone;
 if(name==='tem_perfil')return (p._perfis||p.perfis||[]).includes(db.profile.perfil);
 if(name==='perfil_atual')return db.profile.perfil;
 if(name==='preco_aprovado')return priceApproved(db,p._veiculo||p.p_veiculo);
 if(name==='tem_orcamento_concluido')return !!quote(db,p._veiculo||p.p_veiculo);
 if(name==='avaliar_gate_liberacao')return gate(db,p.p_veiculo);
 if(name==='oportunidade_do_veiculo')return opportunity(db,p._veiculo||p.p_veiculo)?.id||null;
 if(name==='aplicar_uf_veiculos'){db.requireRole([]);let n=0;for(const v of db.all('veiculos'))if(!v.uf){const u=db.all('unidades_operacionais').find(u=>String(u.nome).toLowerCase()===String(v.filial||v.empresa||'').toLowerCase());if(u?.uf){update(db,'veiculos',v,{uf:u.uf});n++;}}return n;}
 if(name==='distancia_entrega'){
  const o=String(p.p_uf_origem||'').toUpperCase(),d=String(p.p_uf_destino||'').toUpperCase();if(!o||!d)return [];
  const override=db.all('distancias_override').find(r=>r.uf_origem===o&&r.uf_destino===d);if(override)return[{km:Math.round(override.km_rodoviario),origem_dado:'informado'}];if(o===d)return[{km:0,origem_dado:'mesma UF'}];
  const a=one(db,'capitais','uf',o),b=one(db,'capitais','uf',d),factor=Number(db.all('config_logistica')[0]?.fator_rodoviario);if(!a||!b||!factor)return[{km:null,origem_dado:'sem coordenada ou fator rodoviário'}];const rad=x=>x*Math.PI/180,dist=6371*2*Math.asin(Math.sqrt(Math.sin(rad(b.latitude-a.latitude)/2)**2+Math.cos(rad(a.latitude))*Math.cos(rad(b.latitude))*Math.sin(rad(b.longitude-a.longitude)/2)**2));return[{km:Math.round(dist*factor),origem_dado:'estimado'}];
 }
 if(name==='registrar_entrega_nao_realizada'){db.requireRole(sellers);check(p.p_motivo?.trim(),'Informe o motivo.');const c=byId(db,'chamados',p.p_chamado);if(!['ENTREGUE','CANCELADO'].includes(byId(db,'veiculos',c.veiculo_id).status_veiculo))state(db,c.veiculo_id,'PRONTO_PARA_ENTREGA');comment(db,c.id,'Entrega não realizada — '+p.p_motivo);audit(db,'chamado',c.id,'entrega_nao_realizada','motivo',null,p.p_motivo);return null;}
 fail('Operação desconhecida: '+name);
}
