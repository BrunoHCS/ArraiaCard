# Cartao Festa - prototipo

Sistema sazonal para festas juninas e eventos pontuais. Ele cria cartoes por QR Code, permite colocar creditos numericos no cartao e debitar itens nas barracas. Nao faz transacao financeira.

## Como rodar localmente

```bash
npm install
npm start
```

Acesse:

```text
http://localhost:3000
```

Para usar no celular, conecte todos os aparelhos na mesma rede Wi-Fi e acesse pelo IP do computador que esta rodando o sistema:

```text
http://IP-DO-COMPUTADOR:3000
```

Observacao importante: muitos celulares bloqueiam camera em paginas `http://IP-DO-COMPUTADOR`. O campo de ID manual continua funcionando, mas para leitura de QR Code pela camera o ideal e publicar com HTTPS.

## Acessos de demo

- Admin do Sistema: PIN `9999`
- Igreja: PIN `1234`
- Barraca: PIN `2222`

O prototipo ja vem com 6 igrejas separadas. Cada igreja tem seus proprios cartoes, barracas, usuarios e transacoes.

## Perfis

- Admin do Sistema: perfil master. Acessa tudo, controla aluguel, liga/desliga igrejas e cria perfis de igrejas.
- Admin do Sistema: tambem pode excluir uma igreja e todos os dados dela.
- Igreja: cria e exclui perfis das barracas, cadastra/exclui produtos, edita preco de produtos, gera QR Codes, recarrega cartoes e acessa relatorio com extrato geral ou por cartao.
- Barraca: le o cartao do cliente, informa a quantidade comprada, vende o item e debita o valor total do cartao.

## Fluxo principal

1. O perfil da igreja entra no sistema.
2. A igreja gera um cartao com credito inicial, por exemplo R$50,00.
3. O sistema mostra o ID e o QR Code do cartao.
4. O cliente leva o cartao ate a barraca.
5. A barraca le o QR Code ou digita o ID do cartao.
6. A barraca toca no item vendido e o valor e debitado do saldo.

## Ligar e desligar por igreja

O Admin do Sistema acessa a aba `Aluguel` e pode:

- ligar o acesso da igreja;
- desligar o acesso da igreja;
- definir a data de validade do aluguel.
- criar uma nova igreja com PIN inicial.

Se a igreja renovar por mais um mes, basta atualizar a data de validade. Se nao renovar, desligue o acesso.

## Distribuicao simples recomendada

Para eventos pequenos, a forma mais simples e robusta e rodar uma instancia por cliente/evento:

1. Separe uma pasta do sistema por igreja ou evento.
2. Rode o app em um notebook, mini PC ou servidor barato.
3. Conecte caixa e barracas na mesma rede.
4. Ao fim do aluguel, desligue a igreja pela tela `Aluguel` ou pare o servidor.

Para atender 6 igrejas no mesmo periodo, existem duas opcoes simples:

- uma unica instancia com as 6 igrejas cadastradas, como neste prototipo;
- uma instancia separada por igreja, mudando a porta ou o servidor.

Para aluguel, a primeira opcao e mais facil de operar. Para isolamento maximo dos dados, a segunda opcao e mais segura.

## Deploy online simples

Opcoes praticas:

- Render, Railway ou Fly.io para hospedar o Node.js;
- um VPS simples com Node.js e PM2;
- computador local no evento, quando a internet for instavel.

Para evento presencial, eu recomendo computador local ou mini PC no caixa, porque o sistema continua funcionando mesmo com internet ruim. Para acesso remoto e controle centralizado dos alugueis, use VPS.

Se a leitura pela camera for obrigatoria, prefira um deploy com HTTPS, como Render, Railway, Fly.io ou VPS com dominio e certificado. Se rodar apenas na rede local sem HTTPS, planeje usar o campo de ID manual ou configurar HTTPS local antes do evento.

## Dados

Os dados ficam em `data/db.json`. Para producao real, o ideal e migrar para PostgreSQL ou SQLite com backup automatico, mas o arquivo JSON deixa o prototipo simples para validar o fluxo.

## Proximos passos para producao

- Autenticacao real com senhas criptografadas.
- Auditoria por usuario em cada recarga e debito.
- Relatorio por barraca, por periodo e por cartao.
- Impressao em lote dos cartoes.
- Backup automatico antes e depois do evento.
- Senhas por usuario com recuperacao e troca obrigatoria no primeiro acesso.
