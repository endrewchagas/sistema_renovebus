import React from 'react';
import {createRoot} from 'react-dom/client';
import {RouterProvider,createMemoryHistory} from '@tanstack/react-router';
import {getRouter} from '@/router';
import '@/styles.css';
import {supabase} from './client';
import {installNavigationWarmup} from './navigation-warmup';
import type {Profile} from '@/hooks/use-profile';
async function main(){
 void supabase.auth.getSession().catch(()=>{/* The route handles session errors. */});
 const g=window.google;
 const location:any=await new Promise(resolve=>g?.script?.url?.getLocation?g.script.url.getLocation(resolve):resolve({hash:''}));
 const path=location.hash&&location.hash.startsWith('/')?location.hash:'/';
 const router=getRouter();const history=createMemoryHistory({initialEntries:[path]});router.update({...router.options,history});
 let stopWarmup:(()=>void)|undefined,warmedFor:string|undefined;
 router.subscribe('onResolved',()=>{
  const profile=router.options.context.queryClient.getQueryData<Profile|null>(['profile']);
  const key=profile?.ativo?profile.id+':'+profile.perfil:undefined;
  if(key===warmedFor)return;
  stopWarmup?.();stopWarmup=undefined;warmedFor=key;
  if(profile?.ativo)stopWarmup=installNavigationWarmup(profile.perfil,router.options.context.queryClient);
 });
 // Keep navigation inside the Apps Script sandbox. Initial deep links still
 // resolve from the Google URL; internal navigation uses the memory router.
 createRoot(document.getElementById('root')!).render(<React.StrictMode><RouterProvider router={router}/></React.StrictMode>);
}
main().catch(e=>{document.getElementById('root')!.textContent='Não foi possível abrir o sistema: '+e.message;});
