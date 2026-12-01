import { Logo } from "@/components/logo";
import { useEffect, useState } from "react";
import { Outlet, Link, useRouterState, useNavigate, useRouteContext } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import {
  LogOut,
  Menu,
  User,
  LayoutList,
  ListChecks,
  ClipboardList,
  Wrench,
  Users,
  Truck,
  Plus,
  Upload,
  Percent,
  BadgeCheck,
  Timer,
  History,
  FlaskConical,
  Trash2,
  Gavel,
  BarChart3,
  Briefcase,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import { clearCachedProfile } from "@/hooks/use-profile";
import { PERFIL_LABEL, type Perfil } from "@/lib/perfis";
import { menuDoPerfil, podeAcessarRota, type ItemMenu } from "@/lib/acessos";

type Secao = ReturnType<typeof menuDoPerfil>[number];
import { AcessoNegado } from "@/components/acesso-negado";
import {
  FaixaModoVisualizacao,
  SeletorModoVisualizacao,
} from "@/components/modo-visualizacao";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useAvatarUrl } from "@/hooks/use-avatar";
import { Badge } from "@/components/ui/badge";
import { NotificationBell } from "@/components/notification-bell";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useQueryClient } from "@tanstack/react-query";

const ICONES: Record<string, LucideIcon> = {
  "minha-carteira": Briefcase,
  "fila-manutencao": Wrench,
  "fila-documentacao": ListChecks,
  "fila-multas": ListChecks,
  "fila-financeiro": ListChecks,
  "painel-manutencao": Wrench,
  clientes: Users,
  "gestao-comercial": LayoutList,
  aprovacoes: BadgeCheck,
  transferencias: Gavel,
  "painel-executivo": BarChart3,
  dashboard: BarChart3,
  chamados: ClipboardList,
  veiculos: Truck,
  "veiculo-novo": Plus,
  acompanhamento: LayoutList,
  auditoria: History,
  prontidao: ShieldCheck,
  usuarios: Users,
  importar: Upload,
  alcadas: Percent,
  sla: Timer,
  homologacao: FlaskConical,
  limpeza: Trash2,
};

