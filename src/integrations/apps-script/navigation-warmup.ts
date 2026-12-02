import {supabase,readGeneration} from './client';
import type {QueryClient} from '@tanstack/react-query';
import {podeAcessarRota} from '@/lib/acessos';
import type {Perfil} from '@/lib/perfis';

// Match the default list requests exactly; results retain server-side filtering.
type Seed=(key:readonly unknown[],value:unknown)=>void;
const tasks:Record<string,(seed:Seed)=>Promise<unknown>>={
 '/clientes':async(seed)=>{const r=await supabase.from('clientes').select('id, nome, tipo_cliente, documento, telefone, email, uf, etapa, vendedor_id, updated_at, vendedor:profiles!clientes_vendedor_id_fkey(nome, nome_completo), cliente_interesses(custo)').order('updated_at',{ascending:false}).limit(300);
  if(!r.error)seed(['clientes','lista',{busca:'',etapa:'__todas__',uf:'__todas__',vendedor:'__todos__'}],r.data||[]);
 },
 '/veiculos':async(seed)=>{const [facets,list]=await Promise.all([
  supabase.from('veiculos').select('filial, modelo').limit(5000),
  supabase.from('veiculos_seg').select('id, prefixo_frota, prefixo, placa, modelo, marca, ano_fabricacao, ano_modelo, quilometragem, filial, unidade, preco_ata, status_veiculo, responsavel_id, responsavel:profiles!veiculos_responsavel_profiles_fkey(nome_completo, nome)',{count:'exact'}).order('prefixo_frota',{ascending:true,nullsFirst:false}).range(0,24),
 ]);
  if(!facets.error)seed(['veiculos','facets'],{
   filiais:Array.from(new Set((facets.data||[]).map((r:any)=>r.filial).filter(Boolean))).sort(),
   modelos:Array.from(new Set((facets.data||[]).map((r:any)=>r.modelo).filter(Boolean))).sort(),
  });
  if(!list.error)seed(['veiculos','lista',{buscaDeb:'',status:'__todos__',filial:'__todos__',modelo:'__todos__',anoDe:'',anoAte:'',precoDe:'',precoAte:'',sortKey:'prefixo_frota',sortDir:'asc',page:1}],{rows:list.data||[],total:list.count||0});
 },
};
export function installNavigationWarmup(perfil:Perfil,qc:QueryClient){
 let stopped=false;const running=new Map<string,Promise<unknown>>();
 const warm=(path:string)=>{
  if(stopped||!tasks[path]||!podeAcessarRota(perfil,path)||running.has(path))return;
  const at=Date.now(),generation=readGeneration();
  const seed:Seed=(key,value)=>{
   // A late prefetch cannot overwrite newer data or a completed mutation.
   if(stopped||generation!==readGeneration()||(qc.getQueryState(key)?.dataUpdatedAt||0)>at)return;
   qc.setQueryData(key,value,{updatedAt:at});
  };
  const request=tasks[path](seed).catch(()=>{/* The page still has its normal error/retry path. */}).finally(()=>running.delete(path));
  running.set(path,request);
 };
 const intent=(event:Event)=>{
  const anchor=(event.target as Element)?.closest?.('a[href]');
  if(!anchor)return;
  try{warm(new URL(anchor.getAttribute('href')||'',window.location.href).pathname.replace(/\/$/,'')||'/');}catch{/* Ignore unrelated links. */}
 };
 document.addEventListener('pointerover',intent,{passive:true});document.addEventListener('focusin',intent);
 // Warm the two frequently used lists once, without blocking the first render.
 const timer=setTimeout(()=>{warm('/clientes');warm('/veiculos');},300);
 return ()=>{stopped=true;clearTimeout(timer);document.removeEventListener('pointerover',intent);document.removeEventListener('focusin',intent);};
}
