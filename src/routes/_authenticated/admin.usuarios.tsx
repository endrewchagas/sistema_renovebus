import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { useProfile } from "@/hooks/use-profile";
import {
  createUser,
  deleteUser,
  listUsers,
  resetUserPassword,
  updateUser,
  type UserRole,
} from "@/lib/admin-users.functions";

export const Route = createFileRoute("/_authenticated/admin/usuarios")({
  head: () => ({
    meta: [
      { title: "Usuários — Administração" },
      { name: "description", content: "Gestão de usuários do sistema." },
      { property: "og:title", content: "Usuários — Administração" },
      { property: "og:description", content: "Gestão de usuários do sistema." },
    ],
  }),
  component: AdminUsuariosPage,
});

const ROLE_LABEL: Record<UserRole, string> = {
  ADMIN: "Administrador",
  COMERCIAL: "Comercial",
  GERENTE_COMERCIAL: "Gerente Comercial",
  DIRETORIA: "Diretoria",
  MANUTENCAO: "Manutenção",
  DOCUMENTACAO: "Documentação",
  MULTAS_DEBITOS: "Multas e Débitos",
  FINANCEIRO: "Financeiro",
  CONSULTA: "Consulta",
};
const ROLES = Object.keys(ROLE_LABEL) as UserRole[];

