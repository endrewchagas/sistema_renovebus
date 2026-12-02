# Login da aplicação

O login usa e-mail e senha próprios do RenoveBus. Somente o administrador cria contas e escolhe um dos nove perfis existentes. Não há cadastro público nem envio automático de senhas por e-mail.

A primeira configuração só pode ser feita pela conta Google proprietária, enquanto RB_AUTH_ENABLED não estiver ativo. A tela de login apresenta “Criar acesso administrador” para esse proprietário. A senha é digitada diretamente nessa tela; não deve ser colocada no repositório, nas planilhas ou no código. O perfil administrador já existente é preservado.

Senhas: scrypt N=16384, r=8, p=5, salt exclusivo, biblioteca @noble/hashes fixada no lockfile. Registros ficam em propriedades privadas do projeto, separados das tabelas públicas de perfis. Chave de sessão de 256 bits criada com Web Crypto na configuração inicial. Tokens assinados por HMAC-SHA256, com registro de hash no servidor, expiração absoluta de oito horas e no máximo cinco sessões por conta. O navegador guarda o token apenas em sessionStorage. Nenhuma sessão da aplicação é criada automaticamente por login Google.

Todos os pedidos validam o token e o perfil ativo no servidor. Não é possível escolher o ator pelo cliente. Logout revoga a sessão atual; redefinição da senha, inativação ou mudança de perfil revogam as sessões daquela conta. Alterações de credenciais e permissões são restritas à operação administrativa. Tentativas de login têm limite por e-mail (cinco em quinze minutos) e global por minuto, usando ScriptCache. O cache é uma proteção adicional, sujeito a expulsão pelo Google; não substitui autenticação ou autorização.

Capacidade administrativa inicial: até 150 perfis para respeitar o armazenamento das propriedades do Apps Script. A interface mantém os formulários de criação, ativação/inativação, perfil, exclusão lógica e redefinição de senha. Recuperação de senha é feita pelo administrador; não há promessa de e-mail automático.

A implantação “Somente eu” serve para a configuração e teste pelo proprietário. Para contas independentes acessarem sem permissão nas planilhas, a implantação precisa executar como proprietário e permitir o acesso à página de login ao público escolhido. Essa alteração não compartilha as planilhas, mas expõe o endpoint de login e exige confirmação separada antes da liberação. Não mudar a audiência antes de concluir o primeiro acesso. A migração para conta corporativa é uma etapa posterior.

Antes de restaurar versões antigas do código, considerar que elas usam identidade Google e podem ignorar o login novo. Não reativar automaticamente helpers antigos de homologação, nem publicar funções de configuração sem o bloqueio do proprietário.

Verificação: npm run test:apps-script; npx tsc --noEmit; npm run build:apps-script; npm run test:interface; npm run audit:release. Testes de autenticação usam apenas credenciais fictícias locais.

As funções públicas de manutenção exigem a identidade Google da conta proprietária. Os auxiliares históricos terminam em sublinhado e não são expostos por google.script.run. O acionador horário existente é mantido. Ao publicar como proprietário, a audiência da página de login pode ser ampliada somente após autorização explícita; as permissões dos arquivos Drive permanecem privadas.
