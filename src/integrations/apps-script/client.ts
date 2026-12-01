import { modoVisualizacaoAtivo } from '@/lib/modo-visualizacao';

declare global { interface Window {google?:any} }
type Result = {data:any;error:any;count?:number|null};
const listeners = new Set<(event:string,session:any)=>void>();
let sessionPromise:Promise<any>|null=null;
let signedOut=false;
const readRpc=/^(pode_|has_|tem_|is_|get_|perfil_|previa_|total_|valor_|chamado_tipo_perfis|cliente_gestao|oportunidade_do_veiculo|distancia_entrega|meu_telefone)/;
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
function enqueue(request:any):Promise<Result>{return new Promise((resolve,reject)=>{
 queue.push({request,resolve,reject});if(!timer)timer=setTimeout(flush,8);
});}
export function call(request:any):Promise<Result>{
 const id=crypto.randomUUID();
 const writing=request.op==='query'?request.query.action!=='select':request.op==='rpc'?!readRpc.test(request.name):request.op==='storage'?['upload','remove'].includes(request.action):request.op==='admin'?request.action!=='list':['import','cleanup'].includes(request.op);
 if(writing&&modoVisualizacaoAtivo())return Promise.resolve({data:null,error:{message:'Modo de visualização: ações de escrita estão bloqueadas.'}});
 if(request.op==='session'||request.op==='query'&&request.query.action==='select'||request.op==='storage'&&request.action==='read')return enqueue({...request,requestId:id});
 return new Promise((resolve,reject)=>{
  const run=window.google?.script?.run;
  if(!run){reject(new Error('Abra este sistema pelo endereço da implantação do Apps Script.'));return;}
  run.withSuccessHandler((value:any)=>resolve(value)).withFailureHandler((e:any)=>reject(new Error(e?.message||String(e)))).laudoApi({...request,requestId:id});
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
 if(signedOut)return null;
 sessionPromise??=call({op:'session'}).then(r=>{if(r.error)throw new Error(r.error.message);return r.data;}).catch(e=>{sessionPromise=null;throw e;});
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
  const data:any[]=[];for(const path of paths){const r=await call({op:'storage',action:'read',bucket:this.bucket,path});if(r.error)return r;data.push({path,signedUrl:objectUrl(r.data.url)});}return {data,error:null};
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
  getUser:async()=>({data:{user:(await session())?.user||null},error:null}),
  refreshSession:async()=>{sessionPromise=null;return {data:{session:await session()},error:null};},
  onAuthStateChange:(fn:any)=>{listeners.add(fn);return {data:{subscription:{unsubscribe:()=>listeners.delete(fn)}}};},
  signInWithPassword:async()=>{signedOut=false;sessionPromise=null;const s=await session();listeners.forEach(fn=>fn('SIGNED_IN',s));return {data:{session:s},error:null};},
  signOut:async()=>{signedOut=true;sessionPromise=null;listeners.forEach(fn=>fn('SIGNED_OUT',null));return {error:null};},
  updateUser:async({email}:any)=>{const s=await session();return {data:{user:s?.user},error:email&&email!==s?.user?.email?{message:'O e-mail de acesso é o da conta Google. Troque de conta no Google para usar outro endereço.'}:null};},
  resetPasswordForEmail:async()=>({error:{message:'A senha é gerenciada pela sua conta Google.'}}),
 },
};
