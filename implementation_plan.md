# Análise do Back-end — Cartão Festa (FestiCard)

O projeto é um sistema multi-tenant de cartões por QR Code para festas juninas. Abaixo está a análise completa do `server.js` e o que falta para produção.

---

## Resumo do Estado Atual

O back-end é um **servidor HTTP puro** (sem Express) em um único arquivo de 378 linhas, usando JSON como banco de dados em disco. É funcional como protótipo mas tem **lacunas críticas** para ir a produção.

---

## 🔴 Problemas Críticos (Segurança)

### 1. Nenhuma autenticação real — o sistema é aberto

Não existe sessão, token, nem cookie. Qualquer pessoa que conheça a URL da API pode chamar qualquer endpoint sem fazer login. O `/api/login` apenas valida o PIN e retorna dados, mas **não gera nenhum token**. As rotas seguintes não verificam quem está chamando.

**Consequência:** qualquer um pode debitar cartões, criar igrejas, excluir dados.

---

### 2. PINs armazenados em texto puro

Os PINs (`"pin": "9999"`, `"pin": "1234"`) estão salvos em texto puro no `db.json`. Em produção, qualquer pessoa com acesso ao servidor lê todas as credenciais.

---

### 3. Sem autorização por rota

Não há nenhuma verificação de **quem** está fazendo **o quê**. Um usuário com role `stall` poderia chamar endpoints de criação de igreja, exclusão de tenant, etc. A lógica de permissão existe apenas no front-end.

---

### 4. Path Traversal no serveStatic

```javascript
const filePath = pathname === "/" ? path.join(PUBLIC_DIR, "index.html") : path.join(PUBLIC_DIR, pathname);
if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath)) { ... }
```

A checagem `startsWith` pode ser bypassada com encoding de URL ou caminhos relativos dependendo do OS. Em produção, recomenda-se `path.resolve` + normalização rigorosa, ou usar um middleware dedicado (como `serve-static` do Express).

---

### 5. Sem CORS / Sem proteção CSRF

Não há nenhum header CORS configurado e nenhuma proteção contra CSRF. Se o sistema rodar online, qualquer site pode chamar a API.

---

### 6. Sem HTTPS

O README menciona que HTTPS é necessário para a câmera funcionar, mas o servidor não tem suporte a TLS. Em produção online, é obrigatório.

---

## 🟠 Problemas Arquiteturais

### 7. Banco de dados é um arquivo JSON

- **Race conditions:** duas requisições simultâneas fazem `readDb()` → modificam → `writeDb()`. A segunda sobrescreve as mudanças da primeira.
- **Performance:** o arquivo inteiro é lido e escrito a cada request. Com milhares de cartões e transações, isso degrada rápido.
- **Sem backup:** se o processo crashar durante `writeDb`, o arquivo pode ficar corrompido.
- **Sem índices:** buscar um cartão é `Array.find()` linear.

**Recomendação:** Migrar para SQLite (simples, arquivo local) ou PostgreSQL (multi-instância).

---

### 8. Sem validação de entrada

- `body.amount` aceita strings, negativos, NaN — apenas `money()` tenta arredondar.
- `body.name` pode conter HTML/scripts (XSS armazenado).
- `body.quantity` pode ser 0 ou negativo na rota de débito.
- `body.activeUntil` pode ser qualquer string, não é validado como data.
- Nenhum campo tem limite de tamanho.

---

### 9. IDs previsíveis e fracos

