import { useId, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trash2, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useProfile } from "@/hooks/use-profile";
import { podeEditar } from "@/lib/perfis";
import { uploadComprovante, bucketDaOrigem } from "@/lib/comprovantes";
import { AnexoVisualizador } from "@/components/anexo-visualizador";
import { EntradaArquivo } from "@/components/entrada-arquivo";
import { comprimirImagem } from "@/lib/comprimir-imagem";
import { invalidarProcesso } from "@/lib/invalidar";

const DESTINOS: { valor: string; rotulo: string }[] = [
  { valor: "DEVOLVIDO_ESTOQUE", rotulo: "Devolvido ao estoque" },
  { valor: "REINSTALADO_OUTRO_VEICULO", rotulo: "Reinstalado em outro veículo" },
  { valor: "DESCARTADO_POR_AVARIA", rotulo: "Descartado por avaria" },
];

export function ChamadoEmbarcadosForm({
  chamadoId,
  concluido,
}: {
  chamadoId: string;
  concluido: boolean;
}) {
  const qc = useQueryClient();
  const { data: profile } = useProfile();
  const editavel = podeEditar(profile?.perfil, "manutencao") && !concluido;
  const uid = useId();
  const [busy, setBusy] = useState(false);
  const [comentario, setComentario] = useState("");
  const [enviando, setEnviando] = useState<string | null>(null);
  const [novoTipo, setNovoTipo] = useState("");

  const dados = useQuery({
    queryKey: ["chamado", chamadoId, "embarcados"],
    queryFn: async () => {
      const { data: info } = await supabase
        .from("chamado_embarcados_info")
        .select("chamado_id,data_retirada,responsavel_tecnico_id,sem_equipamento_embarcado,justificativa_sem_equipamento")
        .eq("chamado_id", chamadoId)
        .maybeSingle();

      const { data: itens, error } = await supabase
        .from("embarcado_itens")
        .select("id,tipo_equipamento_id,retirado,identificacao,destino,justificativa_nao_retirado,observacao")
        .eq("chamado_id", chamadoId)
        .order("criado_em", { ascending: true });
      if (error) throw error;
      const rows = itens ?? [];

      const fotos: Record<string, { anexoId: string; caminho: string; nome: string | null }[]> = {};
      if (rows.length) {
        const { data: links } = await supabase
          .from("embarcado_item_anexos")
          .select("embarcado_item_id,anexo_id")
          .in("embarcado_item_id", rows.map((r: any) => r.id));
        const anexoIds = Array.from(new Set((links ?? []).map((l: any) => l.anexo_id)));
        const porAnexo: Record<string, any> = {};
        if (anexoIds.length) {
          const { data: ax } = await supabase
            .from("anexos")
            .select("id,arquivo_url,nome_arquivo")
            .in("id", anexoIds);
          (ax ?? []).forEach((a: any) => (porAnexo[a.id] = a));
        }
        (links ?? []).forEach((l: any) => {
          const a = porAnexo[l.anexo_id];
          if (!a) return;
          fotos[l.embarcado_item_id] ??= [];
          fotos[l.embarcado_item_id].push({ anexoId: a.id, caminho: a.arquivo_url, nome: a.nome_arquivo });
        });
      }

      const { data: tipos } = await supabase
        .from("tipos_equipamento_embarcado")
        .select("id,nome,ativo,ordem")
        .order("ordem")
        .order("nome");

      const { data: tecnicos } = await supabase
        .from("profiles")
        .select("id,nome,nome_completo,perfil,ativo")
        .eq("ativo", true)
        .in("perfil", ["manutencao", "administrador"] as never)
        .order("nome");

      return { info: info ?? null, rows, fotos, tipos: tipos ?? [], tecnicos: tecnicos ?? [] };
    },
  });

  const refresh = () =>
    Promise.all([qc.invalidateQueries({ queryKey: ["chamado", chamadoId] }), invalidarProcesso(qc)]);

  async function patchInfo(values: Record<string, unknown>) {
    const { error } = await supabase
      .from("chamado_embarcados_info")
      .upsert({ chamado_id: chamadoId, ...values } as never, { onConflict: "chamado_id" });
    if (error) return toast.error(error.message);
    refresh();
  }

  async function patchItem(id: string, values: Record<string, unknown>) {
    const { error } = await supabase.from("embarcado_itens").update(values as never).eq("id", id);
    if (error) return toast.error(error.message);
    refresh();
  }

  async function adicionarItem() {
    if (!novoTipo) return toast.error("Escolha o tipo de equipamento a acrescentar.");
    const { error } = await supabase
      .from("embarcado_itens")
      .insert({ chamado_id: chamadoId, tipo_equipamento_id: novoTipo, retirado: false } as never);
    if (error) return toast.error(error.message);
    setNovoTipo("");
    toast.success("Equipamento acrescentado à lista.");
    refresh();
  }

  async function removerItem(id: string) {
    const { error } = await supabase.from("embarcado_itens").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Equipamento removido da lista.");
    refresh();
  }

  async function anexarFoto(itemId: string, bruto: File | null) {
    if (!bruto || !profile) return;
    setEnviando(itemId);
    try {
      const file = await comprimirImagem(bruto);
      const path = await uploadComprovante(file, profile.id, chamadoId);
      const { data: anexo, error } = await supabase
        .from("anexos")
        .insert({
          entidade_tipo: "embarcado_item",
          entidade_id: itemId,
          arquivo_url: path,
          tipo: "FOTO",
          legenda: file.name,
          nome_arquivo: file.name,
          tamanho_bytes: file.size,
          origem: "FOTO_EMBARCADOS",
          bucket: bucketDaOrigem("FOTO_EMBARCADOS"),
          enviado_por: profile.id,
        } as never)
        .select("id")
        .single();
      if (error) throw error;
      const { error: erroLink } = await supabase
        .from("embarcado_item_anexos")
        .insert({ embarcado_item_id: itemId, anexo_id: (anexo as any).id } as never);
      if (erroLink) throw erroLink;
      toast.success("Evidência anexada ao equipamento.");
      refresh();
    } catch (e: any) {
      toast.error(e.message ?? "Falha ao anexar a foto.");
    } finally {
      setEnviando(null);
    }
  }

  async function concluir() {
    setBusy(true);
    const { error } = await supabase.rpc("concluir_retirada_embarcados" as never, {
      p_chamado: chamadoId,
      p_comentario: comentario || null,
    } as never);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Retirada de equipamentos embarcados concluída.");
    setComentario("");
    invalidarProcesso(qc);
  }

  const info: any = dados.data?.info;
  const rows: any[] = dados.data?.rows ?? [];
  const fotos = dados.data?.fotos ?? {};
  const tipos: any[] = dados.data?.tipos ?? [];
  const tecnicos: any[] = dados.data?.tecnicos ?? [];
  const semEquipamento = Boolean(info?.sem_equipamento_embarcado);
  const nomeTipo = (id: string | null) =>
    tipos.find((t) => t.id === id)?.nome ?? "Equipamento não cadastrado";

  const retiradosSemFoto = rows.filter(
    (i) => i.retirado && (fotos[i.id] ?? []).length === 0,
  ).length;
  const motivoBloqueio = semEquipamento
    ? String(info?.justificativa_sem_equipamento ?? "").trim() === ""
      ? "Justifique por que o veículo não possuía equipamento embarcado."
      : undefined
    : !info?.data_retirada
      ? "Informe a data da retirada."
      : !info?.responsavel_tecnico_id
        ? "Informe o responsável técnico."
        : rows.length === 0
          ? "Nenhum equipamento listado."
          : retiradosSemFoto > 0
            ? `${retiradosSemFoto} equipamento(s) retirado(s) sem evidência fotográfica.`
            : rows.some((i) => i.retirado && String(i.identificacao ?? "").trim() === "")
              ? "Existem equipamentos retirados sem identificação."
              : rows.some((i) => i.retirado && !i.destino)
                ? "Existem equipamentos retirados sem destino."
                : rows.some((i) => !i.retirado && String(i.justificativa_nao_retirado ?? "").trim() === "")
                  ? "Existem equipamentos não retirados sem justificativa."
                  : undefined;

  return (
    <Card className="p-4 space-y-4">
      <div className="rounded-lg border border-border p-3 space-y-3">
        <h3 className="text-base font-bold">Retirada de equipamentos embarcados</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor={`${uid}-data`}>Data da retirada</Label>
            <Input
              id={`${uid}-data`}
              type="date"
              className="h-12"
              disabled={!editavel}
              defaultValue={info?.data_retirada ?? ""}
              onBlur={(e) => patchInfo({ data_retirada: e.target.value || null })}
            />
          </div>
          <div>
            <Label htmlFor={`${uid}-resp`}>Responsável técnico</Label>
            <Select
              value={info?.responsavel_tecnico_id ?? ""}
              disabled={!editavel}
              onValueChange={(v) => patchInfo({ responsavel_tecnico_id: v || null })}
            >
              <SelectTrigger id={`${uid}-resp`} className="h-12">
                <SelectValue placeholder="Escolher responsável" />
              </SelectTrigger>
              <SelectContent>
                {tecnicos.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.nome ?? t.nome_completo ?? t.id.slice(0, 8)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="rounded-lg border border-border bg-muted/40 p-3 space-y-2">
          <div className="flex items-center gap-2">
            <Checkbox
              id={`${uid}-sem`}
              checked={semEquipamento}
              disabled={!editavel}
              onCheckedChange={(v) => patchInfo({ sem_equipamento_embarcado: Boolean(v) })}
            />
            <Label htmlFor={`${uid}-sem`}>Este veículo não possuía equipamento embarcado</Label>
          </div>
          {semEquipamento && (
            <div>
              <Label htmlFor={`${uid}-just`}>Justificativa (obrigatória)</Label>
              <Textarea
                id={`${uid}-just`}
                disabled={!editavel}
                defaultValue={info?.justificativa_sem_equipamento ?? ""}
                onBlur={(e) => patchInfo({ justificativa_sem_equipamento: e.target.value || null })}
              />
            </div>
          )}
        </div>
      </div>

      {!semEquipamento && (
        <div className="rounded-lg border border-border p-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold">
              Equipamentos ({rows.filter((i) => i.retirado).length} de {rows.length} retirados)
            </h3>
            {editavel && (
              <div className="flex items-end gap-2">
                <Select value={novoTipo} onValueChange={setNovoTipo}>
                  <SelectTrigger className="h-11 w-[240px]" aria-label="Tipo de equipamento a acrescentar">
                    <SelectValue placeholder="Acrescentar equipamento" />
                  </SelectTrigger>
                  <SelectContent>
                    {tipos
                      .filter((t) => t.ativo)
                      .map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.nome}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
                <Button variant="outline" className="h-11" onClick={adicionarItem}>
                  <Plus className="mr-2 h-4 w-4" aria-hidden />
                  Incluir
                </Button>
              </div>
            )}
          </div>

          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhum equipamento listado. Inclua os equipamentos retirados ou marque que o veículo não
              possuía equipamento embarcado.
            </p>
          ) : (
            <ul className="space-y-3">
              {rows.map((i) => (
                <li key={i.id} className="rounded-lg border border-border p-3 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Checkbox
                        id={`${uid}-ret-${i.id}`}
                        checked={Boolean(i.retirado)}
                        disabled={!editavel}
                        onCheckedChange={(v) => patchItem(i.id, { retirado: Boolean(v) })}
                      />
                      <Label htmlFor={`${uid}-ret-${i.id}`} className="font-semibold">
                        {nomeTipo(i.tipo_equipamento_id)}
                      </Label>
                    </div>
                    {editavel && (
                      <Button
                        variant="ghost"
                        className="h-10"
                        aria-label={`Remover ${nomeTipo(i.tipo_equipamento_id)}`}
                        onClick={() => removerItem(i.id)}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </Button>
                    )}
                  </div>

                  {i.retirado ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <Label htmlFor={`${uid}-ident-${i.id}`}>Identificação (série/patrimônio)</Label>
                        <Input
                          id={`${uid}-ident-${i.id}`}
                          className="h-12"
                          disabled={!editavel}
                          defaultValue={i.identificacao ?? ""}
                          onBlur={(e) => patchItem(i.id, { identificacao: e.target.value || null })}
                        />
                      </div>
                      <div>
                        <Label htmlFor={`${uid}-dest-${i.id}`}>Destino</Label>
                        <Select
                          value={i.destino ?? ""}
                          disabled={!editavel}
                          onValueChange={(v) => patchItem(i.id, { destino: v || null })}
                        >
                          <SelectTrigger id={`${uid}-dest-${i.id}`} className="h-12">
                            <SelectValue placeholder="Escolher destino" />
                          </SelectTrigger>
                          <SelectContent>
                            {DESTINOS.map((d) => (
                              <SelectItem key={d.valor} value={d.valor}>
                                {d.rotulo}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <Label htmlFor={`${uid}-njust-${i.id}`}>Justificativa de não retirada</Label>
                      <Textarea
                        id={`${uid}-njust-${i.id}`}
                        disabled={!editavel}
                        defaultValue={i.justificativa_nao_retirado ?? ""}
                        onBlur={(e) => patchItem(i.id, { justificativa_nao_retirado: e.target.value || null })}
                      />
                    </div>
                  )}

                  <div>
                    <Label htmlFor={`${uid}-obs-${i.id}`}>Observação</Label>
                    <Input
                      id={`${uid}-obs-${i.id}`}
                      className="h-12"
                      disabled={!editavel}
                      defaultValue={i.observacao ?? ""}
                      onBlur={(e) => patchItem(i.id, { observacao: e.target.value || null })}
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {(fotos[i.id] ?? []).map((f) => (
                        <AnexoVisualizador key={f.anexoId} caminho={f.caminho} nome={f.nome} />
                      ))}
                      {(fotos[i.id] ?? []).length === 0 && (
                        <span className="text-xs text-muted-foreground">
                          {i.retirado ? "Evidência fotográfica obrigatória." : "Sem fotos."}
                        </span>
                      )}
                    </div>
                    {editavel && (
                      <EntradaArquivo
                        size="sm"
                        desabilitado={enviando === i.id}
                        rotuloArquivo={enviando === i.id ? "Enviando…" : "Anexar foto"}
                        onArquivos={(fs) => anexarFoto(i.id, Array.from(fs)[0] ?? null)}
                      />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {editavel && (
        <div className="space-y-2 border-t border-border pt-3">
          <Label htmlFor={`${uid}-com`}>Comentário da conclusão (opcional)</Label>
          <Textarea
            id={`${uid}-com`}
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
          />
          {motivoBloqueio && <p className="text-sm text-status-aguardando">{motivoBloqueio}</p>}
          <Button className="h-12" disabled={busy || Boolean(motivoBloqueio)} onClick={concluir}>
            {busy ? "Concluindo…" : "Concluir retirada de embarcados"}
          </Button>
        </div>
      )}
    </Card>
  );
}
