import {createFileRoute,useNavigate} from '@tanstack/react-router';
import {useState} from 'react';
import {z} from 'zod';
import {supabase} from './client';
import {Logo} from '@/components/logo';
import {IlustracaoOnibusMonoline} from '@/components/ilustracao-onibus-monoline';
import {rotaInicial} from '@/lib/acessos';
export const Route=createFileRoute('/auth')({validateSearch:z.object({redirect:z.string().optional().catch(undefined)}),component:Auth});
function Auth(){const nav=useNavigate();const [error,setError]=useState('');const [loading,setLoading]=useState(false);return <div className="min-h-screen grid lg:grid-cols-2 bg-background"><div className="hidden lg:flex bg-[#000038] items-center justify-center p-20"><IlustracaoOnibusMonoline className="w-full max-w-xl"/></div><main className="flex items-center justify-center p-8"><div className="w-full max-w-sm space-y-8"><Logo className="h-14"/><div><h1 className="text-2xl font-bold">Workflow de Vendas</h1><p className="text-muted-foreground mt-2">Veículos desmobilizados</p></div><button className="w-full rounded-lg bg-primary text-primary-foreground py-3 font-semibold" disabled={loading} onClick={async()=>{setLoading(true);setError('');try{const r=await supabase.auth.signInWithPassword();if(r.error)throw r.error;const s=await supabase.auth.getSession();const p=await supabase.from('profiles').select('perfil').eq('id',s.data.session.user.id).single();await nav({to:rotaInicial(p.data?.perfil) as any});}catch(e:any){setError(e.message);}finally{setLoading(false);}}}>{loading?'Validando acesso…':'Entrar com a conta Google'}</button>{error&&<p role="alert" className="text-destructive">{error}</p>}<p className="text-sm text-muted-foreground">Use a conta Google autorizada pelo administrador.</p></div></main></div>;}
