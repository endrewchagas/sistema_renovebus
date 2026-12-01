import {check,sha,canRead,canReadAttachment,uuid,areas} from './core.js';
import {byId} from './data.js';

function root(){return DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('RB_EVIDENCE_FOLDER'));}
function objectName(bucket,path){return 'rb_'+sha(bucket+'/'+path)+'.'+(path.split('.').pop()||'bin').toLowerCase();}
function locate(bucket,path){
 check(['laudo-fotos','documentos-restritos','avatares'].includes(bucket),'Pasta de arquivos inválida.');
 check(typeof path==='string'&&path.length<1000&&!path.includes('..'),'Caminho inválido.');
 const it=DriveApp.getFilesByName(objectName(bucket,path));while(it.hasNext()){const f=it.next();if(!f.isTrashed()){
  let meta;try{meta=JSON.parse(f.getDescription());}catch{continue;}
  if(meta.root===root().getId()&&meta.bucket===bucket&&meta.path===path)return {file:f,meta};
 }}return null;
}
function authorizeRead(db,meta,bucket,path){
 if(db.profile.perfil==='administrador'||meta.user===db.profile.id)return;
 if(bucket==='avatares')return;
 const a=db.all('anexos').find(a=>a.arquivo_url===path&&(a.bucket||'laudo-fotos')===bucket);
 check(a&&canReadAttachment(db,a),'Você não pode acessar este arquivo.');
}
function folder(name,key){const parent=root(),it=parent.getFolders();while(it.hasNext()){const f=it.next();if(!f.isTrashed()&&f.getDescription()===key)return f;}const f=parent.createFolder(name);f.setDescription(key);return f;}
export function storage(db,p){
 const bucket=p.bucket,path=p.path;check(['laudo-fotos','documentos-restritos','avatares'].includes(bucket),'Pasta inválida.');
 if(p.action==='upload'){
  check(db.profile.perfil!=='consulta','Perfil de consulta não pode enviar arquivos.');
  check(typeof path==='string'&&path.split('/')[0]===db.profile.id&&!path.includes('..'),'Caminho de upload não pertence à sua conta.');
  const contentType=String(p.contentType||''),types={'image/jpeg':['jpg','jpeg'],'image/png':['png'],'image/webp':['webp'],'application/pdf':['pdf']};
  check(types[contentType]&&types[contentType].includes(String(path.split('.').pop()).toLowerCase()),'Envie JPG, PNG, WEBP ou PDF.');
  check(typeof p.bytes==='string'&&p.bytes.length<=21*1024*1024,'Arquivo acima do limite de 15 MB.');
  const bytes=Utilities.base64Decode(p.bytes);check(bytes.length<=15*1024*1024,'Arquivo acima do limite de 15 MB.');
  const signature=bytes.slice(0,12).map(b=>(b+256)%256);check(contentType==='application/pdf'?String.fromCharCode(...signature.slice(0,5))==='%PDF-':contentType==='image/jpeg'?signature[0]===255&&signature[1]===216:contentType==='image/png'?signature.slice(0,4).join(',')==='137,80,78,71':String.fromCharCode(...signature.slice(8,12))==='WEBP','O conteúdo do arquivo não corresponde ao formato informado.');
  const parts=path.split('/'),entity=parts[2]||null;let name='Fotos de perfil',key='avatar-'+db.profile.id;
  if(bucket!=='avatares'){
   const c=db.find('chamados',entity);if(c){db.requireRole([...(areas[c.tipo]||[]),'comercial','gerente_comercial']);name=c.codigo;key='chamado-'+c.id;}
   else{const id=entity||parts[1],v=db.find('veiculos',id);check(v,'Veículo ou chamado não encontrado para o arquivo.');db.requireRole(['comercial','gerente_comercial','manutencao']);name='Veículo '+(v.prefixo_frota||v.placa);key=parts[1]==='chamados'?'pre-orcamento-'+v.id+'-'+(parts.length>4?parts[3]:db.profile.id):'veiculo-'+v.id;}
  }
  const existing=locate(bucket,path);check(!existing||p.upsert,'Este arquivo já existe.');if(existing){check(existing.meta.user===db.profile.id,'Arquivo de outro usuário.');existing.file.setTrashed(true);}
  const f=folder(name,key).createFile(Utilities.newBlob(bytes,contentType,objectName(bucket,path)));
  f.setDescription(JSON.stringify({root:root().getId(),bucket,path,user:db.profile.id,name:p.name||path.split('/').pop(),mime:contentType}));
  return {path,fullPath:bucket+'/'+path,id:f.getId()};
 }
 if(p.action==='read'){
  const obj=locate(bucket,path);check(obj,'Arquivo não encontrado.');authorizeRead(db,obj.meta,bucket,path);return {url:'data:'+obj.meta.mime+';base64,'+Utilities.base64Encode(obj.file.getBlob().getBytes()),name:obj.meta.name};
 }
 if(p.action==='remove'){
  const removed=[];for(const path of p.paths||[]){const obj=locate(bucket,path);if(obj){check(obj.meta.user===db.profile.id||db.profile.perfil==='administrador','Você não pode remover este arquivo.');obj.file.setTrashed(true);removed.push({name:path});}}return removed;
 }
 if(p.action==='list'){
  // Listagem usada apenas na conferência da limpeza; nunca enumera outros arquivos.
  db.requireRole([]);const candidate=(path?path+'/':'')+(p.search||''),obj=locate(bucket,candidate);return obj?[{name:p.search,id:obj.file.getId()}]:[];
 }
 throw new Error('Operação de arquivo inválida.');
}
export function renameQuotePhotos(photos,code){
 const folders=new Set();for(const path of photos){const obj=locate('laudo-fotos',path);if(!obj)continue;const it=obj.file.getParents();if(it.hasNext())folders.add(it.next().getId());}
 for(const id of folders)DriveApp.getFolderById(id).setName(code);
}
