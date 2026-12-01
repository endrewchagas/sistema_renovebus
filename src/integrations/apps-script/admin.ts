import {call} from './client';
export type UserRole='ADMIN'|'COMERCIAL'|'GERENTE_COMERCIAL'|'DIRETORIA'|'MANUTENCAO'|'DOCUMENTACAO'|'MULTAS_DEBITOS'|'FINANCEIRO'|'CONSULTA';
async function admin(action:string,input:any={}){const r=await call({op:'admin',action,args:input.data||input});if(r.error)throw new Error(r.error.message);return r.data;}
export const listUsers=()=>admin('list');
export const createUser=(x:any)=>admin('create',x);
export const updateUser=(x:any)=>admin('update',x);
export const deleteUser=(x:any)=>admin('delete',x);
export const resetUserPassword=(x:any)=>admin('reset',x);
