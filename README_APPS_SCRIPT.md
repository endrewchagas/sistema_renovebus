# RenoveBus no Google Apps Script

Migração da aplicação React enviada em `laudo-hub-main`, preservando suas rotas, componentes e etapas de venda. O banco usa cinco arquivos Google Sheets, com 51 abas. Arquivos de evidência permanecem privados no Google Drive.

## Código e compilação

```sh
npm ci
npm run test:apps-script
npm run build:apps-script
```

O build gera `dist-apps-script/RenoveBus.html` (interface completa, incluindo CSS, JavaScript e logo) e `dist-apps-script/RenoveBus.runtime.js` (operações, permissões, validações e persistência). Não há dependência operacional do Supabase nem do servidor do Lovable nessa distribuição.

Os arquivos originais permanecem para rastrear a migração. `vite.apps-script.config.ts` direciona as integrações para os adaptadores Google. O arquivo `.env` original não deve ser publicado nem é necessário à distribuição Apps Script.

## Ambiente Google

O projeto Apps Script contém `Entrada.gs`, o manifesto `appsscript.json` e propriedades com os IDs dos cinco bancos, das pastas e dos dois arquivos compilados. O exemplo de propriedades está em `apps-script/config.example.json`. Dados reais e IDs do ambiente não ficam no repositório público.

`instalarRenoveBus` valida os cabeçalhos, registra o administrador da conta Google configurada, carrega apenas os parâmetros iniciais do projeto original e instala a rotina horária de SLA e transferência. Não cria veículos ou clientes de demonstração automaticamente. A inicialização pode ser repetida sem recriar a base ou os parâmetros.

`diagnosticarRenoveBus` registra as tabelas e quantidades de linhas. `processarRotinasRenoveBus` executa os alertas de SLA e transferência. A implantação inicial pessoal deve ficar restrita ao proprietário e executar como o usuário que acessa.

## Autenticação e arquivos

O acesso à aplicação usa e-mail e senha próprios, com sessões verificadas no servidor e perfil ativo na base. Somente o administrador cria contas, redefine senhas e escolhe perfis. A conta Google proprietária é usada na primeira configuração e na manutenção do ambiente. Consulte [LOGIN.md](apps-script/LOGIN.md). A remoção de acesso mantém a autoria histórica e revoga as sessões.

Entre pelo endereço principal `/exec` da implantação e navegue pelos menus. A distribuição Google usa navegação em memória dentro do iframe, com o botão Voltar integrado ao histórico do aplicativo. Atualizar a aba retorna à entrada; o Google não precisa recarregar o iframe a cada mudança de tela.

Os uploads aceitam JPG, PNG, WEBP e PDF até 15 MB, com validação de formato e conteúdo. As pastas de chamado usam o código `CH-AAAA-NNNN`. A aplicação lê os arquivos mediante autorização no servidor e entrega os bytes à sessão, sem criar links públicos no Drive.

## Operações migradas

- Cadastro, importação complementar, consulta, filtros e ficha de veículos.
- Clientes, carteira, interesses, interações e negociação.
- Solicitação e elaboração de orçamento, rascunho atômico, fotos, revisão de versão, PDF e análise de preço.
- Alçadas, decisões de aprovação e invalidação da aprovação após revisão de custo.
- Chamados, comentários, notificações, prazos e painéis por área.
- Documentação, multas e débitos, sinal, quitação, contrato e anexos.
- Preparação, data prevista, custos realizados e evidências.
- Retirada dos equipamentos embarcados, identificação, destino e fotos.
- Gate de liberação, agendamento, nota fiscal, checklist, aceite de entrega e transferência.
- Parâmetros, logística, perfis, auditoria, cenários de homologação e limpeza seletiva de demonstração.

## Consistência e limites

As gravações são serializadas com `ScriptLock`. Cada operação calcula as alterações em memória e só grava após validar o fluxo completo. Um diário privado registra as tabelas alteradas antes da confirmação; uma execução interrompida é retomada antes da próxima consulta. Requisições recentes com o mesmo identificador têm deduplicação. O rascunho rejeita a gravação de uma versão antiga aberta em outra aba.

