# Decisoes Tecnicas

## Banco de dados

Usar PostgreSQL em producao.

Motivo: o sistema trabalha com saldo de cartoes e varias barracas operando ao mesmo tempo. PostgreSQL permite transacoes atomicas, indices, backup gerenciado e crescimento seguro sem depender de escrita concorrente em arquivo JSON.

## Hospedagem inicial

Usar Locaweb Cloud/VPS como primeira opcao brasileira.

Motivo: e uma opcao brasileira, permite hospedar a aplicacao Node.js com controle de servidor, configurar HTTPS, usar PostgreSQL e manter suporte/faturamento nacional. Para o primeiro ambiente de producao, usar VPS com Docker Compose, Nginx, Node.js e PostgreSQL. Se o volume crescer, separar o PostgreSQL em um servidor/servico dedicado.

Opcao alternativa brasileira: KingHost VPS ou outra VPS nacional com suporte a Node.js, PostgreSQL, backup automatico e acesso SSH. Evitar hospedagem compartilhada simples, porque o sistema precisa de processo Node.js persistente, banco transacional e controle de deploy.

Dimensionamento inicial recomendado:

- VPS com pelo menos 2 vCPU e 4 GB de RAM.
- PostgreSQL com volume persistente e backup diario.
- Nginx como proxy reverso com HTTPS.
- Processo Node.js gerenciado por Docker, PM2 ou systemd.
- Monitoramento de CPU, memoria, disco, erros HTTP e conexoes do banco.

## Autenticacao

Usar login com senha hash e sessao segura em cookie `HttpOnly`, `Secure` e `SameSite=Lax`.

Motivo: PIN em texto puro e validacao somente no frontend nao sao aceitaveis para producao.

## Perfis

- `system_admin`: administra igrejas, validade, bloqueio, configuracoes e status geral.
- `church_admin`: administra recargas, cartoes, produtos e relatorios da propria igreja.
- `stall`: faz vendas somente na propria barraca.

## Rotas esperadas

- `/admin`: acesso do admin do sistema.
- `/igreja`: acesso do admin da igreja.
- `/barraca`: acesso do perfil de barraca.

## Regra de dinheiro/saldo

Toda recarga e todo debito devem ser feitos dentro de transacao de banco. A venda so pode ser confirmada se o cartao estiver ativo, pertencer a igreja do usuario logado e tiver saldo suficiente.

Para varias igrejas simultaneas, toda tabela operacional deve ter `tenant_id` ou referencia equivalente para garantir isolamento. Toda query de usuario, barraca, cartao, produto, recarga, venda e relatorio deve filtrar por `tenant_id` derivado da sessao autenticada, nunca por um valor livre enviado pelo frontend.

Para varias barracas simultaneas na mesma igreja, o debito de saldo deve usar transacao atomica no PostgreSQL. A implementacao deve bloquear ou atualizar a linha do cartao de forma segura durante a venda para impedir duas barracas de gastarem o mesmo saldo ao mesmo tempo.

## QR Code e ID do cartao

O QR Code deve identificar o cartao de forma segura e sempre ser validado no servidor com usuario autenticado. O frontend nao pode decidir sozinho se um cartao pode ser usado.
