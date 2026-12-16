# Feiras Locais

Plataforma web full-stack construída com **Node.js puro (sem Express)** e **SQLite** (`node:sqlite`), sem dependências externas (`0` pacotes npm).

## Estrutura do Projeto

```
feiras-locais/
├── api/index.js               # Entrypoint serverless da Vercel
├── vercel.json                # Rewrites /api/* e headers para Vercel
├── server.js                  # Servidor HTTP nativo local (node:http)
├── package.json               # Node 24.x (zero dependências externas)
├── data/
│   └── feiras.sqlite          # Banco SQLite gerado e populado
├── public/                    # Frontend estático (HTML + CSS + JS)
│   ├── index.html
│   ├── favicon.svg
│   ├── css/style.css
│   └── js/app.js
├── src/
│   ├── app.js                 # Montagem de rotas e arquivos estáticos
│   ├── http/router.js         # Roteador HTTP nativo, parser JSON e static server
│   ├── db/
│   │   ├── schema.sql         # DDL das tabelas SQLite
│   │   ├── database.js        # Conexão node:sqlite, transações e seed inicial
│   │   └── init.js            # Script CLI para criar/popular data/feiras.sqlite
│   ├── middleware/auth.js     # Autenticação via Bearer token e controle de perfil
│   ├── utils/crypto.js        # Hash de senhas (scrypt) e tokens de sessão
│   └── routes/
│       ├── auth.js
│       ├── fairs.js
│       ├── favorites.js
│       ├── products.js
│       ├── cart.js
│       ├── orders.js
│       └── participants.js
└── test/
    └── api.test.js            # Testes automatizados de ponta a ponta
```

## Como rodar localmente (sem `npm install`)

Requer **Node.js 24+** (`node:sqlite` nativo):

```bash
npm run db:init
npm start
```

Acesse `http://localhost:3000`.

## Testes

```bash
npm test
```

## Deploy na Vercel

1. Envie todos os arquivos para o GitHub (sem `node_modules`, pois o projeto não possui dependências externas).
2. Na Vercel, mantenha *Framework Preset* como **Other**.
3. `vercel.json` + `api/index.js` + `engines.node: "24.x"` executam a API diretamente no runtime Node.js 24 com SQLite em `/tmp/feiras.sqlite` na Vercel.