```javascript
const uid = (prefix) => `${prefix}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
```

`Math.random()` não é criptograficamente seguro. Com apenas 6 caracteres base-36, há ~2 bilhões de combinações — colisões são possíveis e IDs de cartão são adivinhais.

**Para cartões que funcionam como dinheiro**, IDs previsíveis significam que alguém pode chutar IDs e debitar cartões alheios.

---

### 10. Arquivo único sem separação de responsabilidades

Toda a lógica (rotas, validação, persistência, seed de dados) está em um único `server.js` de 378 linhas. Isso dificulta testes, manutenção e contribuições.

---

### 11. Sem rate limiting

Sem limite de tentativas no login (brute-force do PIN) e sem throttling nas demais rotas.

---

### 12. Sem logging estruturado

O único log é o `console.log` na inicialização. Não há registro de quem fez login, quem criou cartões, quem debitou, erros, etc.

---

## 🟡 Funcionalidades Faltantes

| # | Funcionalidade | Impacto |
|---|---|---|
| 13 | **Auditoria por usuário** | Transações não registram qual usuário executou a ação |
| 14 | **Relatório por barraca** | O extrato atual é global ou por cartão, falta relatório por barraca e por período |
| 15 | **Cancelamento/estorno de transação** | Não há como desfazer um débito errado |
| 16 | **Bloqueio de cartão** | Campo `status` existe mas nunca é verificado; não há endpoint para bloquear cartão |
| 17 | **Backup automático** | Mencionado no README como próximo passo, mas não implementado |
| 18 | **Impressão em lote dos cartões** | Mencionado no README, não implementado |
| 19 | **Paginação de transações/cartões** | Se uma igreja tiver milhares de transações, a API retorna todas de uma vez |
| 20 | **Graceful shutdown** | O servidor não trata `SIGTERM`/`SIGINT` para fechar conexões antes de morrer |
| 21 | **Health check** | Sem endpoint `/health` para monitoramento de uptime |
| 22 | **Variáveis de ambiente** | Apenas `PORT` é configurável. Caminhos, credenciais master, etc. são hardcoded |
| 23 | **Troca obrigatória de PIN no primeiro acesso** | Mencionado no README, não implementado |

---

## Proposta de Implementação — Priorizado

### Fase 1 — Segurança mínima (obrigatória antes de qualquer deploy)

#### [MODIFY] [server.js](file:///c:/Users/bruno/OneDrive/Documentos/New%20project/server.js)

1. **Autenticação com token de sessão** — Login gera um token UUID salvo no DB; cada request subsequente deve enviar esse token via header `Authorization`. Middleware valida antes de processar a rota.
2. **Autorização por role** — Cada rota verifica se o role do usuário logado tem permissão para aquela ação.
3. **Hash de PINs** — Usar `crypto.scrypt` (nativo do Node) para hash dos PINs. Login compara hash.
4. **IDs criptograficamente seguros** — Trocar `Math.random()` por `crypto.randomBytes()`.
5. **Validação de entrada** — Sanitizar e validar todos os campos recebidos (tipo, range, tamanho).
6. **CORS headers** — Configurar headers para restringir origens.
7. **Rate limiting no login** — Limitar tentativas por IP.

### Fase 2 — Resiliência e observabilidade

#### [MODIFY] [server.js](file:///c:/Users/bruno/OneDrive/Documentos/New%20project/server.js)

8. **Lock de escrita no db.json** — Serializar escritas para evitar race conditions (ou migrar para SQLite).
9. **Logging estruturado** — Registrar cada ação em um arquivo de log com timestamp, userId, tenantId, ação.
10. **Graceful shutdown** — Tratar `SIGTERM` para fechar o servidor limpo.
11. **Health check** — Endpoint `GET /api/health`.
12. **Backup automático** — Copiar `db.json` antes de cada escrita ou em intervalo de tempo.

### Fase 3 — Funcionalidades de produção

13. **Auditoria** — Adicionar `userId` em todas as transações.
14. **Estorno** — Endpoint para reverter um débito.
15. **Bloqueio de cartão** — Verificar `status` do cartão em recargas e débitos; endpoint para bloquear.
16. **Paginação** — Adicionar `?page=1&limit=50` nas rotas de listagem.
17. **Relatório por barraca e período** — Filtrar transações por `stallId` e range de datas.

### Fase 4 — Infraestrutura

18. **Migração para SQLite ou PostgreSQL** — Eliminar os problemas de concorrência e performance do JSON.
19. **Variáveis de ambiente** — `.env` para configurar PIN master, caminhos, origens CORS, etc.
20. **HTTPS / Proxy reverso** — Documentar setup com Nginx ou deploy em plataforma com TLS automático.

---

## Open Questions

> [!IMPORTANT]
> **Escopo da implementação:** Você quer que eu implemente todas as 4 fases, ou prefere focar primeiro apenas na **Fase 1 (segurança mínima)**? Isso determina o tamanho da mudança.

> [!IMPORTANT]
> **Banco de dados:** Quer manter o `db.json` com lock de escrita (simples, sem dependências extras) ou migrar para **SQLite** (mais robusto, requer o pacote `better-sqlite3`)?

> [!IMPORTANT]
> **Framework HTTP:** Quer continuar com `http` nativo do Node ou migrar para **Express** (simplifica rotas, middlewares, validação, CORS)?

> [!WARNING]
> **PINs em texto puro no db.json existente:** Se eu implementar hash de PINs, os PINs atuais do `db.json` precisarão ser migrados. Você vai precisar redefinir todos os PINs ou eu posso criar uma migração automática que lê os PINs em texto, faz hash, e salva.

---

## Verification Plan

### Automated Tests
- Testar cada endpoint da API com `fetch` em um script de teste
- Verificar que rotas protegidas retornam `401` sem token
- Verificar que roles inválidas retornam `403`
- Testar validação com inputs maliciosos (negativo, HTML, string vazia)

### Manual Verification
- Rodar o servidor e testar o fluxo completo no navegador
- Verificar que o login gera token e que as rotas funcionam com o token
- Tentar acessar rotas sem token e confirmar que são bloqueadas
