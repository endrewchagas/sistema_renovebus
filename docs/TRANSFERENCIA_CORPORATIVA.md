# Implantação na conta corporativa

A migração corporativa está adiada por decisão do usuário. A versão atual já usa login próprio; consulte [LOGIN.md](../apps-script/LOGIN.md). As instruções de identidade Google abaixo descrevem a implantação anterior e devem ser revisadas antes de qualquer corte: os usuários da aplicação serão identificados pelo token verificado, e as credenciais privadas não estão nas planilhas. Não executar este roteiro automaticamente.

## Decisão de implantação

Use cópias pertencentes à conta corporativa. O Google informa que não permite a transferência direta de propriedade de uma conta pessoal para uma conta de trabalho ou escola. A implantação corporativa deve ser criada pela conta que continuará responsável pelo aplicativo.

Fontes: [Google Drive — propriedade](https://support.google.com/drive/answer/2494892), [Apps Script — apps da Web](https://developers.google.com/apps-script/guides/web) e [colaboração e acionadores](https://developers.google.com/apps-script/guides/collaborating).

Esta sequência é para o momento da mudança; não modifica o ambiente pessoal atual. Compartilhamentos precisam seguir as regras da empresa.

## 1. Preparar uma cópia consistente

1. Escolha uma conta corporativa responsável e uma janela sem gravações no ambiente de origem.
2. Gere um backup dos cinco módulos com `prepararEncerramentoRenoveBus`, pelo editor da conta proprietária. A função não apaga dados.
3. Conserve a pasta de origem. Copie os cinco arquivos Sheets, o HTML compilado ativo, o runtime ativo e os arquivos de evidência para pastas da conta corporativa. Se a empresa preferir reutilizar as bases modulares anteriores, valide primeiro as 51 abas, os cabeçalhos e os dados; não misture automaticamente bases com registros existentes.
4. Preserve todas as abas, cabeçalhos, IDs dos registros e metadados dos arquivos. Não misture tabelas de momentos diferentes.
5. Se houver evidências reais, copiar só o conteúdo visível não basta: os arquivos de armazenamento usam nome e descrição para localizar seus vínculos. Verifique os metadados e ajuste o campo `root` da descrição para a nova pasta de evidências, mantendo `bucket`, `path`, `user`, nome e MIME. Na base entregue, os anexos fictícios foram removidos.

Não copie apenas o Apps Script: ele depende dos cinco bancos e dos dois arquivos compilados. Copiar uma pasta no Drive não assegura que seus arquivos tenham a nova conta como proprietária; confira os proprietários das cópias.

## 2. Criar o projeto corporativo

1. Crie um projeto Apps Script na conta corporativa.
2. Copie `apps-script/Entrada.gs` e o manifesto da distribuição. Os arquivos de validação e manutenção são opcionais e devem ser genéricos; não copie helpers privados com IDs fixos da conta pessoal.
3. Preencha as propriedades abaixo com os IDs das novas cópias. O exemplo completo está em `apps-script/config.example.json`.

| Propriedade | Valor corporativo |
|---|---|
| `RB_OWNER_EMAIL`, `RB_OWNER_NAME` | Administrador responsável |
| `RB_DB_operacao` | Cópia do módulo com 35 tabelas |
| `RB_DB_clientes` | Cópia do módulo com 3 tabelas |
| `RB_DB_acessos` | Cópia do módulo com 2 tabelas |
| `RB_DB_parametros` | Cópia do módulo com 7 tabelas |
| `RB_DB_historico` | Cópia do módulo com 4 tabelas |
| `RB_SYSTEM_FOLDER` | Pasta corporativa de código e recuperação |
| `RB_EVIDENCE_FOLDER` | Pasta corporativa das evidências |
| `RB_RUNTIME_FILE`, `RB_RUNTIME_SHA256` | Runtime copiado e sua assinatura |
| `RB_HTML_FILE`, `RB_HTML_SHA256` | HTML compacto copiado e sua assinatura |

Copie somente as propriedades de configuração. Não leve recibos, transações pendentes, relatórios de validação nem ponteiros de atualização da conta pessoal (`RB_PENDING`, `RB_RECEIPTS`, `RB_PREVIOUS_*`, `RB_NEXT_*`, caches ou marcadores de homologação).

## 3. Inicializar e autorizar

1. Execute `instalarRenoveBus` como a conta corporativa responsável e autorize os mesmos serviços Google.
2. A inicialização valida a estrutura, adiciona o administrador corporativo se faltar, mantém parâmetros já existentes e instala a rotina horária.
3. Execute `diagnosticarRenoveBus` e confira cinco módulos e 51 tabelas.
4. Cadastre os usuários reais no aplicativo. Depois de testar o administrador corporativo, desative o perfil pessoal copiado, preservando sua autoria histórica; não deixe a empresa dependente desse acesso.
5. Confira que existe apenas um acionador de `processarRotinasRenoveBus` sob a conta responsável. Acionadores não são transferidos automaticamente entre usuários.

## 4. Implantar com acesso adequado

1. Faça uma nova implantação do tipo App da Web na conta corporativa.
2. O ambiente pessoal validado executa como o usuário que acessa. Nessa modalidade, cada usuário precisa das permissões Google necessárias para os arquivos; a autorização da interface não restringe o acesso direto às planilhas. Use esse modo somente para pessoas que já podem acessar diretamente os dados desses arquivos.
3. Para a equipe com segregação financeira, prefira execução pela conta corporativa proprietária, mantendo as bases privadas e a audiência restrita à empresa. Antes de liberar, a TI deve validar se `Session.getActiveUser().getEmail()` identifica cada conta real do domínio nessa configuração. O sistema rejeita identidade vazia; não substitua isso por e-mail informado pelo navegador nem abra as bases para contornar o bloqueio. Essa configuração corporativa ainda não foi testada com as contas reais.
4. Restrinja a audiência à empresa e às contas aprovadas. Não habilite acesso anônimo.
5. Abra o novo `/exec` e teste administrador, comercial, manutenção, documentação, multas, financeiro, gestão, diretoria e consulta com as contas reais. Confira bloqueios de escrita e ocultação dos valores financeiros.
6. Valide upload e releitura de uma evidência na nova pasta e um ciclo completo de homologação. Remova apenas os testes aprovados para limpeza.

A URL corporativa será diferente. O Google exige nova implantação no novo domínio; mudar a propriedade não transfere a autoria da implantação existente.

## 5. Fazer o corte

1. Registre o aceite e o endereço corporativo final.
2. Faça a conferência final de dados e evidências com a origem sem novas gravações.
3. Distribua somente o novo endereço para a equipe.
4. Após validar o novo acionador, desative o antigo para evitar alertas duplicados. Conserve o ambiente pessoal até concluir a conferência e a política de retenção da empresa.

## Recuperação

Se a nova implantação falhar antes do corte, mantenha a equipe na origem e corrija a cópia. Se o corte já tiver recebido dados reais, interrompa novas gravações e reconcilie os registros antes de voltar: retornar à base anterior sem essa comparação perderia alterações.
