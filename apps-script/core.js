import MODEL from './model.json';
import STRUCTURE from './schema.json';

export const model = MODEL;
export const structure = STRUCTURE;
export const roles = ['administrador','comercial','gerente_comercial','diretoria','manutencao','documentacao','multas_debitos','financeiro','consulta'];
export const areas = {ORCAMENTO:['manutencao'],ORCAMENTO_REVISAO:['manutencao'],PREPARACAO:['manutencao'],RETIRADA_EMBARCADOS:['manutencao'],DOCUMENTACAO:['documentacao'],MULTAS_DEBITOS:['multas_debitos'],FINANCEIRO:['financeiro'],CONTRATO:['comercial','gerente_comercial'],NOTA_FISCAL:['comercial','gerente_comercial'],ENTREGA:['comercial','gerente_comercial'],ENTREGA_POSVENDA:['comercial','gerente_comercial']};
export const commercial = ['comercial','gerente_comercial','diretoria','administrador'];
export const financialFields = ['preco_ata','custo_preparacao_orcado','custo_preparacao_realizado','preco_sugerido_venda','deposito_em_conta','valor_a_receber','valor_de_venda','desconto_pct','custo_comercial_orcado','custo_manutencao_orcado'];
export const fail = message => {throw new Error(message);};
export const check = (value,message) => {if(!value) fail(message);};
export const now = () => new Date().toISOString();
export const today = () => Utilities.formatDate(new Date(),'America/Sao_Paulo','yyyy-MM-dd');
export const uuid = () => Utilities.getUuid();
export const clone = value => JSON.parse(JSON.stringify(value));
export const round = x => Math.round((Number(x)+Number.EPSILON)*100)/100;
export const sum = (rows,key) => round(rows.reduce((s,r)=>s+Number(r[key]||0),0));
export const addDays = (date,n) => new Date(new Date(date+'T12:00:00Z').getTime()+n*86400000).toISOString().slice(0,10);
export const sha = value => Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,String(value),Utilities.Charset.UTF_8).map(b=>(b+256).toString(16).slice(-2)).join('');
export const active = c => !['CONCLUIDO','CANCELADO'].includes(c.status);
export function defaultValue(expr){
 if(!expr) return null;
 if(/^CAST\(/i.test(expr))return defaultValue(expr.slice(5).replace(/ AS [\s\S]*\)$/i,''));
 if(/gen_random_uuid|uuid_generate/.test(expr)) return uuid();
 if(/auth.uid/.test(expr)) return null;
 if(/now\(|CURRENT_TIMESTAMP/i.test(expr)) return now();
 if(/CURRENT_DATE/i.test(expr)) return today();
 if(/^(true|false)$/i.test(expr)) return expr.toLowerCase()==='true';
 if(/^[-+]?\d+(\.\d+)?$/.test(expr)) return Number(expr);
 if(/^'/.test(expr)){const s=/^'((?:[^']|'')*)'/.exec(expr)?.[1]?.replace(/''/g,"'");if(/json/.test(expr)) return JSON.parse(s); if(/\[\]/.test(expr))return s==='{}'?[]:s;return s;}
 return null;
}
export function normalize(table,input,insert=false){
 check(model[table], 'Tabela desconhecida.');
 const out={};
 for(const [k,v] of Object.entries(input||{})){
  check(Object.prototype.hasOwnProperty.call(model[table],k),'Coluna desconhecida: '+table+'.'+k);
  check(!['__proto__','constructor','prototype'].includes(k),'Coluna inválida.');
  const def=model[table][k];
  if(v===undefined)continue;
  let value=v;
  if(value!=null){
   if(/^(numeric|decimal|integer|int|bigint|smallint|real|double)/.test(def.type)){value=Number(value);check(Number.isFinite(value),'Valor numérico inválido: '+k);}
   if(def.type==='boolean')check(typeof value==='boolean','Informe verdadeiro ou falso em '+k);
   if(def.enum)check(def.enum.includes(value),'Valor inválido para '+k);
   if(/uuid/.test(def.type))check(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value),'Identificador inválido: '+k);
   if(typeof value==='string')check(value.length<=45000,'Texto excede o tamanho permitido: '+k);
  }
  out[k]=value;
 }
 if(insert)for(const [k,d]of Object.entries(model[table]))if(!(k in out))out[k]=defaultValue(d.default);
 return out;
}

export class Database{
 constructor(options={}){this.tables={};this.dirty=new Set();this.profile=null;this.internal=false;this.readCache=!!options.readCache;}
 properties(){return this.config??=PropertiesService.getScriptProperties().getProperties();}
 cacheKey(table){const p=this.properties(),versions=JSON.parse(p.RB_TABLE_VERSIONS||'{}');return 'rb-table-v1:'+String(p.RB_RUNTIME_SHA256||'').slice(0,16)+':'+table+':'+(versions[table]||'0');}
 cache(){try{return typeof CacheService==='undefined'?null:CacheService.getUserCache();}catch{return null;}}
 cacheTable(table,rows){try{const text=JSON.stringify(rows);if(text.length<24000)this.cache()?.put(this.cacheKey(table),text,30);}catch{/* Cache is optional; Sheets is authoritative. */}}
 static invalidate(tables){
  const p=PropertiesService.getScriptProperties(),versions=JSON.parse(p.getProperty('RB_TABLE_VERSIONS')||'{}'),revision=uuid();
  for(const t of tables)versions[t]=revision;
  p.setProperties({RB_DATA_REV:revision,RB_TABLE_VERSIONS:JSON.stringify(versions)},false);
 }
 sheet(table){
  const entry=Object.entries(structure.modules).find(([,m])=>m.tabelas.includes(table));
  check(entry,'Tabela não registrada: '+table);
  const id=this.properties()['RB_DB_'+entry[0]];
  check(id,'Banco não configurado: '+entry[0]);
  this.books??={};this.books[id]??=SpreadsheetApp.openById(id);
  const sheet=this.books[id].getSheetByName(table);check(sheet,'Aba ausente: '+table);return sheet;
 }
 all(table){
  if(!this.tables[table]){
   if(this.readCache&&table!=='profiles')try{const hit=this.cache()?.get(this.cacheKey(table));if(hit){this.tables[table]=JSON.parse(hit);return this.tables[table];}}catch{/* A miss or eviction simply rereads Sheets. */}
   const sh=this.sheet(table),cols=Object.keys(model[table]),values=sh.getDataRange().getValues();
   check(values[0]?.length>=cols.length&&cols.every((v,i)=>values[0][i]===v),'Cabeçalho incompatível: '+table);
   this.tables[table]=values.slice(1).filter(row=>row.some(v=>v!==''))
    .map(row=>Object.fromEntries(cols.map((k,i)=>{
     const d=model[table][k];let v=row[i];
     if(v==='')v=null;
     if(v instanceof Date)v=/^date$/.test(d.type)?Utilities.formatDate(v,'America/Sao_Paulo','yyyy-MM-dd'):v.toISOString();
     if(v!=null&&/json/.test(d.type)&&typeof v==='string')try{v=JSON.parse(v);}catch{fail('JSON inválido em '+table+'.'+k);}
     if(v!=null&&/\[\]$/.test(d.type)&&typeof v==='string')try{v=JSON.parse(v);}catch{v=[];}
     if(v!=null&&/^(numeric|decimal|integer|int|bigint|smallint)/.test(d.type))v=Number(v);
     if(v!=null&&d.type==='boolean'&&typeof v!=='boolean')v=String(v).toLowerCase()==='true';
     return[k,v];
    })));
   if(this.readCache&&table!=='profiles')this.cacheTable(table,this.tables[table]);
  }
  return this.tables[table];
 }
 find(t,id,key='id'){return this.all(t).find(r=>r[key]===id)||null;}
 need(t,id,key='id'){return this.find(t,id,key)||fail('Registro não encontrado em '+t+'.');}
 where(t,key,id){return this.all(t).filter(r=>r[key]===id);}
 insert(t,data){
  const row=normalize(t,data,true);this.validate(t,row,null);
  this.all(t).push(row);this.dirty.add(t);this.event?.(t,null,row);return row;
 }
 update(t,id,patch,key='id'){
  const row=this.need(t,id,key),old=clone(row),n=normalize(t,patch);
  const next={...row,...n};
  for(const k of ['updated_at','atualizado_em'])if(k in model[t])next[k]=now();
  this.validate(t,next,row);Object.assign(row,next);this.dirty.add(t);this.event?.(t,old,row);return row;
 }
 remove(t,predicate){const removed=this.all(t).filter(predicate);this.tables[t]=this.all(t).filter(r=>!predicate(r));if(removed.length)this.dirty.add(t);return removed;}
 validate(t,row,old){
  const fields=model[t];
  for(const [k,d]of Object.entries(fields)){
   check(!(d.required&&row[k]==null),'Campo obrigatório: '+t+'.'+k);
   if(d.ref&&row[k]!=null&&!(d.ref[0]==='profiles'&&t==='profiles'))check(this.find(d.ref[0],row[k],d.ref[1]),'Vínculo ausente: '+t+'.'+k);
  }
  let unique=[Object.keys(fields).filter(k=>fields[k].pk)];
  const extra={veiculos:[['placa']],clientes:[['documento']],profiles:[['email']],chamados:[['codigo']],oportunidades:[['codigo']],cliente_interesses:[['cliente_id','veiculo_id']],orcamento_item_anexos:[['orcamento_item_id','anexo_id']],embarcado_item_anexos:[['embarcado_item_id','anexo_id']],oportunidade_veiculos:[['oportunidade_id','veiculo_id']],unidades_operacionais:[['nome']],config_alcadas:[['nivel']],config_sla:[['tipo_chamado']],tipos_equipamento_embarcado:[['nome']],distancias_override:[['uf_origem','uf_destino']],transferencia_alertas:[['chamado_id','marco']]};
  unique.push(...(extra[t]||[]));
  for(const cols of unique)if(cols.length&&cols.every(k=>row[k]!=null&&row[k]!==''))check(!this.all(t).some(r=>r!==old&&cols.every(k=>String(r[k]).toLowerCase()===String(row[k]).toLowerCase())),'Já existe um registro com '+cols.join(', ')+'.');
 }
 requireRole(perfis){check(this.profile?.ativo&&(['administrador',...perfis].includes(this.profile.perfil)),'Seu perfil não pode realizar esta operação.');}
 commit(requestId,result){
  if(!this.dirty.size)return;
  const after=Object.fromEntries([...this.dirty].map(t=>[t,this.tables[t]]));
  const folder=DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('RB_SYSTEM_FOLDER'));
  const file=folder.createFile('transacao-'+requestId+'.json',JSON.stringify({after,requestId,result,userId:this.profile?.id}),MimeType.PLAIN_TEXT);
  const props=PropertiesService.getScriptProperties();props.setProperty('RB_PENDING',file.getId());
  Database.invalidate(Object.keys(after));
  Database.apply(after,this);
  Database.receipt(requestId,this.profile?.id,result);
  props.deleteProperty('RB_PENDING');file.setContent('{\"committed\":true}');file.setTrashed(true);
 }
 static receipt(id,userId,result){
  const props=PropertiesService.getScriptProperties(),arr=JSON.parse(props.getProperty('RB_RECEIPTS')||'[]');
  const bytes=s=>encodeURIComponent(s).replace(/%[0-9A-F]{2}/g,"x").length;
  const item={id,userId,result};if(bytes(JSON.stringify(item))>1500)return;
  for(let i=arr.length-1;i>=0;i--)if(arr[i].id===id&&arr[i].userId===userId)arr.splice(i,1);
  arr.push(item);while(bytes(JSON.stringify(arr))>8000)arr.shift();props.setProperty('RB_RECEIPTS',JSON.stringify(arr));
 }
 static recover(){const p=PropertiesService.getScriptProperties(),id=p.getProperty('RB_PENDING');if(!id)return;const f=DriveApp.getFileById(id),j=JSON.parse(f.getBlob().getDataAsString());Database.invalidate(Object.keys(j.after));Database.apply(j.after,new Database());Database.receipt(j.requestId,j.userId,j.result);p.deleteProperty('RB_PENDING');f.setContent('{\"committed\":true}');f.setTrashed(true);}
 static apply(after,db){
  for(const [t,rows]of Object.entries(after)){
   const sh=db.sheet(t),cols=Object.keys(model[t]),last=sh.getLastRow();
   if(sh.getMaxRows()<rows.length+1)sh.insertRowsAfter(sh.getMaxRows(),rows.length+101-sh.getMaxRows());
   if(rows.length){const values=rows.map(r=>cols.map(k=>{let v=r[k];if(v==null)return '';if(typeof v==='object')return JSON.stringify(v);return typeof v==='string'&&/^[=+'\-@]/.test(v)?"'"+v:v;}));
    const range=sh.getRange(2,1,rows.length,cols.length);range.setNumberFormats([cols.map(k=>model[t][k].text?'@':model[t][k].type==='boolean'?'GENERAL':'0.############')].concat(Array.from({length:rows.length-1},()=>cols.map(k=>model[t][k].text?'@':model[t][k].type==='boolean'?'GENERAL':'0.############'))));range.setValues(values);
   }
   if(last>rows.length+1)sh.getRange(rows.length+2,1,last-rows.length-1,cols.length).clearContent();
  }
  SpreadsheetApp.flush();
 }
}

export function identify(db){
 const email=String(Session.getActiveUser().getEmail()||'').toLowerCase().trim();
 check(email,'O Google não identificou sua conta. Abra a implantação executada pelo usuário que acessa.');
 const profile=db.all('profiles').find(p=>String(p.email||'').toLowerCase()===email);
 check(profile,'Esta conta Google ainda não tem perfil autorizado no sistema.');check(profile.ativo,'Seu acesso está inativo.');
 check(roles.includes(profile.perfil),'Perfil inválido.');db.profile=profile;return profile;
}

export function canRead(db,t,r){
 const p=db.profile;if(p.perfil==='administrador')return true;
 if(t==='notificacoes')return r.destinatario_id===p.id;
 if(t==='user_roles')return r.user_id===p.id;
 if(['clientes','cliente_interacoes','cliente_interesses'].includes(t)){
  const c=t==='clientes'?r:db.find('clientes',r.cliente_id);
  return c&&(commercial.slice(1).includes(p.perfil)||p.perfil==='comercial'&&(c.vendedor_id===p.id||c.criado_por===p.id));
 }
 if(t==='oportunidades'||t==='oportunidade_veiculos'){
  const o=t==='oportunidades'?r:db.find('oportunidades',r.oportunidade_id);
  return !!o&&(['gerente_comercial','diretoria','financeiro'].includes(p.perfil)||o.responsavel_comercial_id===p.id||o.criado_por===p.id);
 }
 if(['aprovacoes','recebimentos','veiculo_comercial','veiculo_financeiro','veiculo_diretoria'].includes(t))return commercial.includes(p.perfil)||p.perfil==='financeiro'&&t==='recebimentos';
 if(t==='historico_auditoria'||t==='venda_eventos')return ['gerente_comercial','diretoria','consulta','comercial'].includes(p.perfil);
 if(t==='anexos')return canReadAttachment(db,r);
 if(t==='chamado_contrato_info'||t==='contrato_docs_itens')return commercial.includes(p.perfil);
 if(t==='veiculo_documentacao')return ['documentacao',...commercial].includes(p.perfil);
 if(t==='veiculo_multas_debitos')return ['multas_debitos',...commercial].includes(p.perfil);
 return true;
}
export function canReadAttachment(db,r){
 if(r.bucket!=='documentos-restritos')return true;
 const p=db.profile.perfil;
 if(commercial.includes(p))return true;
 const c=r.entidade_tipo==='chamado'?db.find('chamados',r.entidade_id):null;
 return c&&(areas[c.tipo]||[]).includes(p);
}
export function mask(db,t,r){
 const out={...r};
 if(t==='profiles'){
  if(out.id!==db.profile.id&&db.profile.perfil!=='administrador')for(const k of ['telefone','email'])out[k]=null;
  out.nome=out.nome_completo||out.nome||out.email; // compatibilidade com todos os seletores
 }
 if(t==='veiculos'&&![...commercial,'financeiro'].includes(db.profile.perfil))for(const k of financialFields)out[k]=null;
 return out;
}
export function authorizeWrite(db,t,old,patch,action){
 const p=db.profile;
 if(t==='profiles'){
  check(action==='update'&&old&&Object.keys(patch).every(k=>['nome','nome_completo','telefone','avatar_url','unidade'].includes(k)),'Gerencie credenciais e permissões de acesso na área Usuários.');
  if(p.perfil!=='administrador'){
   check(old?.id===p.id&&action==='update','Acesso restrito ao Administrador.');
   check(Object.keys(patch).every(k=>['nome','nome_completo','telefone','avatar_url','unidade'].includes(k)),'Alteração de acesso não permitida.');
  }
  return;
 }
 check(!['historico_auditoria','venda_eventos','codigo_sequencia','user_roles','recebimentos','aprovacoes'].includes(t),'Esta alteração exige a operação específica do fluxo.');
 if(t==='notificacoes'){check(old?.destinatario_id===p.id&&action==='update'&&Object.keys(patch).every(k=>k==='lida'),'Notificação não pertence à sua conta.');return;}
 if(structure.modules.parametros.tabelas.includes(t)){db.requireRole([]);return;}
 if(['clientes','cliente_interacoes','cliente_interesses'].includes(t)){
  db.requireRole(['comercial','gerente_comercial','diretoria']);if(old)check(canRead(db,t,old),'Cliente fora da sua carteira.');
  if(t==='clientes'&&p.perfil==='comercial')check(!patch.vendedor_id||patch.vendedor_id===p.id,'O vendedor é o usuário da sessão.');
  if(t!=='clientes')check(canRead(db,'clientes',db.need('clientes',(old||patch).cliente_id)),'Cliente fora da sua carteira.');return;
 }
 if(t==='veiculos'){
  db.requireRole(['comercial','gerente_comercial']);
  if(action==='update')check(Object.keys(patch).every(k=>!['valor_de_venda','desconto_pct','custo_comercial_orcado','custo_manutencao_orcado','custo_preparacao_orcado','preco_sugerido_venda','preco_orcamento_id','custo_preparacao_realizado','deposito_em_conta','valor_a_receber','status_veiculo'].includes(k)),'A situação e os valores do veículo são calculados pelas operações do fluxo.');
  check(action!=='delete','Use a limpeza de demonstração para excluir veículos de teste.');return;
 }
 if(['oportunidades','oportunidade_veiculos'].includes(t)){db.requireRole(['comercial','gerente_comercial']);check(!old||canRead(db,t,old),'Oportunidade sem permissão.');return;}
 if(t==='orcamentos'||t==='orcamento_itens'||t==='orcamento_item_anexos'){
  db.requireRole(['manutencao']);let o=t==='orcamentos'?old||patch:t==='orcamento_itens'?db.need('orcamentos',(old||patch).orcamento_id):db.need('orcamentos',db.need('orcamento_itens',(old||patch).orcamento_item_id).orcamento_id);
  check(!['SUPERADA'].includes(o.situacao_versao)&&o.status!=='CONCLUIDO','Orçamento concluído ou superado não pode ser alterado.');
  if(t==='orcamentos')check(Object.keys(patch).every(k=>['data_orcamento','parecer_tecnico','responsavel_id','subtotal_custo_comercial','subtotal_custo_manutencao','valor_total'].includes(k)),'Use a operação de conclusão do orçamento.');return;
 }
 if(t==='anexos'){
  check(p.perfil!=='consulta','Perfil de consulta não pode enviar documentos.');
  check(action==='insert'||old?.enviado_por===p.id||p.perfil==='administrador','Você não pode remover este anexo.');
  const r=old||patch;if(r.entidade_tipo==='chamado')db.requireRole([...(areas[db.need('chamados',r.entidade_id).tipo]||[]),'comercial','gerente_comercial']);return;
 }
 if(t==='comentarios'){check(action==='insert','Comentários são registros permanentes.');check(p.perfil!=='consulta','Perfil de consulta não pode comentar.');db.need('chamados',patch.chamado_id);return;}
 if(t==='chamados'){
  check(action==='update'&&old,'Abra chamados pela operação do fluxo.');db.requireRole(areas[old.tipo]||[]);
  check(Object.keys(patch).every(k=>['responsavel_id','observacoes','status'].includes(k)),'Campos de chamado não permitidos.');
  if(patch.status)check(['ABERTO','EM_ANDAMENTO','PENDENTE_TERCEIRO','CANCELADO'].includes(patch.status),'Use a operação de conclusão.');return;
 }
 const r=old||patch;let chamadoId=r.chamado_id;
 if(t==='embarcado_item_anexos')chamadoId=db.need('embarcado_itens',r.embarcado_item_id).chamado_id;
 if(chamadoId){const c=db.need('chamados',chamadoId);db.requireRole(areas[c.tipo]||[]);check(active(c),'Chamado encerrado.');return;}
 const tableRoles={veiculo_manutencao:['manutencao'],veiculo_documentacao:['documentacao'],veiculo_multas_debitos:['multas_debitos'],veiculo_financeiro:['financeiro'],veiculo_comercial:['comercial','gerente_comercial'],veiculo_diretoria:['diretoria']};
 if(tableRoles[t]){db.requireRole(tableRoles[t]);return;}
 fail('Alteração não autorizada em '+t+'.');
}
