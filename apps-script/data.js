import {model,structure,normalize,uuid,now,today,check,fail,clone,areas,commercial,canRead,mask,authorizeWrite,active,sum} from './core.js';

export function insert(db,t,input,skipEvents=false){
 const r=normalize(t,input,true);
 if(t==='profiles'){r.nome=r.nome_completo||r.nome||r.email;}
 if(t==='veiculos'){r.criado_por??=db.profile?.id;r.placa=String(r.placa||'').toUpperCase().trim();r.prefixo_frota??=r.prefixo;}
 if(t==='clientes'){r.criado_por??=db.profile?.id;r.vendedor_id??=db.profile?.id;r.documento=String(r.documento||'').replace(/\D/g,'')||null;}
 if(t==='comentarios')r.autor_id=db.profile.id;
 if(t==='anexos')r.enviado_por=db.profile.id;
 validateRecord(db,t,r);db.validate(t,r);db.all(t).push(r);db.dirty.add(t);
 if(!skipEvents)events(db,t,null,r);return r;
}
export function update(db,t,old,patch,skipEvents=false){
 check(old,'Registro não encontrado: '+t);const changes=normalize(t,patch);
 const r={...old,...changes};for(const k of ['updated_at','atualizado_em'])if(k in model[t])r[k]=now();
 if(t==='clientes'&&changes.documento!=null)r.documento=String(changes.documento).replace(/\D/g,'');
 validateRecord(db,t,r);db.validate(t,r,old); // validate compares stored identity
 const previous=clone(old);Object.assign(old,r);db.dirty.add(t);
 if(!skipEvents)events(db,t,previous,old);return old;
}
export function remove(db,t,rows){
 const ids=new Set(rows.map(r=>r.id));
 // Cascatas declaradas no esquema original. Outras dependências exigem ação explícita.
 const cascades={orcamento_itens:[['orcamento_item_anexos','orcamento_item_id']],embarcado_itens:[['embarcado_item_anexos','embarcado_item_id']]};
 for(const [child,col]of cascades[t]||[])remove(db,child,db.all(child).filter(r=>ids.has(r[col])));
 db.tables[t]=db.all(t).filter(r=>!rows.includes(r));db.dirty.add(t);
}
export const one = (db,t,key,value) => db.all(t).find(r=>r[key]===value);
export const byId = (db,t,id) => {const r=one(db,t,'id',id);check(r,'Registro não encontrado: '+t);return r;};
export const where = (db,t,key,value) => db.all(t).filter(r=>r[key]===value);
export function upsert(db,t,data,columns){const keys=columns||Object.keys(model[t]).filter(k=>model[t][k].pk);const old=db.all(t).find(r=>keys.every(k=>r[k]===data[k]));return old?update(db,t,old,data):insert(db,t,data);}
export function validateRecord(db,t,r){
 for(const [k,c]of Object.entries(model[t])){
  check(!c.required||r[k]!=null,'Campo obrigatório: '+t+'.'+k);
  if(c.ref&&r[k]!=null){const [rt,rk]=c.ref;if(model[rt]&&!(t==='profiles'&&rt==='profiles'&&k==='id'))check(one(db,rt,rk,r[k]),'Referência inexistente: '+t+'.'+k);}
 }
 if(t==='orcamento_itens')check(Number(r.valor)>=0&&String(r.tipo_servico||'').trim(),'Serviço e valor devem ser válidos.');
 if(t==='profiles')check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email||''),'E-mail inválido.');
}
export function audit(db,type,id,action,field=null,before=null,after=null){
 return insert(db,'historico_auditoria',{entidade_tipo:type,entidade_id:id,usuario_id:db.profile?.id||null,acao:action,campo_alterado:field,valor_anterior:before==null?null:String(before),valor_novo:after==null?null:String(after)},true);
}
export function notify(db,user,type,title,message,entity,id,link){
 if(!user)return;
 return insert(db,'notificacoes',{destinatario_id:user,tipo:type,titulo:title,mensagem:message,entidade_tipo:entity,entidade_id:id,link},true);
}
export function notifyRoles(db,perfis,type,title,message,entity,id,link,exclude=null){
 for(const p of db.all('profiles'))if(p.ativo&&perfis.includes(p.perfil)&&p.id!==exclude)notify(db,p.id,type,title,message,entity,id,link);
}
export function events(db,t,old,r){
 if(t==='veiculos'){
  if(!old)audit(db,'veiculo',r.id,'criacao','status_veiculo',null,r.status_veiculo);
  else for(const k of ['status_veiculo','valor_de_venda','custo_preparacao_realizado'])if(old[k]!==r[k])audit(db,'veiculo',r.id,k==='status_veiculo'?'status':'alteracao',k,old[k],r[k]);
 }
 if(t==='chamados'){
  if(!old){
   audit(db,'chamado',r.id,'criacao','status',null,r.status);
   notifyRoles(db,areas[r.tipo]||[],'CHAMADO_ABERTO','Novo chamado '+r.codigo,r.observacoes||r.tipo,'chamado',r.id,'/chamados/'+r.id);
  }else{
   if(old.status!==r.status){audit(db,'chamado',r.id,'status','status',old.status,r.status);if(r.status==='CONCLUIDO')notify(db,r.solicitante_id,'CHAMADO_CONCLUIDO','Chamado concluído',r.codigo+' — '+r.tipo,'chamado',r.id,'/chamados/'+r.id);}
   if(old.responsavel_id!==r.responsavel_id)audit(db,'chamado',r.id,'atribuicao','responsavel_id',old.responsavel_id,r.responsavel_id);
  }
 }
 if(t==='clientes'&&old&&old.etapa!==r.etapa)insert(db,'cliente_interacoes',{cliente_id:r.id,autor_id:db.profile.id,tipo:'MUDANCA_ETAPA',texto:'Etapa alterada de '+old.etapa+' para '+r.etapa},true);
 if(t==='comentarios'){
  const c=byId(db,'chamados',r.chamado_id);for(const id of new Set([c.solicitante_id,c.responsavel_id]))if(id&&id!==db.profile.id)notify(db,id,'NOVO_COMENTARIO','Novo comentário em '+c.codigo,r.texto,'chamado',c.id,'/chamados/'+c.id);
 }
 if(t==='anexos')audit(db,r.entidade_tipo,r.entidade_id,'anexo','arquivo_url',null,r.arquivo_url);
}

