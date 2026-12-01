import {call} from './client';
export type ImportRow=Record<string,any>;
export async function importarVeiculos(input:any){const r=await call({op:'import',args:input.data||input});if(r.error)throw new Error(r.error.message);return r.data;}
export const importarVeiculosLote=importarVeiculos;
