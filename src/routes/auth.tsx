import { z } from "zod";
import { rotaInicial } from "@/lib/acessos";
import type { Perfil } from "@/lib/perfis";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { profileQueryOptions } from "@/hooks/use-profile";
import { Logo } from "@/components/logo";
import { IlustracaoOnibusMonoline } from "@/components/ilustracao-onibus-monoline";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const searchSchema = z.object({
  redirect: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/auth")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Entrar — Workflow de Vendas" },
      {
        name: "description",
        content: "Acesse o Workflow de Venda de Veículos Desmobilizados.",
      },
      { property: "og:title", content: "Entrar — Workflow de Vendas" },
      {
        property: "og:description",
        content: "Acesse o Workflow de Venda de Veículos Desmobilizados.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

/** Autenticação da pessoa usuária. */
async function signIn(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

const NAVY = "#0B0A3D";
const TEAL = "#2E6E67";
const CORAL = "#EE5C5C";

function AuthPage() {
  const navigate = useNavigate();
  const { redirect: destinoDesejado } = Route.useSearch();
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [manterConectado, setManterConectado] = useState(true);
  const [loading, setLoading] = useState(false);
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [erroEmail, setErroEmail] = useState<string | null>(null);
  const [erroSenha, setErroSenha] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  // Recuperação de senha
  const [recuperarAberto, setRecuperarAberto] = useState(false);
  const [emailRecuperacao, setEmailRecuperacao] = useState("");
  const [enviandoRecuperacao, setEnviandoRecuperacao] = useState(false);
  const [avisoRecuperacao, setAvisoRecuperacao] = useState<string | null>(null);

  async function irParaMinhaTela() {
    const perfil = await qc.fetchQuery(profileQueryOptions()).catch(() => null);
    if (destinoDesejado && destinoDesejado.startsWith("/") && !destinoDesejado.startsWith("/auth")) {
      navigate({ to: destinoDesejado as never });
      return;
    }
    navigate({ to: rotaInicial((perfil as { perfil?: Perfil } | null)?.perfil) as never });
  }

  useEffect(() => {
    emailRef.current?.focus();
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) void irParaMinhaTela();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErroEmail(null);
    setErroSenha(null);
    const emailLimpo = email.trim();
    if (!emailLimpo) {
      setErroEmail("Informe o e-mail.");
      emailRef.current?.focus();
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLimpo)) {
      setErroEmail("Informe um e-mail válido.");
      emailRef.current?.focus();
      return;
    }
    if (!password) {
      setErroSenha("Informe a senha.");
      return;
    }
    setLoading(true);
    try {
      await signIn(emailLimpo, password);
      await irParaMinhaTela();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Falha ao autenticar";
      setErroSenha(/invalid login credentials/i.test(msg) ? "E-mail ou senha inválidos." : msg);
      emailRef.current?.focus();
    } finally {
      setLoading(false);
    }
  }

  async function enviarRecuperacao(e: React.FormEvent) {
    e.preventDefault();
    if (!emailRecuperacao.trim()) return;
    setEnviandoRecuperacao(true);
    try {
      await supabase.auth.resetPasswordForEmail(emailRecuperacao.trim(), {
        redirectTo: `${window.location.origin}/auth`,
      });
    } catch {
      /* resposta é sempre a mesma, para não revelar contas existentes */
    } finally {
      setEnviandoRecuperacao(false);
      setAvisoRecuperacao(
        "Se o e-mail estiver cadastrado, você receberá as instruções em instantes.",
      );
    }
  }

  const rotuloClasse =
    "mb-2 block text-[12px] font-semibold uppercase tracking-[0.1em] text-[#4A4A5C]";
  const campoClasse =
    "h-[52px] w-full rounded-[8px] border border-[#DCDCE4] bg-white px-4 text-[15px] text-[#0B0A3D] placeholder:text-[#9A9AA8] outline-none transition focus:border-[#2E6E67] focus:shadow-[0_0_0_3px_rgba(46,110,103,0.14)]";

  return (
    <div
      className="flex h-dvh w-full flex-col overflow-hidden lg:flex-row"
      style={{ fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif" }}
    >
      {/* Coluna esquerda */}
      <aside
        className="relative flex w-full shrink-0 flex-col justify-between overflow-hidden p-8 lg:h-full lg:w-[52%] lg:p-[56px]"
        style={{ backgroundColor: NAVY }}
      >
        {/* Barras na borda direita */}
        <div aria-hidden className="pointer-events-none absolute right-0 top-0 hidden lg:block">
          <div style={{ width: 120, height: 340, backgroundColor: TEAL }} />
          <div style={{ width: 120, height: 120, backgroundColor: CORAL }} />
        </div>
        {/* Círculo decorativo */}
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-[160px] -left-[160px] hidden rounded-full lg:block"
          style={{ width: 320, height: 320, border: "1px solid rgba(255,255,255,0.07)" }}
        />

        <div className="relative z-10 lg:max-w-[calc(100%-130px)]">
          <Logo className="h-[32px] lg:h-[44px]" alt="Logotipo institucional" />
        </div>

        <div className="relative z-10 hidden lg:block lg:max-w-[calc(100%-130px)]">
          <IlustracaoOnibusMonoline className="w-full max-w-[440px]" />
          <div className="mt-10 h-[3px] w-[52px]" style={{ backgroundColor: CORAL }} />
          <h2 className="mt-6 text-[46px] font-extrabold leading-[1.05] tracking-[-0.02em] text-white">
            Workflow de Venda
          </h2>
          <p className="mt-2 text-[17px] text-white/70">de Veículos Desmobilizados</p>
        </div>

        <div className="relative z-10 mt-4 flex items-center gap-2.5 lg:mt-0 lg:max-w-[calc(100%-130px)]">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: TEAL }} />
          <span className="text-[13px] text-white/60">Renove · Planejamento e Gestão</span>
        </div>
      </aside>

      {/* Coluna direita */}
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-[#FBFBFA] px-6 py-8 lg:w-[48%] lg:px-[72px] lg:py-[56px]">
        <div className="flex flex-1 items-center justify-center">
          <div className="w-full max-w-[420px]">
            <h1 className="text-[34px] font-bold tracking-[-0.02em] text-[#0B0A3D]">Entrar</h1>
            <p className="mt-2 text-[14.5px] text-[#6C6C7A]">
              Acesso restrito. Solicite credenciais ao Administrador.
            </p>

            <form onSubmit={submit} className="mt-8 flex flex-col gap-5" noValidate>
              <div>
                <label htmlFor="email" className={rotuloClasse}>
                  E-mail
                </label>
                <input
                  id="email"
                  ref={emailRef}
                  type="email"
                  autoComplete="email"
                  placeholder="nome@jca.com.br"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-invalid={!!erroEmail}
                  aria-describedby={erroEmail ? "erro-email" : undefined}
                  className={campoClasse}
                />
                {erroEmail && (
                  <p id="erro-email" className="mt-2 text-[13px]" style={{ color: CORAL }}>
                    {erroEmail}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="pwd" className={rotuloClasse}>
                  Senha
                </label>
                <div className="relative">
                  <input
                    id="pwd"
                    type={mostrarSenha ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    aria-invalid={!!erroSenha}
                    aria-describedby={erroSenha ? "erro-senha" : undefined}
                    className={`${campoClasse} pr-14`}
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarSenha((v) => !v)}
                    aria-label={mostrarSenha ? "Ocultar senha" : "Mostrar senha"}
                    className="absolute right-1.5 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-md text-[#6C6C7A] transition hover:text-[#0B0A3D] focus:outline-none focus:ring-2 focus:ring-[#2E6E67]"
                  >
                    {mostrarSenha ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
                {erroSenha && (
                  <p id="erro-senha" className="mt-2 text-[13px]" style={{ color: CORAL }}>
                    {erroSenha}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between">
                <label
                  htmlFor="manter"
                  className="flex cursor-pointer items-center gap-2 text-[13.5px] text-[#4A4A5C]"
                >
                  <input
                    id="manter"
                    type="checkbox"
                    checked={manterConectado}
                    onChange={(e) => setManterConectado(e.target.checked)}
                    className="h-4 w-4 rounded border-[#DCDCE4]"
                    style={{ accentColor: TEAL }}
                  />
                  Manter conectado
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setEmailRecuperacao(email);
                    setAvisoRecuperacao(null);
                    setRecuperarAberto(true);
                  }}
                  className="text-[13.5px] text-[#2E6E67] transition hover:text-[#0B0A3D]"
                >
                  Esqueci minha senha
                </button>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="mt-1 flex h-[54px] w-full items-center justify-center gap-2 rounded-[8px] bg-[#2E6E67] text-[16px] font-semibold text-white transition hover:bg-[#245852] active:bg-[#1E4A45] disabled:opacity-70"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />}
                {loading ? "Entrando…" : "Entrar"}
              </button>
            </form>
          </div>
        </div>

        <div className="mt-8 flex items-center justify-between text-[12px] text-[#9A9AA8]">
          <span>Desenvolvido por P&amp;G</span>
          <span>v1.0</span>
        </div>
      </main>

      <Dialog open={recuperarAberto} onOpenChange={setRecuperarAberto}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Recuperar senha</DialogTitle>
            <DialogDescription>
              Informe o e-mail cadastrado para receber as instruções de redefinição.
            </DialogDescription>
          </DialogHeader>
          {avisoRecuperacao ? (
            <p className="text-[14px] text-[#0B0A3D]">{avisoRecuperacao}</p>
          ) : (
            <form onSubmit={enviarRecuperacao} className="space-y-4" noValidate>
              <div>
                <label htmlFor="email-recuperacao" className={rotuloClasse}>
                  E-mail
                </label>
                <input
                  id="email-recuperacao"
                  type="email"
                  autoComplete="email"
                  value={emailRecuperacao}
                  onChange={(e) => setEmailRecuperacao(e.target.value)}
                  className={campoClasse}
                />
              </div>
              <DialogFooter>
                <button
                  type="submit"
                  disabled={enviandoRecuperacao}
                  className="flex h-[52px] w-full items-center justify-center gap-2 rounded-[8px] bg-[#2E6E67] text-[15px] font-semibold text-white disabled:opacity-70"
                >
                  {enviandoRecuperacao && (
                    <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                  )}
                  {enviandoRecuperacao ? "Enviando…" : "Enviar instruções"}
                </button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