Consultas simultâneas da interface são agrupadas para reduzir chamadas e aberturas de arquivos Sheets. Cada requisição lê apenas os módulos utilizados, com reaproveitamento em memória durante o lote. O sistema continua sujeito aos limites de execução, serviços e armazenamento da conta Google. Os testes automatizados cobrem regras e persistência simulada; a validação no ambiente Google é uma etapa separada e deve constar do registro de entrega.

## Transferência para a conta corporativa

Para sair da conta pessoal para uma conta corporativa Workspace, use cópias pertencentes à conta corporativa, seguindo [TRANSFERENCIA_CORPORATIVA.md](docs/TRANSFERENCIA_CORPORATIVA.md). Leve o projeto e a pasta completa, incluindo os dois arquivos de aplicação, cinco bases e evidências. Copiar apenas o projeto Apps Script não copia suas dependências do Drive. Atualize os IDs nas propriedades quando a transferência for feita por cópias, configure o e-mail do administrador corporativo e autorize os serviços usando a conta corporativa.

Execute a inicialização, confirme o diagnóstico e crie a implantação corporativa. Se a implantação executar como o usuário que acessa, os participantes precisam ter permissão nos arquivos de dados correspondentes. Para usar as contas próprias do sistema com bases privadas, a implantação deverá executar como proprietário e ter uma audiência apropriada, após autorização de liberação. A aplicação recusa chamadas sem token válido e perfil ativo. A migração corporativa está adiada até a conclusão do projeto.

Os gatilhos devem ser instalados pela conta que continuará responsável pelo ambiente. Compare o fluxo completo no novo endereço antes de encerrar o ambiente pessoal. Essa transferência não exige alterar o layout ou as regras de venda.

## Verificação final da migração

Foram aprovadas 46 verificações locais e 24 verificações no Google, com um cenário explicitamente fictício: cadastro, orçamento, proposta, documentação, multas, sinal e quitação simulados, preparação, retirada de embarcados, contrato de teste, nota fiscal de teste, checklist, entrega e transferência. A conferência inclui leitura após gravação nas planilhas e releitura dos arquivos privados. O relatório detalhado fica na pasta privada de código e recuperação.

As verificações de papéis exercitam as regras do servidor com atores em memória; não substituem o primeiro acesso de cada integrante real da equipe. Não foram cadastradas pessoas fictícias para satisfazer o painel de prontidão, nem preenchidos parâmetros empresariais desconhecidos.

`scripts/build-live-validation.mjs` compila a rotina técnica `scripts/live-validation.js`. Ela não integra a aplicação web nem o acionador horário. Só deve ser executada deliberadamente pelo proprietário, com os IDs privados do ambiente, pois cria dados de demonstração. Os documentos produzidos são marcados como fictícios e sem validade comercial, fiscal ou contratual.

`prepararEncerramentoRenoveBus`, em `apps-script/Encerramento.gs`, cria um backup JSON privado dos cinco módulos e calcula a prévia da limpeza. Essa rotina não exclui dados. Confira os veículos marcados e obtenha a decisão do proprietário antes de usar a limpeza irreversível existente na interface.

## Desempenho das consultas

A distribuição Google agrupa consultas, RPCs de leitura explicitamente permitidas e fotos solicitadas juntas. O perfil retornado pela sessão evita uma segunda consulta na abertura. O perfil é renovado no cliente após cinco minutos, e cada operação no servidor continua verificando o perfil ativo diretamente na planilha.

Consultas usam cache privado por usuário por até 30 segundos; as gravações sempre leem as planilhas. Antes de aplicar uma transação, as versões das tabelas alteradas são invalidadas. A versão do runtime também compõe a chave, e falha, expulsão ou excesso de tamanho do cache apenas provocam uma leitura normal. Esse prazo refere-se ao cache do servidor. A interface pode manter a última leitura enquanto refaz a consulta; alterações diretas em Sheets exigem conferir a atualização da tela.

Leitores podem executar em paralelo. A versão global e o indicador de transação são conferidos antes e depois da consulta: se houver mudança concorrente, a leitura é repetida sob o bloqueio que protege as gravações e a recuperação do diário. Nenhuma gravação foi colocada na fila de leitura. O conjunto de RPCs permitido é compartilhado pelo cliente e pelo servidor em `apps-script/read-operations.json`.

