# Simple Todo List

Aplicação simples de lista de tarefas com frontend estático e API em Node.js/Express usando PostgreSQL.

## Requisitos
- Node.js 18+
- PostgreSQL

## Instalação
```bash
cd backend
npm install
```

## Configuração
Crie um arquivo `.env` na pasta `backend/`.

Exemplo:
```env
# Opção 1: string única de conexão
DATABASE_URL=postgres://usuario:senha@localhost:5432/todo

# Opção 2: variáveis separadas
PGUSER=usuario
PGPASSWORD=senha
PGHOST=localhost
PGPORT=5432
PGDATABASE=todo

# Opcional
PORT=3000
CORS_ORIGINS=http://localhost:5500,http://127.0.0.1:5500
```

## Executar
```bash
cd backend
npm run dev
```

Servidor disponível em `http://localhost:3000`.

## Endpoints principais
- `GET /api/tarefas`
- `POST /api/tarefas`
- `PATCH /api/tarefas/:id`
- `PUT /api/tarefas/reordenar`
- `DELETE /api/tarefas/:id`

## Estrutura
- `backend/`: API, conexão com banco e regras de negócio
- `frontend/`: arquivos estáticos da interface
