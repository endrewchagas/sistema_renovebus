import { modoVisualizacaoAtivo } from '@/lib/modo-visualizacao';
import READ_OPERATIONS from '../../../apps-script/read-operations.json';

declare global { interface Window {google?:any} }
type Result = {data:any;error:any;count?:number|null};
const listeners = new Set<(event:string,session:any)=>void>();
let sessionPromise:Promise<any>|null=null;
let signedOut=false;
let sessionAt=0;
const TOKEN_KEY='rb.session.v1';
let token='';
try{token=sessionStorage.getItem(TOKEN_KEY)||'';}catch{}
function saveToken(value:string){token=value;try{if(value)sessionStorage.setItem(TOKEN_KEY,value);else sessionStorage.removeItem(TOKEN_KEY);}catch{}}
function expire(){saveToken('');sessionPromise=null;sessionAt=0;clearReads();listeners.forEach(fn=>fn('SIGNED_OUT',null));}
function checked(result:Result,usedToken:string){if(result.error?.code==='UNAUTHENTICATED'&&usedToken===token)expire();return result;}
let readEpoch=0;
export const readGeneration=()=>readEpoch;
const readResults=new Map<string,{until:number,value:Result}>();
const pendingReads=new Map<string,Promise<Result>>();
function clearReads(){readEpoch++;readResults.clear();pendingReads.clear();}
function stable(value:any):any{return Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().filter(k=>value[k]!==undefined).map(k=>[k,stable(value[k])])):value;}
function readKey(request:any){return JSON.stringify(stable(request));}
function copy<T>(value:T):T{return JSON.parse(JSON.stringify(value));}
function read(request:any):Promise<Result>{
 if(request.op==='session'||request.op==='storage'||request.op==='query'&&request.query.table==='profiles')return enqueue({...request,requestId:crypto.randomUUID()});
 const key=readKey(request),cached=readResults.get(key);
 if(cached&&cached.until>Date.now())return Promise.resolve(copy(cached.value));
 readResults.delete(key);
 let promise=pendingReads.get(key);
 if(!promise){
  const epoch=readEpoch;
  promise=enqueue({...request,requestId:crypto.randomUUID()}).then(result=>{
   if(epoch===readEpoch&&!result.error&&JSON.stringify(result).length<200000){
    while(readResults.size>=80)readResults.delete(readResults.keys().next().value!);
    readResults.set(key,{until:Date.now()+30000,value:copy(result)});
   }
   return result;
  }).finally(()=>{if(pendingReads.get(key)===promise)pendingReads.delete(key);});
  pendingReads.set(key,promise);
 }
 return promise.then(copy);
}
const readRpc=new Set(READ_OPERATIONS);
let queue:Array<{request:any;resolve:(r:Result)=>void;reject:(e:Error)=>void}>=[];
let timer:ReturnType<typeof setTimeout>|undefined;
function flush(){
 timer=undefined;
 const batch=queue.splice(0,80);
 if(queue.length)timer=setTimeout(flush,8);
 const run=window.google?.script?.run;
 if(!run){batch.forEach(x=>x.reject(new Error('Abra o endereço da implantação do Apps Script.')));return;}
 run.withSuccessHandler((results:Result[])=>batch.forEach((x,i)=>x.resolve(results[i]||{data:null,error:{message:'Resposta de consulta incompleta.'}})))
  .withFailureHandler((e:any)=>batch.forEach(x=>x.reject(new Error(e?.message||String(e)))))
  .laudoConsultas(batch.map(x=>x.request));
}
function enqueue(request:any):Promise<Result>{const usedToken=token;return new Promise<Result>((resolve,reject)=>{
 queue.push({request:{...request,token:usedToken},resolve,reject});if(!timer)timer=setTimeout(flush,8);
}).then(r=>checked(r,usedToken));}
export function call(request:any):Promise<Result>{
 const id=crypto.randomUUID(),usedToken=token;
 const writing=request.op==='query'?request.query.action!=='select':request.op==='rpc'?!readRpc.has(request.name):request.op==='storage'?['upload','remove'].includes(request.action):request.op==='admin'?request.action!=='list':['import','cleanup'].includes(request.op);
 if(writing&&modoVisualizacaoAtivo())return Promise.resolve({data:null,error:{message:'Modo de visualização: ações de escrita estão bloqueadas.'}});
 if(request.op==='session'||request.op==='query'&&request.query.action==='select'||request.op==='storage'&&request.action==='read'||request.op==='rpc'&&readRpc.has(request.name))return read(request);
 if(writing)clearReads();
 return new Promise((resolve,reject)=>{
  const run=window.google?.script?.run;
  if(!run){reject(new Error('Abra este sistema pelo endereço da implantação do Apps Script.'));return;}
  run.withSuccessHandler((value:any)=>{if(writing){clearReads();if(request.op==='admin'||request.op==='query'&&request.query.table==='profiles'){sessionPromise=null;sessionAt=0;}}resolve(checked(value,usedToken));}).withFailureHandler((e:any)=>{if(writing)clearReads();reject(new Error(e?.message||String(e)));}).laudoApi({...request,requestId:id,token:usedToken});
 });
}
class Query implements PromiseLike<Result>{
 q:any; pending:Promise<Result>|null=null;
 constructor(table:string){this.q={table,action:'select',columns:'*',filters:[],order:[]};}
 select(columns='*',options:any={}){this.q.columns=columns;this.q.returning=true;this.q.count=options.count;this.q.head=options.head;return this;}
 insert(values:any){this.q.action='insert';this.q.values=values;this.q.returning=false;return this;}
 update(values:any){this.q.action='update';this.q.values=values;this.q.returning=false;return this;}
 upsert(values:any,options:any={}){this.q.action='upsert';this.q.values=values;this.q.conflict=options.onConflict;this.q.returning=false;return this;}
 delete(){this.q.action='delete';this.q.returning=false;return this;}
 f(column:string,op:string,value:any){this.q.filters.push({column,op,value});return this;}
 eq(c:string,v:any){return this.f(c,'eq',v);} neq(c:string,v:any){return this.f(c,'neq',v);}
 in(c:string,v:any){return this.f(c,'in',v);} is(c:string,v:any){return this.f(c,'is',v);}
 gte(c:string,v:any){return this.f(c,'gte',v);} lte(c:string,v:any){return this.f(c,'lte',v);}
 gt(c:string,v:any){return this.f(c,'gt',v);} lt(c:string,v:any){return this.f(c,'lt',v);}
 like(c:string,v:any){return this.f(c,'like',v);} ilike(c:string,v:any){return this.f(c,'ilike',v);}
 not(c:string,op:string,v:any){return this.f(c,'not.'+op,v);}
 or(value:string){return this.f('','or',value);}
 match(values:any){Object.entries(values).forEach(([c,v])=>this.eq(c,v));return this;}
 order(column:string,opts:any={}){this.q.order.push({column,...opts});return this;}
 limit(n:number){this.q.limit=n;return this;}
 range(from:number,to:number){this.q.offset=from;this.q.limit=to-from+1;return this;}
 single(){this.q.single='required';return this;} maybeSingle(){this.q.single='maybe';return this;}
 then<TResult1=Result,TResult2=never>(ok?:((v:Result)=>TResult1|PromiseLike<TResult1>)|null,bad?:((reason:any)=>TResult2|PromiseLike<TResult2>)|null):PromiseLike<TResult1|TResult2>{
  this.pending??=call({op:'query',query:this.q});return this.pending.then(ok,bad);
 }
}
async function session(){
 if(signedOut||!token)return null;
 sessionPromise??=call({op:'session'}).then(r=>{if(r.error){if(r.error.code==='UNAUTHENTICATED')return null;throw new Error(r.error.message);}sessionAt=Date.now();return r.data;}).catch(e=>{sessionPromise=null;throw e;});
 return sessionPromise;
}
async function dataUrl(file:Blob){return new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsDataURL(file);});}
function objectUrl(data:string){if(!data.startsWith('data:'))return data;const [header,body]=data.split(',');const bytes=Uint8Array.from(atob(body),c=>c.charCodeAt(0));return URL.createObjectURL(new Blob([bytes],{type:/data:([^;]+)/.exec(header)?.[1]||'application/octet-stream'}));}
class Storage{
 constructor(public bucket:string){}
 async upload(path:string,file:File|Blob,options:any={}){
  return call({op:'storage',action:'upload',bucket:this.bucket,path,name:'name' in file?file.name:path.split('/').pop(),contentType:options.contentType||file.type,bytes:(await dataUrl(file)).split(',')[1],upsert:options.upsert||false});
 }
 async createSignedUrls(paths:string[]){
  const results=await Promise.all(paths.map(path=>call({op:'storage',action:'read',bucket:this.bucket,path})));
  const failed=results.find(r=>r.error);if(failed)return failed;
  return {data:results.map((r,i)=>({path:paths[i],signedUrl:objectUrl(r.data.url)})),error:null};
 }
 async createSignedUrl(path:string){const r=await this.createSignedUrls([path]);return {data:r.data?.[0]||null,error:r.error};}
 getPublicUrl(path:string){return {data:{publicUrl:path}};}
 async remove(paths:string[]){return call({op:'storage',action:'remove',bucket:this.bucket,paths});}
 async list(path:string,options:any={}){return call({op:'storage',action:'list',bucket:this.bucket,path,search:options.search});}
 async download(path:string){const r=await call({op:'storage',action:'read',bucket:this.bucket,path});return {data:r.error?null:await fetch(r.data.url).then(r=>r.blob()),error:r.error};}
}
export const supabase:any={
 from:(table:string)=>new Query(table),
 rpc:(name:string,args:any={})=>call({op:'rpc',name,args}),
 storage:{from:(bucket:string)=>new Storage(bucket)},
 auth:{
  getSession:async()=>({data:{session:await session()},error:null}),
  getCurrentProfile:async()=>{if(Date.now()-sessionAt>5*60_000&&sessionAt){sessionPromise=null;clearReads();}return {data:(await session())?.profile||null,error:null};},
  getUser:async()=>({data:{user:(await session())?.user||null},error:null}),
  refreshSession:async()=>{sessionPromise=null;clearReads();return {data:{session:await session()},error:null};},
  onAuthStateChange:(fn:any)=>{listeners.add(fn);return {data:{subscription:{unsubscribe:()=>listeners.delete(fn)}}};},
  setupStatus:()=>call({op:'auth',action:'status'}),
  setupAdmin:async(args:any)=>{const bytes=crypto.getRandomValues(new Uint8Array(32));return call({op:'auth',action:'setup',args:{...args,secret:Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')}});},
  signInWithPassword:async(args:any)=>{const r=await call({op:'auth',action:'login',args});if(r.error)return {data:{session:null},error:r.error};clearReads();saveToken(r.data.access_token);signedOut=false;sessionAt=Date.now();sessionPromise=Promise.resolve(r.data);listeners.forEach(fn=>fn('SIGNED_IN',r.data));return {data:{session:r.data},error:null};},
  signOut:async()=>{try{if(token)await call({op:'auth',action:'logout'});}finally{signedOut=true;expire();}return {error:null};},
  updateUser:async({email}:any)=>{const s=await session();return {data:{user:s?.user},error:email&&email!==s?.user?.email?{message:'Solicite ao administrador a alteração do e-mail de acesso.'}:null};},
  resetPasswordForEmail:async()=>({error:{message:'Solicite ao administrador a redefinição da senha de acesso.'}}),
 },
};
