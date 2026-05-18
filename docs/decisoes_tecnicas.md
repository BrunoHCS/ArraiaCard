# Decisoes Tecnicas

## Banco de dados

Usar PostgreSQL em producao.

Motivo: o sistema trabalha com saldo de cartoes e varias barracas operando ao mesmo tempo. PostgreSQL permite transacoes atomicas, indices, backup gerenciado e crescimento seguro sem depender de escrita concorrente em arquivo JSON.

## Hospedagem inicial

Usar Render como primeira opcao.

Motivo: deploy simples para Node.js, HTTPS automatico, integracao com Git e PostgreSQL gerenciado. DigitalOcean App Platform fica como segunda opcao caso seja necessario mais controle de infraestrutura.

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

## QR Code e ID do cartao

O QR Code deve identificar o cartao de forma segura e sempre ser validado no servidor com usuario autenticado. O frontend nao pode decidir sozinho se um cartao pode ser usado.
