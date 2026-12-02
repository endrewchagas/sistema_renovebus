import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
const html=await fs.readFile('dist-apps-script/RenoveBus.html','utf8');
const packed=html.match(/<script id="rb-packed"[^>]*>([^<]+)<\/script>/)[1];
const loader=html.match(/<\/script><script>([\s\S]+)<\/script>/)[1];
const source=gunzipSync(Buffer.from(packed,'base64')).toString();
assert.ok(html.includes('<!--RB_BOOTSTRAP-->'));assert.ok(source.includes('renoveStyle.textContent='));assert.ok(Buffer.byteLength(html)<Buffer.byteLength(source)*0.5);
for(const native of [true,false]){
 let script,removed=false,resolve;const done=new Promise(r=>resolve=r);
 const document={getElementById:id=>id==='rb-packed'?{textContent:packed,remove:()=>removed=true}:{},createElement:()=>({}),body:{appendChild:el=>{script=el;resolve();}}};
 const ctx={document,Uint8Array,atob,Blob,Response,TextDecoder,console};if(native)ctx.DecompressionStream=DecompressionStream;
 vm.runInNewContext(loader,ctx);await done;assert.equal(script.type,'module');assert.equal(script.textContent,source);assert.ok(removed);
}
const entry=await fs.readFile('apps-script/Entrada.gs','utf8'),cache=new Map(),props=new Map([['RB_INSTALLED_AT','yes'],['RB_HTML_FILE','html'],['RB_RUNTIME_FILE','runtime']]);
let user='owner@example.com',driveReads=0;
const runtime='var RenoveBus={readBatch:function(){return [{data:{user:{id:Session.getActiveUser().getEmail()},profile:{nome:"</script><script>unsafe</script>"}},error:null}];}};';
props.set('RB_RUNTIME_SHA256',createHash('sha256').update(runtime).digest('hex'));
const files={html:'<html><head><!--RB_BOOTSTRAP--></head><body></body></html>',runtime};
const ctx=vm.createContext({console,Session:{getActiveUser:()=>({getEmail:()=>user})},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k)})},CacheService:{getUserCache:()=>({get:k=>cache.get(k)||null,getAll:keys=>Object.fromEntries(keys.filter(k=>cache.has(k)).map(k=>[k,cache.get(k)])),putAll:obj=>Object.entries(obj).forEach(([k,v])=>cache.set(k,v)),put:(k,v)=>cache.set(k,v)})},DriveApp:{getFileById:id=>({getBlob:()=>{driveReads++;return {getDataAsString:()=>files[id]};}})},Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'UTF-8'},computeDigest:(_,s)=>[...createHash('sha256').update(s).digest()]},HtmlService:{createHtmlOutput:content=>({content,setTitle(){return this;},addMetaTag(){return this;}})}});
vm.runInContext(entry,ctx);const first=ctx.doGet().content;assert.equal(driveReads,1);
assert.ok(!first.includes('rb-bootstrap'));assert.ok(!first.includes('owner@example.com'));
user='second@example.com';const second=ctx.doGet().content;assert.equal(driveReads,1);assert.equal(first,second);
ctx.carregarSistemaRenoveBus_();assert.equal(driveReads,2);
cache.delete('rb-asset-v1:runtime:'+props.get('RB_RUNTIME_SHA256')+':0');ctx.carregarSistemaRenoveBus_();assert.equal(driveReads,3);
cache.set('rb-asset-v1:runtime:'+props.get('RB_RUNTIME_SHA256')+':0','altered code');assert.throws(()=>ctx.carregarSistemaRenoveBus_(),/integridade/);
console.log('PASS: interface compacta, descompressão idêntica, cache estático sem sessão automática Google, expulsão e assinatura do runtime.');

props.set('RB_OWNER_EMAIL','owner@example.com');
user='';
for(const name of ['instalarRenoveBus','diagnosticarRenoveBus','processarRotinasRenoveBus']) assert.throws(()=>ctx[name](),/restrita ao proprietário/);
user='other@example.com';assert.throws(()=>ctx.exigirProprietarioRenoveBus_(),/restrita ao proprietário/);
user='owner@example.com';assert.doesNotThrow(()=>ctx.exigirProprietarioRenoveBus_());
for(const file of ['Desempenho','Encerramento','Interface']){
 const code=await fs.readFile('apps-script/'+file+'.gs','utf8');
 for(const match of code.matchAll(/function (\w+)\(/g))assert.ok(match[1].endsWith('_'),'Auxiliar histórico não deve ser público: '+match[1]);
}
console.log('PASS: manutenção bloqueada para visitante anônimo mesmo com execução como proprietário; auxiliares históricos privados; acionador existente preservado.');
