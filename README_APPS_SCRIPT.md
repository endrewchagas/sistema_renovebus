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

A identidade é a conta Google da sessão, confrontada com um perfil ativo cadastrado na base. O cliente nunca escolhe o usuário autenticado nem concede privilégios. O administrador pode cadastrar os e-mails Google autorizados e seus perfis. Senhas são gerenciadas pelo Google. A remoção de um acesso mantém seu histórico de autoria e desativa a autorização.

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

Transfira ou copie o projeto e a pasta completa, incluindo os dois arquivos de aplicação, cinco bases e evidências. Copiar apenas o projeto Apps Script não copia suas dependências do Drive. Atualize os IDs nas propriedades quando a transferência for feita por cópias, configure o e-mail do administrador corporativo e autorize os serviços usando a conta corporativa.

Execute a inicialização, confirme o diagnóstico e crie a implantação corporativa. Se a implantação executar como o usuário que acessa, os participantes precisam ter permissão nos arquivos de dados correspondentes. Se usar execução pelo proprietário em um domínio Workspace, valide a identificação da conta em cada perfil antes de liberar o acesso. A aplicação recusa sessões sem identidade Google disponível.

Os gatilhos devem ser instalados pela conta que continuará responsável pelo ambiente. Compare o fluxo completo no novo endereço antes de encerrar o ambiente pessoal. Essa transferência não exige alterar o layout ou as regras de venda.

## Verificação final da migração

Foram aprovadas 40 verificações locais e 24 verificações no Google, com um cenário explicitamente fictício: cadastro, orçamento, proposta, documentação, multas, sinal e quitação simulados, preparação, retirada de embarcados, contrato de teste, nota fiscal de teste, checklist, entrega e transferência. A conferência inclui leitura após gravação nas planilhas e releitura dos arquivos privados. O relatório detalhado fica na pasta privada de código e recuperação.

As verificações de papéis exercitam as regras do servidor com atores em memória; não substituem o primeiro acesso de cada integrante real da equipe. Não foram cadastradas pessoas fictícias para satisfazer o painel de prontidão, nem preenchidos parâmetros empresariais desconhecidos.

`scripts/build-live-validation.mjs` compila a rotina técnica `scripts/live-validation.js`. Ela não integra a aplicação web nem o acionador horário. Só deve ser executada deliberadamente pelo proprietário, com os IDs privados do ambiente, pois cria dados de demonstração. Os documentos produzidos são marcados como fictícios e sem validade comercial, fiscal ou contratual.

`prepararEncerramentoRenoveBus`, em `apps-script/Encerramento.gs`, cria um backup JSON privado dos cinco módulos e calcula a prévia da limpeza. Essa rotina não exclui dados. Confira os veículos marcados e obtenha a decisão do proprietário antes de usar a limpeza irreversível existente na interface.
