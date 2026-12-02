# Entrega técnica — RenoveBus

A migração para Apps Script, Google Sheets e Drive foi concluída no ambiente pessoal privado. A entrega preserva o fluxo e a interface validados; o corte para a conta corporativa é uma etapa de implantação da empresa, ainda não executada.

## O que está entregue

| Conjunto | Entrega |
|---|---|
| Interface | Rotas originais, identidade JCA, navegação em memória e pacote compacto |
| Banco | Cinco arquivos Sheets, 51 tabelas e parâmetros iniciais do projeto original |
| Acesso | Login próprio por e-mail e senha, nove perfis, autorização no servidor e mascaramento financeiro |
| Comercial | Clientes, veículos, interesses, negociação, propostas, alçadas e aprovações |
| Manutenção | Fotos por chamado, rascunho, precificação, conclusão, revisão e preparação |
| Áreas paralelas | Documentação, multas e débitos, financeiro e contrato |
| Finalização | Embarcados, liberação, nota fiscal, entrega e transferência |
| Administração | Usuários, importação, parâmetros, unidades, SLAs, auditoria e notificações internas |
| Continuidade | Diário de gravação, deduplicação, versões de código conservadas e backup privado |

As notificações automáticas são internas ao aplicativo. Envio de e-mail e catálogo de órgãos por UF continuam com o estado do projeto original, que os apresenta como entregas futuras. Não foram acrescentados nessa migração.

## Evidências de validação

- 46 verificações locais do fluxo, permissões, vínculos, revisão de custo e imutabilidade do orçamento.
- Recuperação de gravação interrompida entre módulos.
- Cenários de cache, autorização fresca, concorrência, deduplicação de leitura e invalidação após gravação.
- Integridade do runtime, isolamento de sessões e descompactadores nativo e alternativo.
- 24 verificações no Google, com documentos explicitamente fictícios, do cadastro à transferência.
- Limpeza autorizada de três veículos fictícios e seus vínculos, com oito arquivos removidos e nenhum arquivo órfão reportado. A conferência de chaves estrangeiras encontrou 12 itens residuais de embarcados; a seleção foi corrigida para tabelas cuja chave é `chamado_id`, com regressões que preservam registros reais. Os 12 itens foram removidos com conferência do backup histórico, e o novo snapshot dos cinco módulos passou na validação de todos os cabeçalhos e referências.
- Auditoria do pacote final: 29 RPCs da interface com adaptadores, nenhuma chamada RPC dinâmica, nenhum endpoint Supabase ou stub de operação pendente.

As verificações com outros papéis usaram atores em memória sob a conta proprietária. O primeiro acesso de cada usuário real e o uso de documentos empresariais precisam ser conferidos pela empresa. Não houve pagamento, assinatura jurídica, emissão fiscal ou consulta ao DETRAN real nos testes.

## Versão entregue

A versão 4 acrescenta login e gestão de credenciais. A senha inicial deve ser definida pelo proprietário na tela da aplicação antes dos testes reais; a audiência continua privada. Veja [LOGIN.md](../apps-script/LOGIN.md). O arquivo privado de configuração registra o commit, IDs e assinaturas exatas. O código continua no repositório; dados, e-mails e IDs particulares do ambiente não são publicados nele.

Para repetir a verificação do código:

```sh
npm ci
npm run test:apps-script
npx tsc --noEmit
npm run build:apps-script
npm run test:interface
npm run audit:release
```

O resultado da auditoria é uma conferência estática do pacote, não um teste de carga nem uma prova automática de todas as regras de negócio.

## O que falta para liberar à empresa

1. Criar o ambiente sob a conta corporativa conforme [TRANSFERENCIA_CORPORATIVA.md](TRANSFERENCIA_CORPORATIVA.md).
2. Cadastrar e validar os usuários reais; não usar o seletor “Ver como” como substituto desse teste.
3. Conferir unidades, UFs, logística, SLAs e alçadas com os responsáveis. Campos desconhecidos continuam sem valores inventados.
4. Validar um fluxo de homologação com as contas das áreas e registrar o aceite da empresa.

O ambiente pessoal continua privado. Nenhum compartilhamento, transferência de propriedade ou liberação externa foi feito como parte do encerramento.
