import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const html=await fs.readFile('dist-apps-script/RenoveBus.html','utf8');
const runtime=await fs.readFile('dist-apps-script/RenoveBus.runtime.js','utf8');
const payload=html.match(/<script id="rb-packed"[^>]*>([^<]+)<\/script>/);
assert.ok(payload,'Build compacto ausente; execute npm run build:apps-script.');
const source=gunzipSync(Buffer.from(payload[1],'base64')).toString();
const backend=(await fs.readFile('apps-script/workflow.js','utf8'))+'\n'+await fs.readFile('apps-script/main.js','utf8');
const ast=ts.createSourceFile('published-interface.js',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
const operations=new Set();let dynamic=0;
function visit(node){
 if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&node.expression.name.text==='rpc'){
  if(node.arguments[0]&&ts.isStringLiteralLike(node.arguments[0]))operations.add(node.arguments[0].text);else dynamic++;
 }
 ts.forEachChild(node,visit);
}
visit(ast);
assert.ok(operations.size>=25,'Inventário de operações incompleto.');assert.equal(dynamic,0,'Uma chamada dinâmica exige revisão explícita de cobertura.');
for(const name of operations)assert.match(backend,new RegExp('(?:name===[\'"]'+name+'[\'"]|\\b'+name+'\\s*:)'),'Operação sem adaptador: '+name);
assert.doesNotMatch(source,/https:\/\/[^\s"'<>]+\.supabase\.co/,'Endpoint legado no pacote.');
assert.ok(!source.includes('Esta operação ainda precisa ser migrada'),'Stub de migração no pacote.');
assert.ok(!source.includes('SUPABASE_SERVICE_ROLE_KEY'),'Credencial administrativa no pacote.');
const model=JSON.parse(await fs.readFile('apps-script/model.json','utf8')),schema=JSON.parse(await fs.readFile('apps-script/schema.json','utf8'));
const tables=Object.values(schema.modules).flatMap(m=>m.tabelas);
assert.equal(new Set(tables).size,51);assert.deepEqual([...tables].sort(),Object.keys(model).sort());
console.log(JSON.stringify({status:'OK',modulos:Object.keys(schema.modules).length,tabelas:tables.length,rpcsInterface:[...operations].sort(),rpcsComAdaptador:operations.size,chamadasDinamicas:dynamic,endpointLegado:false,stubMigracao:false,interfaceBytes:Buffer.byteLength(html),interfaceSha256:createHash('sha256').update(html).digest('hex'),runtimeSha256:createHash('sha256').update(runtime).digest('hex')},null,2));
