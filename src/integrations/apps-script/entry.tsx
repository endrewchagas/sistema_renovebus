import React from 'react';
import {createRoot} from 'react-dom/client';
import {RouterProvider,createMemoryHistory} from '@tanstack/react-router';
import {getRouter} from '@/router';
import '@/styles.css';
async function main(){
 const g=window.google;
 const location:any=await new Promise(resolve=>g?.script?.url?.getLocation?g.script.url.getLocation(resolve):resolve({hash:''}));
 const path=location.hash&&location.hash.startsWith('/')?location.hash:'/';
 const router=getRouter();const history=createMemoryHistory({initialEntries:[path]});router.update({history});
 // Keep navigation inside the Apps Script sandbox. Initial deep links still
 // resolve from the Google URL; internal navigation uses the memory router.
 createRoot(document.getElementById('root')!).render(<React.StrictMode><RouterProvider router={router}/></React.StrictMode>);
}
main().catch(e=>{document.getElementById('root')!.textContent='Não foi possível abrir o sistema: '+e.message;});
