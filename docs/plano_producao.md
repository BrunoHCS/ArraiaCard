# Plano de Producao - FestiCard

## Resumo

O FestiCard deve sair de um prototipo com `db.json` para uma aplicacao preparada para producao, com banco real, autenticacao segura, separacao de perfis, relatorios melhores, impressao de cartoes e publicacao versionada.

O trabalho deve ser feito em fases pequenas para economizar tokens e contexto. Cada sessao do Codex deve ler os arquivos em `/docs`, executar apenas o proximo passo pendente e atualizar `docs/status_execucao.md`.

## Estado atual

- Backend em `server.js`.
- Frontend estatico em `public/app.js`, `public/index.html` e `public/styles.css`.
- Persistencia em `data/db.json`.
- Login por PIN.
- Permissoes aplicadas principalmente no frontend.
- Admin do sistema, igreja e barraca ainda compartilham o mesmo fluxo de login.

## Fase 0 - Preparacao

Objetivo: organizar memoria do projeto e reduzir repeticao no chat.

Entregas:

- Criar `docs/persona_codex.md`.
- Criar `docs/plano_producao.md`.
- Criar `docs/status_execucao.md`.
- Criar `docs/decisoes_tecnicas.md`.
- Registrar a fase atual e o proximo passo.

## Fase 1 - Banco real

Objetivo: sair do `db.json` e preparar PostgreSQL sem mudar o comportamento principal.

Entregas:

- Adicionar dependencia de PostgreSQL.
- Criar camada de banco.
- Criar migrations versionadas.
- Modelar tabelas principais:
  - tenants
  - users
  - stalls
  - items
  - cards
  - transactions
  - transaction_items
  - sessions
  - audit_logs
- Criar script de migracao de `data/db.json`.
- Manter os fluxos existentes funcionando.
- Atualizar `docs/status_execucao.md`.

Critérios de aceite:

- Aplicacao consegue rodar usando PostgreSQL.
- Dados atuais conseguem ser migrados do JSON.
- Criacao de cartao, recarga, debito, barracas, produtos e relatorios continuam funcionando.
- Nenhuma alteracao visual grande deve entrar nesta fase.

## Fase 2 - Autenticacao e seguranca

Objetivo: proteger o sistema antes de novas telas.

Entregas:

- Substituir PIN simples por login com senha hash.
- Criar sessao segura.
- Proteger rotas no servidor.
- Implementar autorizacao por perfil.
- Validar QR/ID apenas com usuario autenticado.
- Adicionar rate limit no login.
- Adicionar logs de auditoria para recarga, debito, criacao de cartao e mudancas administrativas.

Critérios de aceite:

- Rotas privadas retornam erro sem sessao valida.
- `stall` nao acessa recursos de igreja ou sistema.
- `church_admin` nao acessa dados de outra igreja.
- `system_admin` nao depende de uma igreja selecionada para administrar o sistema.
- Recargas e debitos registram usuario executor.

## Fase 3 - Separacao dos perfis

Objetivo: separar admin do sistema, admin da igreja e barraca.

Entregas:

- Criar fluxo proprio para admin do sistema em `/admin`.
- Criar fluxo proprio para admin da igreja em `/igreja`.
- Criar fluxo proprio para barraca em `/barraca`.
- Remover visao de `Barraca` do admin da igreja.
- Garantir que as permissoes estejam no backend e nao apenas na interface.

Critérios de aceite:

- Admin do sistema nao usa a mesma tela operacional da igreja.
- Admin da igreja nao ve tela de venda da barraca.
- Barraca ve apenas a tela de venda.
- URLs separadas funcionam diretamente no navegador.

## Fase 4 - Ajustes de interface e regras

Objetivo: implementar os ajustes solicitados para operacao.

Entregas:

- Renomear primeira aba `Cartoes` para `Recargas`.
- Deixar `Recargas` apenas com busca/leitura de cartao e recarga.
- Na segunda aba `Cartoes`, adicionar criacao e impressao.
- Impressao do cartao deve mostrar apenas QR Code e ID do cartao, sem valor.
- Criar design simples e bonito para o cartao impresso.
- Em `Relatorios`, manter extrato geral.
- Adicionar extrato individual por digitacao do ID do cartao.
- Adicionar relatorio de venda por barraca com quantidade vendida e valor total.
- No perfil da barraca, permitir carrinho com mais de um item por venda.

Critérios de aceite:

- Venda pode conter itens diferentes e quantidades diferentes.
- Total da venda e mostrado antes da confirmacao.
- Debito acontece uma unica vez pelo total.
- Relatorio por barraca soma quantidade e valor por item/barraca.
- Cartao impresso nao exibe saldo.

## Fase 5 - Publicacao e versionamento

Objetivo: preparar deploy seguro e repetivel.

Entregas:

- Criar `.env.example`.
- Criar instrucoes de deploy.
- Configurar ambiente esperado para Render.
- Definir variaveis de ambiente obrigatorias.
- Criar checklist de staging.
- Criar checklist de producao.
- Definir estrategia de tags:
  - `v0.1.0`: prototipo atual.
  - `v0.2.0`: banco real.
  - `v0.3.0`: autenticacao segura.
  - `v1.0.0`: primeira versao de producao.

Critérios de aceite:

- Uma pessoa consegue publicar seguindo a documentacao.
- Staging deve ser testado antes da producao.
- Backups e variaveis sensiveis estao documentados.

## Hospedagem

Opcao recomendada inicial: Render.

Motivos:

- Deploy simples via Git.
- HTTPS automatico.
- PostgreSQL gerenciado.
- Bom suficiente para 10 a 15 barracas e varias transacoes por minuto.

Opcao alternativa: DigitalOcean App Platform.

Usar DigitalOcean se o projeto precisar de mais controle operacional, rede, VPS ou evoluir para uma infraestrutura mais customizada.

## Procedimento para novas sessoes do Codex

Use este prompt curto:

```text
Leia docs/persona_codex.md, docs/plano_producao.md, docs/decisoes_tecnicas.md e docs/status_execucao.md.
Continue apenas o proximo passo pendente.
Faca mudancas pequenas, teste, e atualize docs/status_execucao.md no final.
```

## Regras de economia de tokens

- Nao colar o plano inteiro novamente no chat.
- Usar `/docs` como memoria fixa.
- Executar uma fase por vez.
- Atualizar `docs/status_execucao.md` ao final de cada etapa.
- Pedir resumo final curto com arquivos alterados, testes e proximo passo.

## Assumptions

- O projeto continua neste repositorio.
- PostgreSQL sera o banco de producao.
- Render sera a primeira hospedagem avaliada.
- Os arquivos `.md` em `/docs` serao a memoria principal do projeto.
- Mudancas de seguranca tem prioridade sobre mudancas visuais.