export function AppShell() {
  // Perfil resolvido no beforeLoad da rota /_authenticated — sempre correto.
  const { profile, profileReal } = useRouteContext({ from: "/_authenticated" });
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [menuAberto, setMenuAberto] = useState(false);
  const [sidebarOculta, setSidebarOculta] = useState(false);

  // Preferência lida após a hidratação para não divergir do HTML do servidor.
  useEffect(() => {
    setSidebarOculta(localStorage.getItem("sidebar-oculta") === "1");
  }, []);

  function alternarSidebar() {
    setSidebarOculta((v) => {
      const proximo = !v;
      localStorage.setItem("sidebar-oculta", proximo ? "1" : "0");
      return proximo;
    });
  }

  const perfil: Perfil = profile.perfil;
  const grupos = menuDoPerfil(perfil);
  const itensPlanos = grupos.flatMap((g) => g.itens);
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const autorizado = podeAcessarRota(perfil, pathname);

  async function logout() {
    await qc.cancelQueries();
    qc.clear();
    clearCachedProfile();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  const initials =
    ((profile.nome || profile.unidade || "??") as string)
      .split(" ")
      .map((s: string) => s[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "??";

  const { data: avatarUrl } = useAvatarUrl();



  const inicial = itensPlanos[0]?.rota ?? "/acompanhamento";

  return (
    <div className="min-h-dvh overflow-x-hidden bg-muted">
      <FaixaModoVisualizacao adminId={profileReal.id} />
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden w-[256px] flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-transform duration-200 motion-reduce:transition-none lg:flex",
          sidebarOculta && "-translate-x-full",
        )}
      >
        <Link
          to={inicial as never}
          className="flex min-h-16 shrink-0 items-center gap-3 border-b border-sidebar-border px-4 py-3 text-sidebar-foreground"
        >
          <Logo className="h-7 w-auto shrink-0" alt="" />
          <span className="flex min-w-0 flex-col justify-center">
            <span className="whitespace-nowrap text-sm font-semibold leading-tight">
              Workflow de Vendas
            </span>
            <span className="whitespace-nowrap text-[10px] font-medium uppercase leading-tight tracking-[0.04em] text-sidebar-foreground/60">
              Veículos desmobilizados
            </span>
          </span>
        </Link>

        <NavegacaoLateral grupos={grupos} pathname={pathname} />
        <div className="border-t border-sidebar-border p-3 text-xs text-sidebar-foreground/70">
          {PERFIL_LABEL[perfil]} · {profile?.unidade || "Sem unidade"}
        </div>
      </aside>

      <div
        className={cn(
          "flex min-h-dvh min-w-0 flex-col transition-[padding] duration-200 motion-reduce:transition-none",
          sidebarOculta ? "lg:pl-0" : "lg:pl-[256px]",
        )}
      >

        <header className="sticky top-0 z-20 border-b border-border bg-card">
          <div className="flex h-16 items-center gap-2 px-4 sm:px-6 lg:px-8">
            <button
              type="button"
              onClick={alternarSidebar}
              aria-label={sidebarOculta ? "Mostrar menu lateral" : "Ocultar menu lateral"}
              aria-pressed={sidebarOculta}
              className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-md text-foreground hover:bg-muted lg:flex"
            >
              <Menu className="h-6 w-6" />
            </button>
            <Sheet open={menuAberto} onOpenChange={setMenuAberto}>
              <SheetTrigger
                aria-label="Abrir menu"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-foreground lg:hidden"
              >
                <Menu className="h-6 w-6" />
              </SheetTrigger>

              <SheetContent
                side="left"
                className="w-[280px] max-w-[85vw] border-sidebar-border bg-sidebar p-0 text-sidebar-foreground"
              >
                <SheetTitle className="flex min-h-16 items-center gap-3 border-b border-sidebar-border px-4 py-3 text-sidebar-foreground">
                  <Logo className="h-7 w-auto shrink-0" alt="" />
                  <span className="flex min-w-0 flex-col justify-center text-left">
                    <span className="whitespace-nowrap text-sm font-semibold leading-tight">
                      Workflow de Vendas
                    </span>
                    <span className="whitespace-nowrap text-[10px] font-medium uppercase leading-tight tracking-[0.04em] text-sidebar-foreground/60">
                      Veículos desmobilizados
                    </span>
                  </span>
                </SheetTitle>


                <NavegacaoLateral
                  grupos={grupos}
                  pathname={pathname}
                  onNavegar={() => setMenuAberto(false)}
                />
                <div className="border-t border-sidebar-border p-3 text-xs text-sidebar-foreground/70">
                  {PERFIL_LABEL[perfil]} · {profile?.unidade || "Sem unidade"}
                </div>
              </SheetContent>
            </Sheet>

            <Link
              to={inicial as never}
              className="flex min-w-0 items-center gap-2 text-base font-bold text-foreground lg:hidden"
            >
              <Logo className="h-7 w-auto shrink-0" alt="" />
              <span className="hidden truncate sm:inline">Workflow de Vendas</span>
            </Link>
            <div className="hidden min-w-0 flex-1 items-center gap-2 lg:flex">
              <span className="truncate text-sm font-medium text-foreground">
                {profile?.unidade || "Unidade não definida"}
              </span>
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <div className="hidden items-center gap-2 lg:flex">
                <SeletorModoVisualizacao adminId={profileReal.id} perfilReal={profileReal.perfil} />
                <NotificationBell />
                <Badge className="bg-primary text-primary-foreground uppercase tracking-wide">
                  {PERFIL_LABEL[perfil]}
                </Badge>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label="Abrir menu do usuário"
                  className="flex h-11 w-11 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <Avatar className="h-10 w-10">
                    {avatarUrl ? (
                      <AvatarImage src={avatarUrl} alt={profile.nome || "Foto de perfil"} />
                    ) : null}
                    <AvatarFallback className="bg-primary text-primary-foreground font-bold">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  <DropdownMenuLabel>
                    <div className="truncate text-sm font-semibold text-foreground">
                      {profile?.nome || "Sem nome"}
                    </div>
                    <div className="truncate text-xs font-normal text-muted-foreground">
                      {PERFIL_LABEL[perfil]} · {profile?.unidade || "Sem unidade"}
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <div
                    className="flex flex-col gap-2 px-2 py-2 lg:hidden"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    <NotificationBell />
                    <SeletorModoVisualizacao
                      adminId={profileReal.id}
                      perfilReal={profileReal.perfil}
                    />
                  </div>
                  <DropdownMenuSeparator className="lg:hidden" />
                  <DropdownMenuItem onSelect={() => navigate({ to: "/perfil" as never })}>
                    <User className="mr-2 h-4 w-4" /> Perfil
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={logout}>
                    <LogOut className="mr-2 h-4 w-4" /> Sair
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </header>

        <main className="min-w-0 flex-1 px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-10">
          <div className="mx-auto w-full min-w-0 max-w-[1400px]">
            {autorizado ? <Outlet /> : <AcessoNegado perfil={perfil} pathname={pathname} />}
          </div>
        </main>

        <nav
          aria-label="Navegação principal"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card lg:hidden"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <ul
            className="grid"
            style={{ gridTemplateColumns: `repeat(${Math.min(itensPlanos.length, 4)}, minmax(0, 1fr))` }}
          >
            {itensPlanos.slice(0, 4).map((it) => {
              const active = isActive(pathname, it.rota);
              const Icon = ICONES[it.chave] ?? LayoutList;
              return (
                <li key={it.chave}>
                  <Link
                    to={it.rota as never}
                    className={cn(
                      "flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-2 text-xs font-semibold",
                      active ? "text-primary" : "text-muted-foreground",
                    )}
                    aria-current={active ? "page" : undefined}
                  >
                    <Icon className="h-6 w-6" />
                    <span className="max-w-full truncate">{it.curto}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </div>
  );
}

function NavegacaoLateral({
  grupos,
  pathname,
  onNavegar,
}: {
  grupos: Secao[];
  pathname: string;
  onNavegar?: () => void;
}) {
  return (
    <nav className="flex-1 space-y-4 overflow-y-auto p-3">
      {grupos.map((g) => (
        <div key={g.grupo} className="space-y-1">
          <p className="px-3 text-[9px] font-bold uppercase tracking-[0.14em] text-sidebar-foreground/50">
            {g.grupo}
          </p>
          {g.itens.map((it) => (
            <SidebarRow
              key={it.chave}
              item={it}
              active={isActive(pathname, it.rota)}
              onNavegar={onNavegar}
            />
          ))}
        </div>
      ))}
    </nav>
  );
}

function SidebarRow({
  item,
  active,
  onNavegar,
}: {
  item: ItemMenu;
  active: boolean;
  onNavegar?: () => void;
}) {
  const Icon = ICONES[item.chave] ?? LayoutList;
  return (
    <Link
      to={item.rota as never}
      onClick={onNavegar}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex min-h-12 items-center gap-3 rounded-lg py-2 pl-4 pr-3 text-sm font-semibold transition-colors duration-150 motion-reduce:transition-none",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar",
        active
          ? "bg-sidebar-accent text-sidebar-accent-foreground before:absolute before:inset-y-1 before:left-0 before:w-[3px] before:rounded-full before:bg-sidebar-primary before:content-['']"
          : "text-sidebar-foreground/85 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
      )}
    >
      <Icon className="h-5 w-5 shrink-0" />
      <span className="min-w-0 flex-1 truncate">{item.rotulo}</span>
    </Link>
  );
}

function isActive(pathname: string, to: string) {
  return pathname === to || pathname.startsWith(to + "/");
}
