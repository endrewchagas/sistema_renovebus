import {authenticate,authAction,sessionData} from './auth.js';
export {benchmarkAuth} from './auth.js';
import {Database,model,structure,identify,check,uuid,now,clone,mask,today} from './core.js';
import {insert,update,audit,query} from './data.js';
import {rpc,alerts,slaAlerts} from './workflow.js';
import {admin,importVehicles,cleanup,previewCleanup,demo} from './admin.js';
import {storage,renameQuotePhotos} from './storage.js';
import SEEDS from './seeds.json';
import READ_OPERATIONS from './read-operations.json';

export function dispatch(request){
 const lock=LockService.getScriptLock();lock.waitLock(30000);
 try{
  Database.recover();const db=new Database(),req=request||{};
  if(req.op==='auth'){const data=authAction(db,req);return {data,error:null};}
  const profile=authenticate(db,req.token);
  if(req.op==='session')return {data:sessionData(db),error:null};
  check(typeof req.op==='string','Requisição inválida.');check(typeof req.requestId==='string'&&/^[0-9a-f-]{36}$/i.test(req.requestId),'Identificador de requisição inválido.');
  const previous=JSON.parse(PropertiesService.getScriptProperties().getProperty('RB_RECEIPTS')||'[]').find(r=>r.id===req.requestId&&r.userId===profile.id);if(previous)return previous.result;
  let result;
  if(req.op==='session')result={data:sessionData(db),error:null};
  else if(req.op==='query')result=query(db,req.query);
  else{
   let data;
   if(req.op==='session')data={user:{id:profile.id,email:profile.email,user_metadata:{nome_completo:profile.nome_completo||profile.nome}},access_token:'google-session',profile:mask(db,'profiles',profile)};
   else if(req.op==='admin')data=admin(db,req.action,req.args||{});
   else if(req.op==='import')data=importVehicles(db,req.args||{});
   else if(req.op==='cleanup')data=cleanup(db,req.args||{});
   else if(req.op==='storage')data=storage(db,req);
   else if(req.op==='rpc'){
    const p=req.args||{},name=req.name;
    if(name==='auditar'){
     check(p._acao&&p._ent_tipo&&p._ent_id,'Evento de auditoria inválido.');
     audit(db,p._ent_tipo,p._ent_id,p._acao,p._campo,p._antes,p._depois);data=null;
    }else if(name==='previa_reset_demonstracao')data=previewCleanup(db);
    else if(name==='marcar_veiculo_demonstracao'){db.requireRole([]);update(db,'veiculos',db.need('veiculos',p.p_veiculo),{demonstracao:!!p.p_valor});data=null;}
    else if(name==='gerar_cenario_homologacao')data=demo(db,p);
    else data=rpc(db,name,p);
   }else throw new Error('Operação inválida.');
   result={data:data??null,error:null};
  }
  db.commit(req.requestId,result);
  if(db.trashPaths){for(const f of db.trashPaths)try{const removed=storage(db,{action:'remove',bucket:f.bucket||'laudo-fotos',paths:[f.path]});result.data.arquivos.removidos+=removed.length;result.data.arquivos.encontrados+=removed.length;if(!removed.length)result.data.arquivos.ausentes_antes++;}catch(e){result.data.arquivos.falhas.push({bucket:f.bucket,path:f.path,erro:e.message});result.data.arquivos.orfaos.push({bucket:f.bucket,path:f.path,erro:e.message});}Database.receipt(req.requestId,profile.id,result);}
  if(db.renamePhotos)try{renameQuotePhotos(db.renamePhotos.photos,db.renamePhotos.code);}catch(e){console.error('Pasta ainda precisa de renomeação: '+e.message);}
  return clone(result);
 }catch(e){console.error(e.stack||e.message);return {data:null,error:{message:String(e.message||e),code:e.code||'APPS_SCRIPT'}};}
 finally{lock.releaseLock();}
}
export function readBatch(requests){
 check(Array.isArray(requests)&&requests.length<=80,'Lote de consultas inválido.');
 const started=Date.now(),props=PropertiesService.getScriptProperties();
 const read=(config)=>{
  const db=new Database({readCache:true});db.config=config;const profile=authenticate(db,requests[0]?.token);
  check(requests.every(r=>r.token===requests[0]?.token),'Sessões distintas no mesmo lote.');
  const results=requests.map(req=>{try{
   if(req.op==='query'){check(req.query.action==='select','Este lote aceita apenas consultas.');return clone(query(db,req.query));}
   if(req.op==='storage'&&req.action==='read')return {data:storage(db,req),error:null};
   if(req.op==='session')return {data:sessionData(db),error:null};
   if(req.op==='rpc'&&READ_OPERATIONS.includes(req.name))return {data:req.name==='previa_reset_demonstracao'?previewCleanup(db):rpc(db,req.name,req.args||{}),error:null};
   throw new Error('Consulta inválida.');
  }catch(e){return {data:null,error:{message:e.message,code:e.code||'APPS_SCRIPT'}};}});
  check(!db.dirty.size,'Uma consulta tentou alterar dados.');
  return results;
 };
 try{
  // Readers can run together. A version check prevents exposing a partial write.
  const before=props.getProperties();
  if(!before.RB_PENDING){
   const result=read(before),after=props.getProperties();
   if(!after.RB_PENDING&&before.RB_DATA_REV===after.RB_DATA_REV){console.log(JSON.stringify({tipo:'consultas',pedidos:requests.length,ms:Date.now()-started,repetida:false}));return result;}
  }
  // A concurrent/interrupted commit requires the same recovery barrier as writes.
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try{Database.recover();const result=read(props.getProperties());console.log(JSON.stringify({tipo:'consultas',pedidos:requests.length,ms:Date.now()-started,repetida:true}));return result;}finally{lock.releaseLock();}
 }catch(e){return requests.map(()=>({data:null,error:{message:e.message,code:e.code||'APPS_SCRIPT'}}));}
}
export function install(){
 const lock=LockService.getScriptLock();lock.waitLock(30000);
 try{
  Database.recover();const db=new Database(),props=PropertiesService.getScriptProperties();
  const email=String(Session.getActiveUser().getEmail()||'').toLowerCase();check(email,'Não foi possível identificar a conta executora.');
  const owner=props.getProperty('RB_OWNER_EMAIL');check(owner===email,'Somente o proprietário configurado pode inicializar este ambiente.');
  for(const t of Object.keys(model))db.all(t);
  let p=db.all('profiles').find(p=>p.email===email);
  if(!p){p=insert(db,'profiles',{id:uuid(),email,nome:props.getProperty('RB_OWNER_NAME')||email,nome_completo:props.getProperty('RB_OWNER_NAME')||email,role:'ADMIN',perfil:'administrador',area:'admin',ativo:true});}
  db.profile=p;
  for(const [t,rows]of Object.entries(SEEDS)){
   const key=t==='config_sla'?'tipo_chamado':t==='config_alcadas'?'nivel':t==='capitais'?'uf':t==='tipos_equipamento_embarcado'?'nome':'id';
   for(const row of rows)if(!db.all(t).some(r=>r[key]===row[key]))insert(db,t,row);
  }
  const summary={modulos:Object.keys(structure.modules).length,tabelas:Object.keys(model).length,administrador:p.email,veiculos:db.all('veiculos').length};
  db.commit(uuid(),{data:summary,error:null});
  if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='processarRotinasRenoveBus'))ScriptApp.newTrigger('processarRotinasRenoveBus').timeBased().everyHours(1).create();
  props.setProperty('RB_INSTALLED_AT',props.getProperty('RB_INSTALLED_AT')||now());console.log(JSON.stringify(summary));return summary;
 }finally{lock.releaseLock();}
}
export function scheduled(){
 check(Session.getEffectiveUser().getEmail().toLowerCase()===PropertiesService.getScriptProperties().getProperty("RB_OWNER_EMAIL"),"Somente a conta proprietária executa as rotinas automáticas.");
 const lock=LockService.getScriptLock();lock.waitLock(30000);
 try{Database.recover();const db=new Database();db.profile=db.all('profiles').find(p=>p.ativo&&p.perfil==='administrador');check(db.profile,'Nenhum administrador ativo.');const result={alertasTransferencia:alerts(db),notificacoesSla:slaAlerts(db)};db.commit(uuid(),{data:result,error:null});console.log(JSON.stringify(result));return result;}finally{lock.releaseLock();}
}
export function diagnose(){
 const db=new Database();identify(db);db.requireRole([]);const summary={};for(const [key,m]of Object.entries(structure.modules))summary[key]={arquivo:PropertiesService.getScriptProperties().getProperty('RB_DB_'+key),tabelas:m.tabelas.map(t=>({tabela:t,linhas:db.all(t).length}))};console.log(JSON.stringify(summary));return summary;
}
