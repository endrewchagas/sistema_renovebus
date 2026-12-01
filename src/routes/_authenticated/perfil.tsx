import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { EntradaArquivo } from "@/components/entrada-arquivo";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { PageHeader } from "@/components/page-header";
import { useProfile } from "@/hooks/use-profile";
import { PERFIL_LABEL } from "@/lib/perfis";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/perfil")({
  head: () => ({
    meta: [
      { title: "Perfil — Workflow de Vendas" },
      { name: "description", content: "Edite seus dados de acesso, foto e contato." },
      { property: "og:title", content: "Perfil" },
      { property: "og:description", content: "Dados do usuário logado." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PerfilPage,
});

/** (11) 99999-9999 — máscara progressiva. */
function mascaraTelefone(valor: string) {
  const d = valor.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d.replace(/^(\d{0,2})/, "($1");
  if (d.length <= 6) return d.replace(/^(\d{2})(\d{0,4})/, "($1) $2");
  if (d.length <= 10) return d.replace(/^(\d{2})(\d{4})(\d{0,4})/, "($1) $2-$3");
  return d.replace(/^(\d{2})(\d{5})(\d{0,4})/, "($1) $2-$3");
}

function iniciais(nome: string | null | undefined, email: string) {
  const base = (nome || email || "").trim();
  if (!base) return "?";
  const partes = base.split(/[\s@.]+/).filter(Boolean);
  const letras = (partes[0]?.[0] ?? "") + (partes.length > 1 ? (partes[1][0] ?? "") : "");
  return letras.toUpperCase() || base[0].toUpperCase();
}

interface DadosPerfil {
  id: string;
  nome: string | null;
  telefone: string | null;
  avatar_url: string | null;
  unidade: string | null;
  ativo: boolean;
  email: string;
}

function PerfilPage() {
  const { data: profile } = useProfile();
  const qc = useQueryClient();

  const consulta = useQuery({
    queryKey: ["perfil-detalhe"],
    queryFn: async (): Promise<DadosPerfil | null> => {
      const { data: userRes } = await supabase.auth.getUser();
      const user = userRes.user;
      if (!user) return null;
      const { data } = await supabase
        .from("profiles")
        .select("id,nome,avatar_url,unidade,ativo")
        .eq("id", user.id)
        .maybeSingle();
      // Telefone não é legível no diretório interno: leitura própria via função dedicada.
      const { data: telefone } = await supabase.rpc("meu_telefone");
      return {
        id: user.id,
        nome: data?.nome ?? null,
        telefone: (telefone as string | null) ?? null,

        avatar_url: data?.avatar_url ?? null,
        unidade: data?.unidade ?? null,
        ativo: data?.ativo ?? true,
        email: user.email ?? "",
      };
    },
    staleTime: 60_000,
  });

  const dados = consulta.data;

  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [telefone, setTelefone] = useState("");
  const [unidade, setUnidade] = useState("");
  const [avatarPath, setAvatarPath] = useState<string | null>(null);
  const [avatarSrc, setAvatarSrc] = useState<string | null>(null);
  const [enviandoFoto, setEnviandoFoto] = useState(false);
  const [salvando, setSalvando] = useState(false);
  

  // Sugestões de unidade a partir das unidades operacionais ativas.
  const unidades = useQuery({
    queryKey: ["unidades-operacionais-ativas"],
    queryFn: async (): Promise<string[]> => {
      const { data } = await supabase
        .from("unidades_operacionais")
        .select("nome")
        .eq("ativo", true)
        .order("nome");
      return (data ?? []).map((u) => u.nome as string);
    },
    staleTime: 10 * 60_000,
  });

  useEffect(() => {
    if (!dados) return;
    setNome(dados.nome ?? "");
    setEmail(dados.email);
    setTelefone(dados.telefone ? mascaraTelefone(dados.telefone) : "");
    setUnidade(dados.unidade ?? "");
    setAvatarPath(dados.avatar_url);
  }, [dados]);

  // Bucket privado: a exibição usa URL assinada temporária.
  useEffect(() => {
    let ativo = true;
    if (!avatarPath) {
      setAvatarSrc(null);
      return;
    }
    void supabase.storage
      .from("avatares")
      .createSignedUrl(avatarPath, 3600)
      .then(({ data }) => {
        if (ativo) setAvatarSrc(data?.signedUrl ?? null);
      });
    return () => {
      ativo = false;
    };
  }, [avatarPath]);

  async function enviarFoto(arquivo: File) {
    if (!dados) return;
    if (!arquivo.type.startsWith("image/")) {
      toast.error("Selecione um arquivo de imagem.");
      return;
    }
    if (arquivo.size > 5 * 1024 * 1024) {
      toast.error("A imagem deve ter no máximo 5 MB.");
      return;
    }
    setEnviandoFoto(true);
    const ext = arquivo.name.split(".").pop()?.toLowerCase() || "jpg";
    const caminho = `${dados.id}/avatar-${Date.now()}.${ext}`;
    const { error: erroUpload } = await supabase.storage
      .from("avatares")
      .upload(caminho, arquivo, { upsert: true, contentType: arquivo.type });
    if (erroUpload) {
      setEnviandoFoto(false);
      toast.error("Não foi possível enviar a foto.");
      return;
    }
    const { error } = await supabase
      .from("profiles")
      .update({ avatar_url: caminho })
      .eq("id", dados.id);
    setEnviandoFoto(false);
    if (error) {
      toast.error("Foto enviada, mas não foi possível salvar no perfil.");
      return;
    }
    setAvatarPath(caminho);
    await qc.invalidateQueries({ queryKey: ["perfil-detalhe"] });
    await qc.invalidateQueries({ queryKey: ["avatar-perfil"] });
    toast.success("Foto de perfil atualizada.");
  }

  async function salvar() {
    if (!dados) return;
    const nomeLimpo = nome.trim();
    if (nomeLimpo.length < 3) {
      toast.error("Informe o nome completo (mínimo 3 caracteres).");
      return;
    }
    const digitos = telefone.replace(/\D/g, "");
    if (digitos && (digitos.length < 10 || digitos.length > 11)) {
      toast.error("Telefone inválido. Use (11) 99999-9999.");
      return;
    }
    const emailLimpo = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLimpo)) {
      toast.error("E-mail inválido.");
      return;
    }

    setSalvando(true);
    const { error } = await supabase
      .from("profiles")
      .update({
        nome: nomeLimpo,
        telefone: digitos ? telefone : null,
        unidade: unidade.trim() || null,
      })
      .eq("id", dados.id);
    if (error) {
      setSalvando(false);
      toast.error("Não foi possível salvar as alterações.");
      return;
    }

    let avisoEmail = false;
    if (emailLimpo.toLowerCase() !== dados.email.toLowerCase()) {
      const { error: erroEmail } = await supabase.auth.updateUser({ email: emailLimpo });
      if (erroEmail) {
        setSalvando(false);
        toast.error("Dados salvos, mas o e-mail não pôde ser alterado.");
        await qc.invalidateQueries({ queryKey: ["perfil-detalhe"] });
        return;
      }
      avisoEmail = true;
    }

    // A unidade viaja nas claims do token: renova a sessão para o cabeçalho
    // refletir o novo valor imediatamente.
    if ((unidade.trim() || null) !== (dados.unidade ?? null)) {
      await supabase.auth.refreshSession();
    }
    await qc.invalidateQueries({ queryKey: ["perfil-detalhe"] });
    await qc.invalidateQueries({ queryKey: ["profile"] });
    setSalvando(false);
    toast.success("Alterações salvas com sucesso.", {
      description: avisoEmail
        ? "Confirme o novo e-mail pelo link enviado para a caixa de entrada."
        : undefined,
    });
  }

  return (
    <div>
      <PageHeader title="Perfil" subtitle="Seus dados de acesso" back />
      {consulta.isLoading || !dados ? (
        <div className="text-sm text-muted-foreground">Carregando…</div>
      ) : (
        <Card className="p-4 sm:p-6">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
            <div className="flex flex-col items-center gap-3">
              <div className="relative">
                <Avatar className="h-24 w-24 border border-border">
                  {avatarSrc ? <AvatarImage src={avatarSrc} alt={`Foto de ${nome || "perfil"}`} /> : null}
                  <AvatarFallback className="bg-primary text-xl font-semibold text-primary-foreground">
                    {iniciais(nome, dados.email)}
                  </AvatarFallback>
                </Avatar>
                {enviandoFoto && (
                  <span className="absolute -bottom-1 -right-1 flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-sm">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  </span>
                )}
              </div>
              <EntradaArquivo
                accept="image/*"
                size="sm"
                desabilitado={enviandoFoto}
                rotuloArquivo="Trocar foto"
                rotuloCamera="Tirar foto"
                onArquivos={(f) => {
                  const a = Array.from(f)[0];
                  if (a) void enviarFoto(a);
                }}
              />
              <span className="text-xs text-muted-foreground">JPG ou PNG, até 5 MB</span>
            </div>

            <div className="grid flex-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label htmlFor="perfil-nome">Nome completo</Label>
                <Input
                  id="perfil-nome"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="Seu nome completo"
                  autoComplete="name"
                />
              </div>

              <div>
                <Label htmlFor="perfil-email">E-mail</Label>
                <Input
                  id="perfil-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nome@empresa.com.br"
                  autoComplete="email"
                />
              </div>

              <div>
                <Label htmlFor="perfil-telefone">Telefone</Label>
                <Input
                  id="perfil-telefone"
                  inputMode="tel"
                  value={telefone}
                  onChange={(e) => setTelefone(mascaraTelefone(e.target.value))}
                  placeholder="(11) 99999-9999"
                  autoComplete="tel"
                />
              </div>

              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Perfil
                </div>
                <div className="mt-2">
                  <Badge variant="secondary">
                    {profile ? PERFIL_LABEL[profile.perfil] : "—"}
                  </Badge>
                </div>
              </div>

              <div>
                <Label htmlFor="perfil-unidade">Unidade</Label>
                <Input
                  id="perfil-unidade"
                  value={unidade}
                  onChange={(e) => setUnidade(e.target.value)}
                  placeholder="Ex.: Matriz — Rio de Janeiro"
                  list="perfil-unidades"
                />
                <datalist id="perfil-unidades">
                  {(unidades.data ?? []).map((u) => (
                    <option key={u} value={u} />
                  ))}
                </datalist>
              </div>

              <div className="sm:col-span-2">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Status
                </div>
                <div className="mt-2">
                  <Badge variant={dados.ativo ? "aprovado" : "reprovado"}>
                    {dados.ativo ? "Ativo" : "Inativo"}
                  </Badge>
                </div>
              </div>

              <p className="text-xs text-muted-foreground sm:col-span-2">
                Perfil de acesso e situação são definidos pelo administrador.
              </p>
            </div>
          </div>

          <div className="mt-6 flex justify-end border-t border-border pt-4">
            <Button onClick={() => void salvar()} disabled={salvando}>
              {salvando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              Salvar alterações
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
