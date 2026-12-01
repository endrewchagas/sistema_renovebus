/**
 * Estado de carregamento neutro: estrutura da página sem menu e sem conteúdo.
 * Usado enquanto a sessão e o perfil ainda não foram resolvidos, para que nunca
 * exista um menu provisório que não corresponda ao usuário logado.
 */
export function CarregandoAcesso() {
  return (
    <div className="min-h-dvh bg-muted" aria-busy="true">
      <div className="flex min-h-dvh flex-col">
        <header className="sticky top-0 z-20 border-b border-border bg-card">
          <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
            <div className="h-6 w-40 animate-pulse rounded bg-muted" />
            <div className="ml-auto h-10 w-10 animate-pulse rounded-full bg-muted" />
          </div>
        </header>
        <main className="flex-1 px-4 pt-6 sm:px-6">
          <div className="mx-auto max-w-6xl space-y-3">
            <div className="h-8 w-56 animate-pulse rounded bg-muted" />
            <div className="h-32 animate-pulse rounded-lg bg-muted" />
            <p className="text-sm text-muted-foreground">Verificando o seu acesso…</p>
          </div>
        </main>
      </div>
    </div>
  );
}
