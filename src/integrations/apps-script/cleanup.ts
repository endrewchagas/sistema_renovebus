import {call} from './client';
export async function apagarDadosTeste(input:any){const r=await call({op:'cleanup',args:input.data||input});if(r.error)throw new Error(r.error.message);return r.data;}
