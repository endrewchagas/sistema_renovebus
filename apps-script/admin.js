import {setPassword,revoke} from './auth.js';
import {check,uuid,now,today,addDays,sum,round,model,structure,clone} from './core.js';
import {insert,update,remove,one,where,byId,audit} from './data.js';
import {code,completeQuote,openTransfer,propose} from './workflow.js';

export function admin(db,action,p){
 db.requireRole([]);
 if(action==='list')return db.all('profiles').filter(p=>!JSON.parse(PropertiesService.getScriptProperties().getProperty('RB_REMOVED_USERS')||'[]').includes(p.id));
 const map={ADMIN:'administrador',COMERCIAL:'comercial',GERENTE_COMERCIAL:'gerente_comercial',DIRETORIA:'diretoria',MANUTENCAO:'manutencao',DOCUMENTACAO:'documentacao',MULTAS_DEBITOS:'multas_debitos',FINANCEIRO:'financeiro',CONSULTA:'consulta'};
 if(action==='create'){
  check(db.all('profiles').length<150,'Limite de 150 contas neste ambiente.');
  const email=String(p.email||'').trim().toLowerCase();check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'E-mail inválido.');check(String(p.nome_completo||'').trim().length>=2,'Informe o nome completo.');check(map[p.role],'Perfil inválido.');
  check(!db.all('profiles').some(u=>String(u.email).toLowerCase()===email),'Já existe um usuário com este e-mail.');
  const credentialId=uuid();setPassword(credentialId,p.password);
  const r=insert(db,'profiles',{id:credentialId,email,nome_completo:p.nome_completo.trim(),nome:p.nome_completo.trim(),role:p.role,perfil:map[p.role],area:p.role==='ADMIN'?'admin':p.role==='GERENTE_COMERCIAL'?'comercial':p.role.toLowerCase(),ativo:true});audit(db,'usuario',r.id,'criacao','perfil',null,r.perfil);return {id:r.id};
 }
 if(action==='reset'){const r=byId(db,'profiles',p.id);setPassword(r.id,p.password);audit(db,'usuario',r.id,'REDEFINICAO_SENHA',null,null,null);return {ok:true};}
 const r=byId(db,'profiles',p.id),patch={};
 if(p.role!==undefined){check(map[p.role],'Perfil inválido.');patch.role=p.role;patch.perfil=map[p.role];patch.area=p.role==='ADMIN'?'admin':p.role==='GERENTE_COMERCIAL'?'comercial':p.role.toLowerCase();}
 if(p.ativo!==undefined)patch.ativo=p.ativo;
 if(p.nome_completo!==undefined){check(p.nome_completo.trim().length>=2,'Nome inválido.');patch.nome=patch.nome_completo=p.nome_completo.trim();}
 if(p.unidade!==undefined)patch.unidade=String(p.unidade||'').trim()||null;
 if(action==='delete'){check(r.id!==db.profile.id,'Você não pode excluir a própria conta.');patch.ativo=false;}
 if(r.perfil==='administrador'&&r.ativo&&(patch.ativo===false||patch.perfil&&patch.perfil!=='administrador'))check(db.all('profiles').filter(p=>p.perfil==='administrador'&&p.ativo).length>1,'Mantenha ao menos um administrador ativo.');
 check(['delete','update'].includes(action),'Ação administrativa inválida.');if(patch.ativo===false||patch.perfil&&patch.perfil!==r.perfil)revoke(r.id);update(db,'profiles',r,patch);audit(db,'usuario',r.id,action==='delete'?'exclusao_acesso':'alteracao','perfil',null,JSON.stringify(patch));
 if(action==='delete'){const props=PropertiesService.getScriptProperties(),ids=JSON.parse(props.getProperty('RB_REMOVED_USERS')||'[]');ids.push(r.id);props.setProperty('RB_REMOVED_USERS',JSON.stringify(ids));}
 return {ok:true,reautenticar:false};
}

