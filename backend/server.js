import dotenv from "dotenv";
import express from "express";
import cors from "cors";

import path from "path";
import { fileURLToPath } from "url";
import { pool } from "./db.js";

dotenv.config();
const app = express();
const port = process.env.PORT || 3000;
const isVercel = Boolean(process.env.VERCEL);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const staticDir = path.resolve(__dirname, "..", "frontend");
const defaultOrigins = [
  "http://127.0.0.1:5500",
  "http://localhost:5500",
  "http://127.0.0.1:3000",
  "http://localhost:3000",
];
const envOrigins = process.env.CORS_ORIGINS
  ? process.env.CORS_ORIGINS.split(",").map((item) => item.trim())
  : [];

function isAllowedOrigin(origin) {
  if (!origin) return true;
  if (defaultOrigins.includes(origin)) return true;
  if (envOrigins.includes(origin)) return true;
  if (/^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin)) return true;
  return false;
}

app.use(
  cors({
    origin: (origin, callback) => {
      callback(null, isAllowedOrigin(origin));
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
  }),
);

app.use(express.json());
app.use(express.static(staticDir));

async function initDb() {
  await pool.query(`
            CREATE TABLE IF NOT EXISTS tarefas (
                id SERIAL PRIMARY KEY,
                nome TEXT NOT NULL UNIQUE,
                custo NUMERIC(10, 2) NOT NULL,
                data_limite DATE NOT NULL,
                ordem INTEGER UNIQUE NOT NULL
            );
          `);
}

let initPromise = null;
function ensureDb() {
  if (!initPromise) {
    initPromise = initDb();
  }
  return initPromise;
}

app.use(async (req, res, next) => {
  try {
    await ensureDb();
    next();
  } catch (error) {
    console.error("Falha ao inicializar o banco:", error);
    res.status(500).json({ error: "Falha ao inicializar o banco" });
  }
});

app.get("/api/tarefas", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT id, nome, custo, data_limite, ordem FROM tarefas ORDER BY ordem ASC",
    );
    res.json(result.rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Erro ao buscar tarefas" });
  }
});

app.post("/api/tarefas", async (req, res) => {
  try {
    const { nome, custo, data_limite } = req.body;

    if (!nome || !custo || !data_limite) {
      return res.status(400).json({
        error: "Nome, Custo e Data Limite são obrigatórios",
      });
    }

    const ordemResult = await pool.query(
      "SELECT COALESCE(MAX(ordem), 0) + 1 AS proxima FROM tarefas",
    );
    const ordem = ordemResult.rows[0].proxima;

    const insert = await pool.query(
      `
              INSERT INTO tarefas (nome, custo, data_limite, ordem)
              VALUES ($1, $2, $3, $4)
        RETURNING id, nome, custo, data_limite, ordem
        `,
      [nome, custo, data_limite, ordem],
    );

    return res.status(201).json(insert.rows[0]);
  } catch (err) {
    console.error("Erro no POST /api/tarefas:", err);

    if (err.code === "23505") {
      return res.status(409).json({
        error: "Tarefa com mesmo nome ou ordem já existe",
      });
    }

    return res.status(500).json({
      error: "Erro interno ao criar tarefa",
    });
  }
});

app.patch("/api/tarefas/:id", async (req, res) => {
  const id = Number(req.params.id);
  const { nome, custo, data_limite } = req.body;

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "id inválido" });
  }

  if (!nome || !custo || !data_limite) {
    return res.status(400).json({
      error: "Nome, Custo e Data Limite são obrigatórios",
    });
  }

  const nomeLimpo = String(nome).trim();
  const custoNumero = Number(custo);
  const dataValida = /^\d{4}-\d{2}-\d{2}$/.test(String(data_limite));

  if (!nomeLimpo) {
    return res.status(400).json({ error: "Nome inválido" });
  }
  if (!Number.isFinite(custoNumero) || custoNumero < 0) {
    return res.status(400).json({ error: "Custo inválido" });
  }
  if (!dataValida) {
    return res.status(400).json({ error: "Data limite inválida" });
  }

  try {
    const updated = await pool.query(
      `
      UPDATE tarefas
      SET nome = $1, custo = $2, data_limite = $3
      WHERE id = $4
      RETURNING id, nome, custo, data_limite, ordem
      `,
      [nomeLimpo, custoNumero, data_limite, id],
    );

    if (updated.rows.length === 0) {
      return res.status(404).json({ error: "Tarefa não encontrada" });
    }

    return res.json(updated.rows[0]);
  } catch (err) {
    console.error("Erro no PATCH /api/tarefas/:id:", err);

    if (err.code === "23505") {
      return res.status(409).json({
        error: "Já existe uma tarefa com esse nome",
      });
    }

    return res.status(500).json({ error: "Erro ao editar tarefa" });
  }
});

app.put("/api/tarefas/reordenar", async (req, res) => {
  const { ids } = req.body;

  if (!Array.isArray(ids) || ids.length === 0) {
    return res.status(400).json({ error: "ids deve ser um array não vazio" });
  }

  // valida: só inteiros
  if (!ids.every((x) => Number.isInteger(x))) {
    return res.status(400).json({ error: "ids deve conter apenas inteiros" });
  }
  if (new Set(ids).size !== ids.length) {
    return res.status(400).json({ error: "ids não pode conter duplicados" });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const totalResult = await client.query(
      "SELECT COUNT(*)::int AS total FROM tarefas",
    );
    const total = totalResult.rows[0].total;
    if (total !== ids.length) {
      await client.query("ROLLBACK");
      return res
        .status(400)
        .json({ error: "ids deve conter todas as tarefas" });
    }

    const existingResult = await client.query(
      "SELECT id FROM tarefas WHERE id = ANY($1::int[])",
      [ids],
    );
    if (existingResult.rows.length !== ids.length) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "ids contém tarefa inexistente" });
    }

    // 1) Move para faixa temporária para evitar conflito de UNIQUE(ordem)
    await client.query(
      "UPDATE tarefas SET ordem = -id WHERE id = ANY($1::int[])",
      [ids],
    );

    // 2) Aplica a ordem final 1..N conforme o array recebido
    for (let i = 0; i < ids.length; i++) {
      await client.query("UPDATE tarefas SET ordem = $1 WHERE id = $2", [
        i + 1,
        ids[i],
      ]);
    }

    await client.query("COMMIT");
    return res.json({ ok: true });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Erro reordenando:", err);

    return res.status(500).json({ error: "Erro ao reordenar tarefas" });
  } finally {
    client.release();
  }
});

app.delete("/api/tarefas/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "id inválido" });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const current = await client.query(
      "SELECT id, ordem FROM tarefas WHERE id = $1",
      [id],
    );
    if (current.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Tarefa não encontrada" });
    }

    const removedOrder = current.rows[0].ordem;

    await client.query("DELETE FROM tarefas WHERE id = $1", [id]);
    await client.query(
      "UPDATE tarefas SET ordem = ordem - 1 WHERE ordem > $1",
      [removedOrder],
    );

    await client.query("COMMIT");
    return res.status(204).send();
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Erro no DELETE /api/tarefas/:id:", err);
    return res.status(500).json({ error: "Erro ao excluir tarefa" });
  } finally {
    client.release();
  }
});

if (!isVercel) {
  ensureDb()
    .then(() => {
      app.listen(port, () => {
        console.log(`Servidor rodando na porta ${port}`);
      });
    })
    .catch((error) => {
      console.error("Falha ao inicializar o banco:", error);
      process.exit(1);
    });
}

export default app;
