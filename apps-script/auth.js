import {scrypt} from '@noble/hashes/scrypt.js';
import {hmac} from '@noble/hashes/hmac.js';
import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex,hexToBytes} from '@noble/hashes/utils.js';
import {check,uuid,mask} from './core.js';
const TTL=8*60*60*1000;
const props=()=>PropertiesService.getScriptProperties();
const utf8=s=>Uint8Array.from(Utilities.newBlob(String(s)).getBytes(),x=>x&255);
const digest=s=>bytesToHex(sha256(utf8(s)));
const mac=s=>{const key=props().getProperty('RB_AUTH_SECRET');check(key&&/^[a-f0-9]{64}$/.test(key),'Login aguardando configuração pelo proprietário.');return bytesToHex(hmac(sha256,hexToBytes(key),utf8(s)));};
const equal=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
const load=id=>JSON.parse(props().getProperty('RB_AUTH_USER_'+id)||'null');
const save=(id,r)=>props().setProperty('RB_AUTH_USER_'+id,JSON.stringify(r));
export function passwordRecord(password){
 check(typeof password==='string'&&password.length>=8&&password.length<=128,'A senha deve ter entre 8 e 128 caracteres.');
 const salt=mac('salt:'+uuid()+':'+Date.now()).slice(0,32);
 return {algorithm:'scrypt-16384-8-5',salt,hash:bytesToHex(scrypt(utf8(password),hexToBytes(salt),{N:16384,r:8,p:5,dkLen:32,maxmem:32*1024*1024})),sessions:[]};
}
function verify(password,r){return equal(bytesToHex(scrypt(utf8(password),hexToBytes(r.salt),{N:16384,r:8,p:5,dkLen:32,maxmem:32*1024*1024})),r.hash);}
export function setPassword(id,password){save(id,passwordRecord(password));}
export function revoke(id){const r=load(id);if(r){r.sessions=[];save(id,r);}}
function unauthorized(){const e=new Error('Sua sessão expirou. Entre novamente.');e.code='UNAUTHENTICATED';throw e;}
export function authenticate(db,token){
 if(typeof token!=='string'||token.length>250)return unauthorized();
 const parts=token.split('.');if(parts.length!==3||!equal(mac('session:'+parts[0]+'.'+parts[1]),parts[2]))return unauthorized();
 const r=load(parts[0]),session=r?.sessions?.find(s=>s.hash===digest(token));
 if(!session||session.expires<=Date.now())return unauthorized();
 const profile=db.all('profiles').find(p=>p.id===parts[0]);if(!profile?.ativo)return unauthorized();
 db.profile=profile;db.authToken=token;db.authExpires=session.expires;return profile;
}
export function sessionData(db){const p=db.profile;return {user:{id:p.id,email:p.email,user_metadata:{nome_completo:p.nome_completo||p.nome},app_metadata:{perfil:p.perfil,ativo:p.ativo,unidade:p.unidade}},access_token:db.authToken,token_type:'bearer',expires_at:Math.floor(db.authExpires/1000),profile:mask(db,'profiles',p)};}
export function authAction(db,req){
 check(['status','setup','login','logout','changePassword'].includes(req.action),'Operação de acesso inválida.');
 if(req.action==='status')return {configured:props().getProperty('RB_AUTH_ENABLED')==='1',canSetup:props().getProperty('RB_AUTH_ENABLED')!=='1'&&String(Session.getActiveUser().getEmail()).toLowerCase()===props().getProperty('RB_OWNER_EMAIL')};
 if(req.action==='setup'){initializeAuth(db,req.args||{});return authAction(db,{action:'login',args:req.args});}
 if(req.action==='login'){
  const {email,password}=req.args||{},normalized=String(email||'').trim().toLowerCase();
  check(normalized.length<=254&&typeof password==='string'&&password.length<=128,'E-mail ou senha inválidos.');
  const cache=CacheService.getScriptCache(),key='rb-login:'+digest(normalized),globalKey='rb-login-window:'+Math.floor(Date.now()/60000);
  const attempts=Number(cache.get(key)||0),total=Number(cache.get(globalKey)||0);
  check(attempts<5&&total<60,'Muitas tentativas. Aguarde alguns minutos e tente novamente.');
  cache.put(key,String(attempts+1),900);cache.put(globalKey,String(total+1),120);
  const p=db.all('profiles').find(p=>String(p.email).toLowerCase()===normalized),r=p&&load(p.id);
  // Unknown accounts do the same expensive verification; no account enumeration.
  const dummy={salt:'00000000000000000000000000000000',hash:'0'.repeat(64)};
  const valid=verify(password,r||dummy);
  check(p?.ativo&&r&&valid,'E-mail ou senha inválidos.');
  cache.remove(key);
  const nonce=uuid().replace(/-/g,'')+Date.now().toString(36),body=p.id+'.'+nonce,token=body+'.'+mac('session:'+body),expires=Date.now()+TTL;
  r.sessions=(r.sessions||[]).filter(s=>s.expires>Date.now()).slice(-4);r.sessions.push({hash:digest(token),expires});save(p.id,r);
  db.profile=p;db.authToken=token;db.authExpires=expires;return sessionData(db);
 }
 authenticate(db,req.token);
 if(req.action==='logout'){const r=load(db.profile.id);r.sessions=r.sessions.filter(s=>s.hash!==digest(req.token));save(db.profile.id,r);return {ok:true};}
 const r=load(db.profile.id);check(typeof req.args?.currentPassword==='string'&&req.args.currentPassword.length<=128&&verify(req.args.currentPassword,r),'Senha atual inválida.');
 setPassword(db.profile.id,req.args.password);return {ok:true,reautenticar:true};
}
/** Editor-only initialization: there is no public RPC to bootstrap credentials. */
export function initializeAuth(db,args){
 const p=props();check(String(Session.getActiveUser().getEmail()).toLowerCase()===p.getProperty('RB_OWNER_EMAIL'),'Somente o proprietário pode configurar o login.');
 check(!p.getProperty('RB_AUTH_ENABLED'),'O login já foi inicializado.');
 const profile=db.all('profiles').find(r=>String(r.email).toLowerCase()===p.getProperty('RB_OWNER_EMAIL'));
 check(profile?.ativo&&profile.perfil==='administrador','Administrador inicial não encontrado.');
 check(String(args.email||'').trim().toLowerCase()===profile.email.toLowerCase(),'Use o e-mail do administrador inicial.');
 check(typeof args.secret==='string'&&/^[a-f0-9]{64}$/.test(args.secret),'Chave de sessão inválida.');
 p.setProperty('RB_AUTH_SECRET',args.secret);
 setPassword(profile.id,args.password);p.setProperty('RB_AUTH_ENABLED','1');
 return {ok:true};
}

export function benchmarkAuth(){
 check(String(Session.getActiveUser().getEmail()).toLowerCase()===props().getProperty('RB_OWNER_EMAIL'),'Somente o proprietário pode verificar o ambiente.');
 const start=Date.now(),hash=bytesToHex(scrypt(utf8('RenoveBus-local-benchmark'),hexToBytes('00000000000000000000000000000000'),{N:16384,r:8,p:5,dkLen:32,maxmem:32*1024*1024}));
 return {ms:Date.now()-start,hash};
}