function AdminUsuariosPage() {
  const uid = useId();
  const { data: profile, isLoading: loadingProfile } = useProfile();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loadingProfile && profile && profile.perfil !== "administrador") {
      navigate({ to: "/acompanhamento" as never, replace: true });
    }
  }, [loadingProfile, profile, navigate]);

  const list = useServerFn(listUsers);
  const qc = useQueryClient();
  const { data: users, isLoading } = useQuery({
    queryKey: ["admin", "users"],
    queryFn: () => list({}),
    enabled: profile?.perfil === "administrador",
  });

  const [resetTarget,setResetTarget]=useState<string|null>(null);
  const [resetPassword,setResetPassword]=useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    nome_completo: "",
    email: "",
    password: "",
    role: "CONSULTA" as UserRole,
  });

  const [pendentes, setPendentes] = useState<Record<string, UserRole>>({});
  const [unidadesPend, setUnidadesPend] = useState<Record<string, string>>({});
  const [aExcluir, setAExcluir] = useState<any | null>(null);

  const createFn = useServerFn(createUser);
  const updateFn = useServerFn(updateUser);
  const resetFn = useServerFn(resetUserPassword);
  const deleteFn = useServerFn(deleteUser);

  const mCreate = useMutation({
    mutationFn: (data: typeof form) => createFn({ data }),
    onSuccess: () => {
      toast.success("Usuário criado.");
      setOpen(false);
      setForm({ nome_completo: "", email: "", password: "", role: "CONSULTA" });
      qc.invalidateQueries({ queryKey: ["admin", "users"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Falha ao criar usuário."),
  });

  const mUpdate = useMutation({
    mutationFn: (
      data: {
        id: string;
        nome_completo?: string;
        role?: UserRole;
        ativo?: boolean;
        unidade?: string | null;
      },
    ) => updateFn({ data }),
    onSuccess: (r: any, vars) => {
      if (vars.role) {
        toast.success("Acesso atualizado.", {
          description:
            "O novo perfil só passa a valer quando a pessoa sair e entrar de novo no sistema.",
          duration: 8000,
        });
      } else {
        toast.success("Atualizado.");
      }
      setPendentes((p) => {
        const { [vars.id]: _, ...resto } = p;
        return resto;
      });
      setUnidadesPend((p) => {
        const { [vars.id]: _, ...resto } = p;
        return resto;
      });
      qc.invalidateQueries({ queryKey: ["admin", "users"] });
      qc.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Falha ao atualizar."),
  });

  const mDelete = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: () => {
      toast.success("Usuário excluído.");
      setAExcluir(null);
      qc.invalidateQueries({ queryKey: ["admin", "users"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Falha ao excluir usuário."),
  });

  const mReset = useMutation({
    mutationFn: (data: { id: string; password: string }) => resetFn({ data }),
    onSuccess: () => toast.success("Senha redefinida."),
    onError: (e: any) => toast.error(e.message ?? "Falha ao redefinir senha."),
  });


  if (loadingProfile || (profile && profile.perfil !== "administrador")) {
    return <div className="p-6 text-sm text-muted-foreground">Verificando permissões…</div>;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-foreground sm:text-2xl">Usuários</h1>
          <p className="text-sm text-muted-foreground">
            Apenas o Administrador cria e gerencia acessos.
          </p>
        </div>
        <Button className="h-12 w-full sm:w-auto" onClick={() => setOpen(true)}>
          Novo usuário
        </Button>
      </div>

      <div className="space-y-3 md:hidden">
        {isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
        {users?.map((u: any) => {
          const pendente = pendentes[u.id];
          const alterado = pendente !== undefined && pendente !== u.role;
          const ehEu = u.id === profile?.id;
          return (
            <Card key={u.id} className="space-y-3 p-4">
              <div>
                <p className="break-words text-base font-bold text-foreground">
                  {u.nome_completo || "—"}
                </p>
                <p className="break-all text-sm text-muted-foreground">{u.email || "—"}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={u.ativo ? "default" : "secondary"}>
                  {u.ativo ? "Ativo" : "Inativo"}
                </Badge>
                <Switch
                  checked={u.ativo}
                  onCheckedChange={(v) => mUpdate.mutate({ id: u.id, ativo: v })}
                  aria-label="Ativar ou desativar usuário"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor={`perfil-${u.id}`}>Perfil de acesso</Label>
                <Select
                  value={pendente ?? u.role}
                  onValueChange={(v) => setPendentes((p) => ({ ...p, [u.id]: v as UserRole }))}
                >
                  <SelectTrigger id={`perfil-${u.id}`} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ROLES.map((r) => (
                      <SelectItem key={r} value={r}>
                        {ROLE_LABEL[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {alterado && (
                  <div className="flex flex-col gap-2">
                    <p className="text-xs text-muted-foreground">Alteração não salva.</p>
                    <Button
                      className="h-11 w-full"
                      disabled={mUpdate.isPending}
                      onClick={() => mUpdate.mutate({ id: u.id, role: pendente })}
                    >
                      Salvar
                    </Button>
                    <Button
                      variant="ghost"
                      className="h-11 w-full"
                      onClick={() =>
                        setPendentes((p) => {
                          const { [u.id]: _, ...resto } = p;
                          return resto;
                        })
                      }
                    >
                      Cancelar
                    </Button>
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor={`unidade-${u.id}`}>Unidade</Label>
                <Input
                  id={`unidade-${u.id}`}
                  value={unidadesPend[u.id] ?? u.unidade ?? ""}
                  onChange={(e) =>
                    setUnidadesPend((p) => ({ ...p, [u.id]: e.target.value }))
                  }
                  placeholder="Ex.: Matriz — Rio de Janeiro"
                />
                {unidadesPend[u.id] !== undefined &&
                  unidadesPend[u.id] !== (u.unidade ?? "") && (
                    <Button
                      className="h-11 w-full"
                      disabled={mUpdate.isPending}
                      onClick={() =>
                        mUpdate.mutate({ id: u.id, unidade: unidadesPend[u.id] })
                      }
                    >
                      Salvar unidade
                    </Button>
                  )}
              </div>
              <div className="flex flex-col gap-2">
                <Button
                  variant="outline"
                  className="h-11 w-full"
                  onClick={() => {
                    setResetTarget(u.id);setResetPassword("");
                  }}
                >
                  Redefinir senha
                </Button>
                <Button
                  variant="destructive"
                  className="h-11 w-full"
                  disabled={ehEu}
                  title={ehEu ? "Você não pode excluir a própria conta." : undefined}
                  onClick={() => setAExcluir(u)}
                >
                  Excluir
                </Button>
              </div>
            </Card>
          );
        })}
        {users && users.length === 0 && (
          <p className="text-sm text-muted-foreground">Nenhum usuário cadastrado.</p>
        )}
      </div>

      <Card className="hidden overflow-hidden md:block">
        <div className="overflow-x-auto">

          <table className="w-full text-sm">
            <thead className="bg-muted text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Nome</th>
                <th className="px-4 py-3">E-mail</th>
                <th className="px-4 py-3">Perfil</th>
                <th className="px-4 py-3">Unidade</th>
                <th className="px-4 py-3">Ativo</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">
                    Carregando…
                  </td>
                </tr>
              )}
              {users?.map((u: any) => {
                const pendente = pendentes[u.id];
                const alterado = pendente !== undefined && pendente !== u.role;
                const ehEu = u.id === profile?.id;
                return (
                <tr key={u.id} className="align-middle">
                  <td className="px-4 py-3 font-medium text-foreground">
                    {u.nome_completo || "—"}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{u.email || "—"}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <Select
                        value={pendente ?? u.role}
                        onValueChange={(v) =>
                          setPendentes((p) => ({ ...p, [u.id]: v as UserRole }))
                        }
                      >
                        <SelectTrigger className="h-10 w-56">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ROLES.map((r) => (
                            <SelectItem key={r} value={r}>
                              {ROLE_LABEL[r]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {alterado && (
                        <>
                          <Button
                            className="h-10"
                            disabled={mUpdate.isPending}
                            onClick={() => mUpdate.mutate({ id: u.id, role: pendente })}
                          >
                            Salvar
                          </Button>
                          <Button
                            variant="ghost"
                            className="h-10"
                            onClick={() =>
                              setPendentes((p) => {
                                const { [u.id]: _, ...resto } = p;
                                return resto;
                              })
                            }
                          >
                            Cancelar
                          </Button>
                        </>
                      )}
                    </div>
                    {alterado && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Alteração não salva.
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <Input
                        className="h-10 w-48"
                        value={unidadesPend[u.id] ?? u.unidade ?? ""}
                        onChange={(e) =>
                          setUnidadesPend((p) => ({ ...p, [u.id]: e.target.value }))
                        }
                        placeholder="Unidade"
                      />
                      {unidadesPend[u.id] !== undefined &&
                        unidadesPend[u.id] !== (u.unidade ?? "") && (
                          <Button
                            className="h-10"
                            disabled={mUpdate.isPending}
                            onClick={() =>
                              mUpdate.mutate({ id: u.id, unidade: unidadesPend[u.id] })
                            }
                          >
                            Salvar
                          </Button>
                        )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={u.ativo}
                        onCheckedChange={(v) => mUpdate.mutate({ id: u.id, ativo: v })}
                      />
                      <Badge variant={u.ativo ? "default" : "secondary"}>
                        {u.ativo ? "Ativo" : "Inativo"}
                      </Badge>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <Button
                        variant="outline"
                        className="h-10"
                        onClick={() => {
                          setResetTarget(u.id);setResetPassword("");
                        }}
                      >
                        Redefinir senha
                      </Button>
                      <Button
                        variant="destructive"
                        className="h-10"
                        disabled={ehEu}
                        title={ehEu ? "Você não pode excluir a própria conta." : undefined}
                        onClick={() => setAExcluir(u)}
                      >
                        Excluir
                      </Button>
                    </div>
                  </td>
                </tr>
                );
              })}
              {users && users.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">
                    Nenhum usuário cadastrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <AlertDialog open={!!aExcluir} onOpenChange={(o) => !o && setAExcluir(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir usuário</AlertDialogTitle>
            <AlertDialogDescription>
              O acesso de{" "}
              <strong>{aExcluir?.nome_completo || aExcluir?.email}</strong>{" "}
              ({aExcluir?.email}) será removido definitivamente. Esta ação não pode ser
              desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={mDelete.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (aExcluir) mDelete.mutate(aExcluir.id);
              }}
            >
              {mDelete.isPending ? "Excluindo…" : "Excluir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>



      <Dialog open={!!resetTarget} onOpenChange={v=>{if(!v){setResetTarget(null);setResetPassword("");}}}>
        <DialogContent><DialogHeader><DialogTitle>Redefinir senha</DialogTitle><DialogDescription>A nova senha encerrará todas as sessões desta conta.</DialogDescription></DialogHeader>
        <Label htmlFor="reset-password">Nova senha</Label><Input id="reset-password" type="password" autoComplete="new-password" minLength={8} maxLength={128} value={resetPassword} onChange={e=>setResetPassword(e.target.value)}/>
        <DialogFooter><Button variant="outline" onClick={()=>setResetTarget(null)}>Cancelar</Button><Button disabled={mReset.isPending||resetPassword.length<8} onClick={()=>{if(resetTarget)mReset.mutate({id:resetTarget,password:resetPassword},{onSuccess:()=>{setResetTarget(null);setResetPassword("");}});}}>Salvar senha</Button></DialogFooter></DialogContent>
      </Dialog>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo usuário</DialogTitle>
            <DialogDescription>
              Cria a conta e define seu perfil. Informe a senha inicial ao usuário por um canal privado.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="nome">Nome completo</Label>
              <Input
                id="nome"
                value={form.nome_completo}
                onChange={(e) => setForm({ ...form, nome_completo: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div><Label htmlFor="new-password">Senha inicial</Label><Input id="new-password" type="password" autoComplete="new-password" minLength={8} maxLength={128} value={form.password} onChange={e=>setForm({...form,password:e.target.value})}/><p className="text-xs text-muted-foreground mt-1">De 8 a 128 caracteres.</p></div>
            <div>
              <Label htmlFor={`${uid}-perfil`}>Perfil</Label>
              <Select
                value={form.role}
                onValueChange={(v) => setForm({ ...form, role: v as UserRole })}
              >
                <SelectTrigger id={`${uid}-perfil`} className="h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {ROLE_LABEL[r]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button
              onClick={() => mCreate.mutate(form)}
              disabled={
                mCreate.isPending ||
                !form.email ||
                form.nome_completo.length < 2 || form.password.length < 8
              }
            >
              {mCreate.isPending ? "Criando…" : "Criar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