`apps-script/Desempenho.gs` permite ativar uma versão candidata e registrar uma comparação no próprio Google. Configure as propriedades `RB_NEXT_RUNTIME_FILE`, `RB_NEXT_RUNTIME_SHA256` e `RB_NEXT_HTML_FILE` antes da execução pelo proprietário. A rotina confere a assinatura, mantém a versão anterior para recuperação e valida uma gravação com o mesmo nome do administrador, sem criar novos registros de demonstração. Não é chamada pela interface nem pelo acionador; exige a conta proprietária.

Além das 46 verificações de regras e do diário, os testes cobrem cache e invalidação, leitores concorrentes, autorização fresca, recuperação de cache indisponível, agrupamento de fotos e RPCs e renovação de perfil. O relatório de tempos do ambiente fica privado no Drive.

Medição no Google em 01/12/2026, no mesmo lote de sete consultas e com os mesmos totais de registros: 4.513 ms antes, 3.543 ms na primeira leitura otimizada e 388 ms na repetição com cache. É uma amostra de processamento no servidor, sem o tempo de carregamento do código, rede, transferência da interface e renderização; não representa todas as operações. A gravação e releitura também foram conferidas no Google.

## Abertura e navegação da interface

A interface é empacotada com GZIP no build e descompactada no navegador. O carregador incorpora um caminho alternativo para navegadores sem `DecompressionStream`. O JavaScript e o CSS descompactados são idênticos ao pacote integral; PDFs, importação e gráficos continuam incluídos. O arquivo HTML caiu de aproximadamente 2,92 MB para 1,12 MB.

O `doGet` armazena somente arquivos estáticos em partes no cache privado do usuário, por até dez minutos. A sessão é validada para a conta atual a cada abertura e inserida **depois** do cache, com escape de JSON. Nenhuma sessão ou resposta personalizada entra no cache do HTML. O runtime continua conferido por SHA-256 em cada execução.

O cliente aproveita essa sessão inicial e o encaminhamento da raiz usa a consulta de perfil já existente. A verificação de Prontidão envia suas consultas independentes no mesmo lote. Leituras repetidas compartilham a chamada em voo e usam cópias isoladas de resultados recentes. Gravações descartam esse cache antes e depois da operação; uma resposta anterior em voo não pode repovoá-lo.

Após o primeiro render, o aplicativo antecipa as listas padrão de Clientes e Veículos permitidas ao perfil e repete a antecipação por intenção de navegação. As listas alimentam o cache normal do React Query. Quando ficam antigas, aparecem enquanto uma consulta em segundo plano as atualiza. Uma antecipação tardia não sobrescreve uma alteração nem dados mais novos. Todas as gravações continuam validadas pelo servidor com a base atual.

`apps-script/Interface.gs` confere e ativa uma interface candidata usando `RB_NEXT_HTML_FILE` e `RB_NEXT_HTML_SHA256`. Atualizações do carregador `Entrada.gs` exigem uma nova versão da implantação existente, mantendo a execução e a audiência anteriores. Trocar apenas o arquivo compilado do Drive não atualiza esse carregador.

Validação em 02/12/2026, na base pessoal vazia após a limpeza: abertura anterior 15,974 s; versão final 9,721 s na primeira amostra e 3,700 s na repetição com recursos em cache. A lista de Clientes passou de 8,424 s para 0,293 s com antecipação; Veículos apareceu em 1,111 s mesmo após expirar o cache curto. São amostras de navegador, incluindo a automação e a rede, não garantias para bases maiores, outras contas ou horários.

Verificação adicional depois do build:

```sh
npm run test:interface
```

Esse teste confere os dois descompactadores, cache estático sem autenticação automática por identidade Google, integridade do runtime e recuperação de itens expulsos do cache. Os testes de navegação também conferem a proteção contra resposta antiga após uma gravação.

## Encerramento da entrega

A entrega está registrada em [ENTREGA_TECNICA.md](docs/ENTREGA_TECNICA.md). O ambiente pessoal permanece privado; a implantação corporativa e o primeiro acesso das contas reais são a etapa operacional pendente da empresa. O encerramento não cria funcionalidades além do projeto validado. O procedimento de backup, limites e recuperação está em [OPERACAO_E_RECUPERACAO.md](docs/OPERACAO_E_RECUPERACAO.md).

`npm run audit:release`, depois do build, confere as chamadas RPC presentes no pacote publicado, a correspondência das 51 tabelas e a ausência de endpoints e stubs legados. Não altera bases nem cria dados fictícios.
