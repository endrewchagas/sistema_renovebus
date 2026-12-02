import {gunzipSync} from 'fflate';
async function loadInterface(){
 const packed=document.getElementById('rb-packed');
 const bytes=Uint8Array.from(atob(packed.textContent.trim()),c=>c.charCodeAt(0));
 let source;
 if(typeof DecompressionStream!=='undefined')try{
  source=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
 }catch{/* Compatibility path below uses the same bundled payload. */}
 source??=new TextDecoder().decode(gunzipSync(bytes));
 const script=document.createElement('script');script.type='module';script.textContent=source;
 document.body.appendChild(script);packed.remove();
}
loadInterface().catch(e=>{document.getElementById('root').textContent='Não foi possível carregar a interface. Atualize a página. '+e.message;});
