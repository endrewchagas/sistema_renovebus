# Operação e recuperação

## Primeiro uso

Abra o `/exec` e entre com o e-mail e a senha da aplicação. Na configuração inicial, somente o proprietário Google pode definir a credencial do administrador existente; veja [LOGIN.md](../apps-script/LOGIN.md). Não execute novamente o criador de bancos. As senhas Google não são alteradas.

A sequência operacional segue o projeto original:

1. **Clientes e Veículos:** cadastre a carteira e os veículos, confira filial/UF e anexe os documentos necessários.
2. **Comercial:** solicite orçamento com fotos. Cada conjunto fica em pasta com o código do chamado.
3. **Manutenção:** informe responsável e data, lance os serviços e as classificações de custo; salve o rascunho ou conclua para devolver ao Comercial.
4. **Análise de preço:** vincule o cliente/oportunidade e proponha o valor. Descontos fora da alçada seguem a aprovação prevista.
5. **Áreas paralelas:** conclua documentação, multas, financeiro e contrato com seus campos e evidências. Preparação depende do recebimento exigido pelo fluxo.
6. **Preparação e embarcados:** registre os serviços realizados, custos, fotos e retirada dos equipamentos ou a justificativa aplicável.
7. **Liberação, NF e entrega:** cumpra os bloqueios, agende a entrega, registre a nota fiscal, confira o checklist e o aceite.
8. **Transferência:** acompanhe os alertas e registre a conclusão com a evidência correspondente.

Registrar recebimento, nota fiscal ou assinatura significa registrar os dados e anexos no fluxo; os testes não efetuaram transações bancárias, emissão fiscal ou assinaturas externas.

O seletor **Ver como** serve para conferência visual do administrador e bloqueia gravações. Ele não autentica outro funcionário nem substitui o teste com as contas reais.

## Rotina do administrador

- Cadastre contas com senha inicial, defina seus perfis e desative acessos na área Usuários, mantendo pelo menos um administrador ativo.
- Confira Prontidão, unidades, UFs e parâmetros antes da entrada da equipe.
- O sino reúne notificações internas. A rotina horária trata SLAs e alertas de transferência.
- Em Execuções no Apps Script, confira falhas do acionador e dos acessos web.
- A interface pode mostrar a última leitura enquanto atualiza. Antes de concluir operações, o servidor confere a base atual.
- Evite editar diretamente IDs, cabeçalhos, situações calculadas ou vínculos entre tabelas.

## Backup

`prepararEncerramentoRenoveBus`, executada pelo proprietário no editor, salva um JSON privado com as abas dos cinco módulos e calcula a prévia de demonstração, sem apagar registros. Gere uma cópia antes de migrações, importações extensas ou alterações operacionais relevantes.

As credenciais e sessões ficam nas propriedades privadas do projeto (`RB_AUTH_*`) e não integram o backup das 51 tabelas. Preserve essa configuração separadamente e com acesso restrito; nunca a publique no repositório. Se ela for perdida, é necessário um procedimento de recuperação pelo proprietário e novas senhas.

Esse JSON é backup dos dados tabulares. Ele **não contém os bytes das fotos e PDFs**, nem cria um agendamento de backups. As evidências e o código precisam ser conservados na pasta do projeto conforme a política da empresa. A rotina horária existente é de alertas, não de backup.

## Recuperação de interrupções

As gravações usam bloqueio e diário. Uma transação interrompida entre arquivos é reaplicada na próxima operação antes da leitura consistente. Se houver falhas repetidas, interrompa gravações, preserve os arquivos e os registros de execução e confira `RB_PENDING`. Não apague o diário ou a propriedade para forçar o sistema a seguir.

## Voltar uma versão do código

1. Identifique o último conjunto compatível de runtime, assinatura, HTML e carregador `Entrada.gs` no registro privado de implantação.
2. Preserve a configuração atual para comparação.
3. Reponha os IDs e assinaturas do conjunto anterior. Se o carregador mudou, ajuste também a versão da implantação existente.
4. Abra uma nova aba e confira sessão, leitura e uma operação permitida antes de liberar o uso.

Voltar o código não restaura dados já gravados. Não misture versões incompatíveis de esquema ou dependências.

## Recuperar dados

1. Suspenda gravações e conserve o estado atual, mesmo com erro.
2. Identifique um backup consistente dos **cinco módulos no mesmo instante**, junto das evidências necessárias.
3. Faça a recuperação primeiro em cópias privadas, preservando nomes de abas, cabeçalhos, tipos, IDs e vínculos. Não restaure apenas a tabela que apresentou o sintoma.
4. Compare contagens e referências, confira perfis, parâmetros e documentos e teste o fluxo nas cópias.
5. Só substitua o ambiente ativo depois de aprovar a recuperação e reconciliar as alterações posteriores ao backup.

Nenhuma restauração ou exclusão de dados reais foi executada no encerramento. A recuperação destrutiva exige decidir quais alterações posteriores serão preservadas; não existe um botão automático de restauração no aplicativo original.