function split(str){let n=0,start=0,out=[];for(let i=0;i<str.length;i++){if(str[i]==='(')n++;if(str[i]===')')n--;if(str[i]===','&&n===0){out.push(str.slice(start,i).trim());start=i+1;}}out.push(str.slice(start).trim());return out.filter(Boolean);}
function relation(db,source,row,spec){
 const [base,sub]=[spec.slice(0,spec.indexOf('(')),spec.slice(spec.indexOf('(')+1,-1)];
 const [aliasPart,refPart]=base.includes(':')?base.split(':'):[null,base];
 const [target0,...mods]=refPart.split('!'),target=target0==='veiculos_seg'?'veiculos':target0;
 check(model[target],'Relacionamento desconhecido: '+target);
 const hint=mods.find(m=>m!=='inner'&&m!=='left')||'';
 let foreign=Object.entries(model[source]).filter(([,d])=>d.ref?.[0]===target);
 if(hint&&foreign.length>1){const f=foreign.filter(([k])=>hint.includes(k)||hint.includes(k.replace(/_id$/,'')));if(f.length===1)foreign=f;}
 if(foreign.length>1&&aliasPart){const f=foreign.filter(([k])=>k.startsWith(aliasPart));if(f.length===1)foreign=f;}
 let matches,many=false;
 if(foreign.length===1){const [col,d]=foreign[0];matches=db.all(target).filter(r=>row[col]!=null&&r[d.ref[1]]===row[col]);}
 else{
  const back=Object.entries(model[target]).filter(([,d])=>d.ref?.[0]===source);check(back.length===1,'Relacionamento ambíguo: '+base);
  const [col,d]=back[0];matches=db.all(target).filter(r=>r[col]===row[d.ref[1]]);many=true;
 }
 matches=matches.filter(r=>canRead(db,target,r)).map(r=>project(db,target,r,sub));
 return {name:aliasPart||target0,value:many?matches:(matches[0]||null),inner:mods.includes('inner')};
}
export function project(db,t,row,selection='*'){
 const source=mask(db,t,row);let out={};
 for(const spec of split(selection)){
  if(spec==='*'){Object.assign(out,source);continue;}
  if(spec.includes('(')){const r=relation(db,t,row,spec);if(r.inner&&(!r.value||Array.isArray(r.value)&&!r.value.length))return null;out[r.name]=r.value;}
  else{const [a,k]=spec.includes(':')?spec.split(':'):[spec,spec];check(k in model[t],'Coluna desconhecida: '+k);out[a]=source[k]??null;}
 }
 return out;
}
function pathValue(row,path){return path.split('.').reduce((r,k)=>Array.isArray(r)?r.map(x=>x?.[k]):r?.[k],row);}
function test(value,op,arg){
 if(Array.isArray(value))return value.some(v=>test(v,op,arg));
 if(op==='eq')return value===arg||value!=null&&arg!=null&&String(value)===String(arg);
 if(op==='neq')return value!=null&&!test(value,'eq',arg);
 if(op==='is')return arg==null?value==null:value===arg;
 if(op==='in'){
  let vals=arg;
  if(!Array.isArray(vals)){
   const text=String(arg).trim().replace(/^\(|\)$/g,'');
   try{vals=JSON.parse('['+text+']');}
   catch{vals=text?text.split(',').map(v=>v.trim()):[];}
  }
  return vals.some(x=>test(value,'eq',x));
 }
 if(op==='ilike'||op==='like'){const escaped=String(arg).replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/%/g,'.*').replace(/_/g,'.');return value!=null&&new RegExp('^'+escaped+'$',op==='ilike'?'i':'').test(String(value));}
 if(op==='not.is')return !test(value,'is',arg);
 if(op.startsWith('not.'))return value!=null&&!test(value,op.slice(4),arg);
 if(value==null)return false;
 if(op==='gte')return value>=arg;if(op==='lte')return value<=arg;if(op==='gt')return value>arg;if(op==='lt')return value<arg;
 fail('Filtro não suportado: '+op);
}
function satisfies(row,filters){return filters.every(f=>{
 if(f.op==='or')return split(f.value).some(term=>{const match=/^([\w.]+?)\.(not\.)?(eq|neq|is|in|ilike|like|gte|gt|lte|lt)\.(.*)$/s.exec(term);check(match,'Filtro inválido.');let arg=match[4];if(arg==='null')arg=null;if(arg==='true'||arg==='false')arg=arg==='true';return test(pathValue(row,match[1]),(match[2]||'')+match[3],arg);});
 return test(pathValue(row,f.column),f.op,f.value);
});}
export function query(db,q){
 const t=q.table==='veiculos_seg'?'veiculos':q.table;
 check(model[t],'Tabela desconhecida.');check(['select','insert','update','upsert','delete'].includes(q.action),'Ação inválida.');
 let rows=db.all(t).filter(r=>canRead(db,t,r));
 if(q.action==='select'){
  rows=rows.map(r=>({row:r,visible:project(db,t,r,q.columns||'*')})).filter(r=>r.visible&&satisfies({...mask(db,t,r.row),...r.visible},q.filters||[]));
  for(const ord of [...(q.order||[])].reverse())rows.sort((a,b)=>{const x=pathValue(a.visible,ord.column)??mask(db,t,a.row)[ord.column],y=pathValue(b.visible,ord.column)??mask(db,t,b.row)[ord.column];if(x==null||y==null)return x==null&&y==null?0:(x==null?1:-1)*(ord.nullsFirst?-1:1);return (x<y?-1:x>y?1:0)*(ord.ascending===false?-1:1);});
  const count=rows.length;rows=rows.slice(q.offset||0,(q.offset||0)+(q.limit??100000));
  const data=rows.map(r=>r.visible);if(q.single)check(data.length===1||q.single==='maybe'&&data.length===0,'Consulta não retornou exatamente um registro.');
  return {data:q.head?null:q.single?(data[0]||null):data,count:q.count?count:null,error:null};
 }
 let changed=[];
 if(q.action==='insert'||q.action==='upsert'){
  for(const input of Array.isArray(q.values)?q.values:[q.values]){
   const old=q.action==='upsert'?db.all(t).find(r=>(q.conflict||Object.keys(model[t]).filter(k=>model[t][k].pk).join(',')).split(',').every(k=>r[k]===input[k])):null;
   authorizeWrite(db,t,old,input,old?'update':'insert');changed.push(old?update(db,t,old,input):insert(db,t,input));
  }
 }else{
  check((q.filters||[]).length,'Uma alteração exige filtro explícito.');rows=rows.filter(r=>satisfies(r,q.filters));
  for(const row of rows)authorizeWrite(db,t,row,q.values||{},q.action);
  if(q.action==='delete'){changed=clone(rows);remove(db,t,rows);}else changed=rows.map(r=>update(db,t,r,q.values));
 }
 const projected=changed.map(r=>project(db,t,r,q.columns||'*'));
 return {data:q.returning?(q.single?(projected[0]||null):projected):null,error:null,count:changed.length};
}
