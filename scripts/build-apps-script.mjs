import fs from 'node:fs/promises';
import path from 'node:path';
import {build} from 'vite';
import {rolldown} from 'rolldown';
const root=path.resolve(import.meta.dirname,'..');
await build({configFile:path.join(root,'vite.apps-script.config.ts')});
const out=path.join(root,'dist-apps-script');
let html=await fs.readFile(path.join(out,'app.html'),'utf8');
const js=(await fs.readdir(path.join(out,'assets'))).find(f=>/^app-.*\.js$/.test(f));
const css=(await fs.readdir(path.join(out,'assets'))).find(f=>/\.css$/.test(f));
const style=await fs.readFile(path.join(out,'assets',css),'utf8');
const script=('const renoveStyle=document.createElement("style");renoveStyle.textContent='+JSON.stringify(style)+';document.head.appendChild(renoveStyle);\n'+await fs.readFile(path.join(out,'assets',js),'utf8')).replace(/<\/script/gi,'<\\/script');
html=html.replace(/<script[^>]*src="[^"]+"[^>]*><\/script>/,()=>'<script type="module">'+script+'</script>');
// The original router exposes its stylesheet through SSR links. Our Google
// entry renders on the client, so Vite emits the CSS without a link in app.html.
html=html.replace(/<link[^>]*href="[^"]+\.css"[^>]*>/g,'');
if (!html.includes('renoveStyle.textContent=') || /(?:src|href)="\/assets\//.test(html)) throw new Error('O pacote precisa incorporar todos os recursos locais.');
await fs.writeFile(path.join(out,'RenoveBus.html'),html);
const bundler=await rolldown({input:path.join(root,'apps-script/main.js')});
await bundler.write({file:path.join(out,'RenoveBus.runtime.js'),format:'iife',name:'RenoveBus',minify:false});
await fs.copyFile(path.join(root,'apps-script/model.json'),path.join(out,'model.json'));
console.log('Aplicação incorporada:',html.length,'bytes');
