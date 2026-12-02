import {createFileRoute,useNavigate} from '@tanstack/react-router';
import {useEffect,useState} from 'react';
import {useQueryClient} from '@tanstack/react-query';
import {z} from 'zod';
import {supabase} from './client';
import {Logo} from '@/components/logo';
import {IlustracaoOnibusMonoline} from '@/components/ilustracao-onibus-monoline';
import {rotaInicial} from '@/lib/acessos';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
export const Route=createFileRoute('/auth')({validateSearch:z.object({redirect:z.string().optional().catch(undefined)}),component:Auth});
function Auth(){
 const [canSetup,setCanSetup]=useState(false);useEffect(()=>{supabase.auth.setupStatus().then((r:any)=>setCanSetup(!!r.data?.canSetup)).catch(()=>{});},[]);
 const nav=useNavigate(),qc=useQueryClient();const [error,setError]=useState(''),[loading,setLoading]=useState(false),[email,setEmail]=useState(''),[password,setPassword]=useState('');
 return <div className="min-h-screen grid lg:grid-cols-2 bg-background"><div className="hidden lg:flex bg-[#000038] items-center justify-center p-20"><IlustracaoOnibusMonoline className="w-full max-w-xl"/></div><main className="flex items-center justify-center p-8"><div className="w-full max-w-sm space-y-8"><Logo className="h-14"/><div><h1 className="text-2xl font-bold">Workflow de Vendas</h1><p className="text-muted-foreground mt-2">Veículos desmobilizados</p></div>
 <form className="space-y-5" onSubmit={async e=>{e.preventDefault();setLoading(true);setError('');try{await qc.cancelQueries();qc.clear();if(canSetup){const setup=await supabase.auth.setupAdmin({email,password});if(setup.error)throw setup.error;setCanSetup(false);}
 const r=await supabase.auth.signInWithPassword({email,password});if(r.error)throw r.error;setPassword('');await nav({to:rotaInicial(r.data.session.profile.perfil) as any});}catch(e:any){setError(e.message||'Não foi possível entrar.');}finally{setLoading(false);}}}>
 {canSetup&&<p className="text-sm text-muted-foreground">Configuração inicial: informe o e-mail e a senha que deseja usar como administrador. Esta etapa só está disponível para o proprietário do projeto.</p>}
 <div className="space-y-2"><Label htmlFor="login-email">E-mail</Label><Input id="login-email" type="email" autoComplete="username" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></div>
 <div className="space-y-2"><Label htmlFor="login-password">Senha</Label><Input id="login-password" type="password" autoComplete="current-password" required maxLength={128} value={password} onChange={e=>setPassword(e.target.value)}/></div>
 {error&&<p role="alert" className="text-destructive">{error}</p>}
 <button className="w-full rounded-lg bg-primary text-primary-foreground py-3 font-semibold disabled:opacity-60" disabled={loading}>{loading?'Validando acesso…':canSetup?'Criar acesso administrador':'Entrar'}</button></form>
 <p className="text-sm text-muted-foreground">Para criar uma conta ou recuperar sua senha, entre em contato com o administrador.</p></div></main></div>;
}
