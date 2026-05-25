# Status de Execucao

## Fase atual

Fase 1 - Banco real.

## Concluido

- Fase 0 iniciada com criacao da documentacao base em `/docs`.
- Criado `docs/persona_codex.md`.
- Criado `docs/plano_producao.md`.
- Criado `docs/status_execucao.md`.
- Criado `docs/decisoes_tecnicas.md`.
- Hospedagem revisada para opcao brasileira: Locaweb Cloud/VPS.
- Plano revisado para explicitar suporte a varias igrejas simultaneas e varias barracas simultaneas por igreja.
- Adicionada dependencia `pg` para PostgreSQL.
- Criada camada de banco em `db/pool.js`, `db/migrate.js` e `db/repository.js`.
- Criada migration versionada `migrations/001_initial.sql`.
- Modeladas tabelas principais: `tenants`, `users`, `stalls`, `items`, `cards`, `transactions`, `transaction_items`, `sessions` e `audit_logs`.
- Criados indices para consultas por igreja, perfil, barraca, cartao, transacoes, sessoes e auditoria.
- Criado script `scripts/migrate-json-to-postgres.js` para importar `data/db.json` para PostgreSQL.
- Backend `server.js` migrado para usar PostgreSQL mantendo o contrato atual das APIs.
- Recargas e debitos agora usam transacao de banco e bloqueio da linha do cartao com `FOR UPDATE`.
- Criacao de cartao, lote de cartoes, barracas, produtos, recarga, debito, QR Code, login e estado continuam expondo o mesmo formato esperado pelo frontend.

## Em andamento

- Validacao com PostgreSQL real ainda pendente neste ambiente local.

## Proximo passo

- Subir/configurar PostgreSQL local ou de staging, executar `npm run db:migrate`, executar `npm run db:import-json` e validar os fluxos principais pelo navegador.

## Observacoes

- Projeto atual usa `server.js`, `public/app.js`, `public/index.html`, `public/styles.css` e `data/db.json`.
- O backend atual usa `http` nativo do Node.js e persiste todos os dados em JSON.
- Nao avancar para autenticacao ou interface antes de definir a persistencia real.
- A Fase 1 deve implementar multi-tenant real com `tenant_id`, indices e transacoes atomicas para saldo.
- A hospedagem recomendada agora e Locaweb Cloud/VPS com Node.js, PostgreSQL, Nginx, HTTPS e backups.
- Para configurar o banco, usar `DATABASE_URL` ou as variaveis `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER` e `PGPASSWORD`.
- Nesta maquina, `npm run db:migrate` falhou com `ECONNREFUSED` em `localhost:5432`, indicando PostgreSQL indisponivel no momento do teste.

## Testes executados

- `node --check server.js`
- `node --check db/repository.js`
- `node --check db/migrate.js`
- `node --check scripts/migrate-json-to-postgres.js`
- `npm run db:migrate` tentou conectar ao PostgreSQL, mas falhou por banco local indisponivel (`ECONNREFUSED localhost:5432`).

## Ultima atualizacao

- Fase 1 implementada no codigo com PostgreSQL, migrations, importador do JSON e transacoes atomicas para saldo. Falta validar em um PostgreSQL ativo.