export function importVehicles(db,p){
 db.requireRole([]);check(Array.isArray(p.rows)&&p.rows.length&&p.rows.length<=5000,'Lote de importação inválido.');
 let inseridos=0,complementados=0,campos=0,ignorados=0;const recusadas=[],seen=new Set();
 const allowed=['renavam','ano_fabricacao','ano_modelo','marca','modelo','modelo_chassi','quilometragem','config_eixos','marca_carroceria','modelo_carroceria','acessorios','capacidade','operacao','tipo','empresa','regional','ata_validacao','preco_ata','filial','unidade','uf'];
 for(const row of p.rows){
  const placa=String(row.placa||'').trim().toUpperCase(),prefixo=String(row.prefixo_frota||'').trim();
  if(!placa||!prefixo||seen.has(placa)){recusadas.push({placa,motivo:seen.has(placa)?'Placa repetida no arquivo':'Prefixo e placa obrigatórios'});continue;}seen.add(placa);
  const data={placa,prefixo_frota:prefixo,prefixo};
  for(const k of allowed)if(row[k]!=null&&row[k]!=='')data[k]=row[k];
  data.modelo=row.modelo||row.modelo_chassi||null;data.filial=row.filial||row.empresa||null;data.unidade=row.filial||row.empresa||null;
  if(!data.uf)data.uf=db.all('unidades_operacionais').find(u=>u.nome?.trim().toUpperCase()===String(data.filial||'').trim().toUpperCase())?.uf||null;
  const current=one(db,'veiculos','placa',placa);
  if(!current){const v=insert(db,'veiculos',{...data,status_veiculo:'DISPONIVEL',criado_por:db.profile.id});audit(db,'veiculo',v.id,'IMPORTACAO','placa',null,placa);inseridos++;}
  else{ignorados++;const patch={};for(const k of allowed)if(data[k]!=null&&data[k]!==''&&(current[k]==null||current[k]===''))patch[k]=data[k];if(Object.keys(patch).length){update(db,'veiculos',current,patch);complementados++;campos+=Object.keys(patch).length;for(const k of Object.keys(patch))audit(db,'veiculo',current.id,'IMPORTACAO_COMPLEMENTO',k,null,patch[k]);}}
 }
 return {inseridos,complementados,campos_preenchidos:campos,ignorados_existentes:ignorados,recusadas};
}
function cleanupSelection(db){
 const marked=new Set(db.all('veiculos').filter(v=>v.demonstracao).map(v=>v.id)),opIds=new Set(),mixed=[];
 for(const op of db.all('oportunidades')){const vs=where(db,'oportunidade_veiculos','oportunidade_id',op.id);if(vs.some(v=>marked.has(v.veiculo_id))){if(vs.every(v=>marked.has(v.veiculo_id)))opIds.add(op.id);else mixed.push(op.codigo);}}
 const selection={};for(const t of Object.keys(model))selection[t]=new Set();
 selection.veiculos=new Set(db.all('veiculos').filter(v=>marked.has(v.id)));selection.oportunidades=new Set(db.all('oportunidades').filter(o=>opIds.has(o.id)));
 for(const c of db.all('clientes')){
  const interests=where(db,'cliente_interesses','cliente_id',c.id),ops=db.all('oportunidades').filter(o=>o.cliente_id===c.id||o.cliente_nome===c.nome);
  if((interests.length||ops.some(o=>opIds.has(o.id)))&&!interests.some(i=>!marked.has(i.veiculo_id))&&!ops.some(o=>!opIds.has(o.id)))selection.clientes.add(c);
 }
 let changed=true;while(changed){changed=false;
  for(const [t,cols]of Object.entries(model))if(!structure.modules.parametros.tabelas.includes(t)&&!structure.modules.acessos.tabelas.includes(t)&&t!=='codigo_sequencia')for(const r of db.all(t)){
   if(selection[t].has(r))continue;
   const linked=Object.entries(cols).some(([k,c])=>{
    if(!c.ref||!selection[c.ref[0]])return false;
    const [parent,key]=c.ref;
    // Keep row identities: info tables have chamado_id as their primary key,
    // not id. Then follow the exact column declared by the foreign key.
    return r[k]!=null&&db.all(parent).some(p=>selection[parent].has(p)&&p[key]===r[k]);
   });
   const entity=r.entidade_id&&Object.values(selection).some(s=>[...s].some(p=>p.id===r.entidade_id));
   if(linked||entity){selection[t].add(r);changed=true;}
  }
 }
 return {selection,mixed};
}
export function previewCleanup(db){
 db.requireRole([]);const {selection,mixed}=cleanupSelection(db);return {veiculos:selection.veiculos.size,chamados:selection.chamados.size,orcamentos:selection.orcamentos.size,oportunidades:selection.oportunidades.size,clientes:selection.clientes.size,recebimentos:selection.recebimentos.size,aprovacoes:selection.aprovacoes.size,anexos:selection.anexos.size,auditoria:selection.historico_auditoria.size,oportunidades_bloqueadas:mixed};
}
export function cleanup(db,p){
 db.requireRole([]);check((p.confirmacao||p.p_confirmacao)==='APAGAR TESTES','Digite APAGAR TESTES para confirmar.');const {selection,mixed}=cleanupSelection(db);check(!mixed.length,'Existem oportunidades mistas com veículos reais: '+mixed.join(', '));
 const result=previewCleanup(db);db.trashPaths=db.all('anexos').filter(a=>selection.anexos.has(a)).map(a=>({bucket:a.bucket,path:a.arquivo_url}));
 for(const [t,ids]of Object.entries(selection))if(ids.size)remove(db,t,db.all(t).filter(r=>ids.has(r)));
 audit(db,'sistema',uuid(),'LIMPEZA_DEMONSTRACAO',null,null,JSON.stringify(result));
 return {registros:result,arquivos:{previstos:db.trashPaths.length,encontrados:0,ausentes_antes:0,removidos:0,orfaos:[],falhas:[]}};
}
export function demo(db,p){
 db.requireRole([]);const type=p.p_cenario;check(['LOTE_3','UNITARIO','TRAVADO','TRANSFERENCIA_ATRASADA'].includes(type),'Cenário inválido.');
 const n=type==='LOTE_3'?3:type==='TRAVADO'?2:1,vehicles=[],tickets=[],stamp=uuid().slice(0,6);
 let client=null,op=null;
 if(type!=='TRANSFERENCIA_ATRASADA'){
  client=insert(db,'clientes',{nome:'HOM '+(type==='UNITARIO'?'Carlos Eduardo Ramos':type==='LOTE_3'?'Viação Serra Azul Ltda':'Transportes Vale Verde S/A')+' '+stamp,tipo_cliente:type==='UNITARIO'?'PF':'PJ',vendedor_id:db.profile.id,etapa:'NEGOCIACAO',origem:'Homologação',observacoes:'Cliente de demonstração — '+type,criado_por:db.profile.id});
  op=insert(db,'oportunidades',{codigo:code(db,'OP'),cliente_id:client.id,cliente_nome:client.nome,tipo_cliente:client.tipo_cliente,responsavel_comercial_id:db.profile.id,criado_por:db.profile.id,prazo_entrega_prometido:addDays(today(),30)});
 }
 for(let j=0;j<n;j++){
  const ata=type==='LOTE_3'?[180000,195000,172000][j]:type==='UNITARIO'?165000:type==='TRAVADO'?[175000,168000][j]:158000;
  const v=insert(db,'veiculos',{prefixo:'HOM-'+type.slice(0,3)+'-'+(j+1),prefixo_frota:'HOM-'+stamp+'-'+(j+1),placa:'H'+uuid().replace(/-/g,'').slice(0,6).toUpperCase(),modelo:'Ônibus Homologação',modelo_chassi:'Mercedes-Benz O500',marca:'MARCOPOLO',ano_fabricacao:2012,ano_modelo:2013,unidade:'Matriz',filial:'Matriz',empresa:'Renove',status_veiculo:type==='TRANSFERENCIA_ATRASADA'?'ENTREGUE':'DISPONIVEL',preco_ata:ata,quilometragem:780000,demonstracao:true,criado_por:db.profile.id,observ_veiculo:'Registro de demonstração criado pelo gerador de cenários de homologação.'});vehicles.push(v);
  if(op){
   const c=insert(db,'chamados',{codigo:code(db,'CH'),veiculo_id:v.id,tipo:'ORCAMENTO',status:'ABERTO',solicitante_id:db.profile.id}),q=insert(db,'orcamentos',{chamado_id:c.id,veiculo_id:v.id,responsavel_id:db.profile.id,data_orcamento:today()});
   insert(db,'orcamento_itens',{orcamento_id:q.id,tipo_servico:'Higienização, pintura e polimento',classificacao_custo:'CUSTO_COMERCIAL',valor:3500+j*500});insert(db,'orcamento_itens',{orcamento_id:q.id,tipo_servico:'Revisão mecânica, freios e suspensão',classificacao_custo:'CUSTO_MANUTENCAO',valor:9500+j*1000});completeQuote(db,{p_orcamento:q.id});tickets.push(c.codigo);
   insert(db,'oportunidade_veiculos',{oportunidade_id:op.id,veiculo_id:v.id});
   const desc=type==='LOTE_3'?Number(one(db,'config_alcadas','nivel','COMERCIAL')?.desconto_maximo_percentual||5)+8:type==='UNITARIO'?3:4,value=round((ata+v.custo_preparacao_orcado)*(1-desc/100));
   update(db,'veiculos',v,{valor_de_venda:value,desconto_pct:desc,preco_sugerido_venda:ata+v.custo_preparacao_orcado,preco_orcamento_id:q.id,status_veiculo:type==='LOTE_3'?'AGUARDANDO_APROVACAO':type==='TRAVADO'?'EM_REGULARIZACAO':'EM_NEGOCIACAO'});update(db,'oportunidade_veiculos',where(db,'oportunidade_veiculos','veiculo_id',v.id)[0],{valor_individual:value});
  }else{const id=openTransfer(db,{p_veiculo:v.id,p_data:addDays(today(),-45)});update(db,'chamado_transferencia_info',one(db,'chamado_transferencia_info','chamado_id',id),{situacao:'EM_ATRASO'});tickets.push(byId(db,'chamados',id).codigo);}
 }
 if(op){const total=sum(vehicles,'valor_de_venda');update(db,'oportunidades',op,{valor_proposto:total,valor_total_proposto:total,status_oportunidade:type==='LOTE_3'?'EM_APROVACAO':type==='TRAVADO'?'VENDA_CONFIRMADA':'ABERTA'});
  if(type==='LOTE_3')insert(db,'aprovacoes',{oportunidade_id:op.id,veiculo_id:vehicles[0].id,nivel:'DIRETORIA',justificativa:'Cenário de homologação: desconto do lote acima da alçada.',solicitante_id:db.profile.id,cliente_nome:client.nome,preco_sugerido:sum(vehicles,'preco_sugerido_venda'),valor_proposto:total,desconto_percentual:vehicles[0].desconto_pct,orcamento_id:where(db,'orcamentos','veiculo_id',vehicles[0].id)[0].id});
  if(type==='TRAVADO')vehicles.forEach((v,j)=>{const c=insert(db,'chamados',{codigo:code(db,'CH'),veiculo_id:v.id,oportunidade_id:op.id,tipo:'MULTAS_DEBITOS',solicitante_id:db.profile.id,status:j?'EM_ANDAMENTO':'CONCLUIDO',concluido_em:j?null:now()});insert(db,'chamado_multas_info',{chamado_id:c.id,bloqueio_impeditivo:!!j,bloqueio_descricao:j?'Bloqueio judicial de transferência — demonstração':null});if(j)insert(db,'debitos_itens',{chamado_id:c.id,tipo:'BLOQUEIO',orgao:'DETRAN-MG',uf:'MG',valor:0,status:'PENDENTE',ordem:1});tickets.push(c.codigo);});
 }
 audit(db,'homologacao',op?.id||vehicles[0].id,'cenario_gerado','cenario',null,type);return {cenario:type,oportunidade_id:op?.id||null,oportunidade_codigo:op?.codigo||null,cliente_id:client?.id||null,veiculos:vehicles.map(v=>({id:v.id,prefixo:v.prefixo,placa:v.placa,status:v.status_veiculo})),chamados:tickets};
}
