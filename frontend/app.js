// import Sortable from "sortablejs";
const API_BASE = window.location.port === "5500" ? "http://localhost:3000" : "";

const taskList = document.querySelector(".taskList");
const taskRows = document.querySelector(".cardRow");

const form = document.querySelector(".taskForm");
const dialog = document.querySelector("#newTask");
const includeBtn = document.querySelector('button[commandfor="newTask"]');
const formTitle = document.querySelector(".taskForm h2");
const submitBtn = document.querySelector('.taskForm button[type="submit"]');
const priceSumEl = document.querySelector(".priceSum");
const nomeEl = document.querySelector("#nome");
const custoEl = document.querySelector("#preco");
const dataEl = document.querySelector("#data_limite");
const MAX_CUSTO = 99_999_999.99;

const msg = document.querySelector("#msg");
let editingTaskId = null;

function getActionLabel(method) {
  const labels = {
    POST: "criar",
    PATCH: "atualizar",
    DELETE: "excluir",
    PUT: "salvar",
    GET: "carregar",
  };
  return labels[method] ?? "processar";
}

function getHttpStatusMessage(status, fallback) {
  if (status === 400 || status === 422) return fallback || "Dados inválidos.";
  if (status === 404) return "Recurso não encontrado.";
  if (status >= 500)
    return "Erro interno no servidor. Tente novamente em instantes.";
  return fallback || `Erro inesperado (HTTP ${status}).`;
}

function getNetworkMessage(error) {
  if (error?.name === "AbortError")
    return "Tempo de resposta excedido. Tente novamente.";
  if (error instanceof TypeError)
    return "Não foi possível conectar ao servidor. Verifique sua conexão.";
  return null;
}

async function parseApiError(res, { method, fallback }) {
  let detail = "";
  try {
    const body = await res.json();
    detail = body?.error || body?.message || "";
  } catch {}

  const action = getActionLabel(method);
  const statusMessage = getHttpStatusMessage(res.status, detail || fallback);
  return new Error(`Não foi possível ${action}: ${statusMessage}`);
}

function validateCusto(value) {
  const texto = String(value ?? "").trim();
  if (!texto) {
    return { ok: false, error: "Informe um custo maior ou igual a zero." };
  }
  if (!/^\d+(\.\d{1,2})?$/.test(texto)) {
    return { ok: false, error: "Use no máximo 2 casas decimais no custo." };
  }

  const numero = Number(texto);
  if (!Number.isFinite(numero) || numero < 0) {
    return { ok: false, error: "Informe um custo maior ou igual a zero." };
  }
  if (numero > MAX_CUSTO) {
    return { ok: false, error: `Custo máximo: ${MAX_CUSTO}.` };
  }

  return { ok: true, value: texto };
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();

  const nome = nomeEl.value.trim();
  const custo = custoEl.value;
  const data_limite = dataEl.value;
  const custoValidado = validateCusto(custo);

  if (!nome) return setMsg("Informe o nome.", "erro");
  if (!custoValidado.ok) return setMsg(custoValidado.error, "erro");
  if (!data_limite) return setMsg("Informe a data limite.", "erro");

  const payload = {
    nome,
    custo: custoValidado.value,
    data_limite,
  };

  try {
    setMsg("Salvando...", "info");

    const isEdit = editingTaskId !== null;
    const url = isEdit
      ? `${API_BASE}/api/tarefas/${editingTaskId}`
      : `${API_BASE}/api/tarefas`;
    const method = isEdit ? "PATCH" : "POST";

    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      throw await parseApiError(res, {
        method,
        fallback: "Não foi possível validar os dados da tarefa.",
      });
    }
    form.reset();
    setMsg(isEdit ? "Tarefa atualizada!" : "Tarefa adicionada!", "sucesso");
    startCreateMode();

    await loadTasks();

    if (dialog?.open) dialog.close();
  } catch (err) {
    console.error(err);
    const networkMessage = getNetworkMessage(err);
    setMsg(
      networkMessage || err.message || "Não foi possível salvar a tarefa.",
      "erro",
    );
  }
});

taskList.addEventListener("click", async (e) => {
  const card = e.target.closest(".taskCard");
  if (!card) return;

  const editBtn = e.target.closest(".edit");
  if (editBtn) {
    const id = Number(card.dataset.id);
    if (!id) return;

    startEditMode({
      id,
      nome: card.dataset.nome ?? "",
      custo: card.dataset.custo ?? "",
      data_limite: card.dataset.dataLimite ?? "",
    });
    dialog?.showModal();
    return;
  }

  const btn = e.target.closest(".remove");
  if (!btn) return;

  const id = card?.dataset?.id;
  if (!id) return;

  const nome = card.querySelector(".name")?.textContent ?? "tarefa";
  const ok = confirm(`Excluir "${nome}"?`);
  if (!ok) return;

  try {
    const res = await fetch(`${API_BASE}/api/tarefas/${id}`, {
      method: "DELETE",
    });

    if (!res.ok) {
      throw await parseApiError(res, {
        method: "DELETE",
        fallback: `Não foi possível excluir "${nome}".`,
      });
    }

    await loadTasks();
    setMsg(`Tarefa "${nome}" excluída com sucesso.`, "sucesso");
  } catch (err) {
    console.error(err);
    const networkMessage = getNetworkMessage(err);
    setMsg(
      networkMessage || err.message || `Não foi possível excluir "${nome}".`,
      "erro",
    );
  }
});

/**
 *
 */
async function loadTasks() {
  try {
    const res = await fetch(`${API_BASE}/api/tarefas`);

    if (!res.ok) {
      throw await parseApiError(res, {
        method: "GET",
        fallback: "Não foi possível carregar as tarefas.",
      });
    }

    const tasks = await res.json();
    renderList(tasks);
  } catch (err) {
    console.error(err);
    taskList.innerHTML = `<p class="empty">Não foi possível carregar as tarefas.</p>`;
    const networkMessage = getNetworkMessage(err);
    setMsg(
      networkMessage || err.message || "Falha ao carregar tarefas.",
      "erro",
    );
  }
}

/**
 *
 * @param {*} list
 * @returns
 */
function renderList(list) {
  calculateSum(list);

  if (!Array.isArray(list) || list.length === 0) {
    taskList.innerHTML = `<p class="empty">Nenhuma tarefa cadastrada</p>`;
    return;
  }

  taskList.innerHTML = list
    .map((item) => {
      const id = item.id;
      const nome = item.nome;
      const custo = Number(item.custo);
      const preco = formatPrice(item.custo);
      const dataIso = String(item.data_limite).slice(0, 10);
      const data = formatDate(dataIso);
      const ordem = item.ordem;
      const highlightClass = custo >= 1000 ? "taskCard--high" : "";

      return `
            <section class="cardRow" data-ordem-id="${ordem}">
                <section class="taskCard ${highlightClass}" data-id="${id}" data-nome="${escapeAttr(nome)}" data-custo="${escapeAttr(item.custo)}" data-data-limite="${escapeAttr(dataIso)}">
                    <div class="dragIcon"><i class="fa-solid fa-arrows-up-down-left-right"></i></div>
                    <div class="id">${id}</div>
                    <div class="name">${nome}</div>
                    <div class="date">${data}</div>
                    <div class="price">${preco}</div>
                    <div class="actionBtn">
                        <button class="edit"><i class="fa-regular fa-pen-to-square"></i> Editar</button>
                        <button class="remove"><i class="fa-regular fa-trash-can"></i> Remover</button>
                    </div>
                </section>
            </section>
        `;
    })
    .join("");

  initSortable();
}

let sortableInstance = null;

function initSortable() {
  if (!taskList) return;
  if (typeof Sortable === "undefined") return;

  if (sortableInstance) {
    sortableInstance.destroy();
    sortableInstance = null;
  }

  sortableInstance = new Sortable(taskList, {
    animation: 150,
    ghostClass: "drag-ghost",
    chosenClass: "drag-chosen",
    dragClass: "drag-dragging",

    draggable: ".cardRow",

    handle: ".dragIcon",

    onEnd: async () => {
      try {
        const ids = Array.from(taskList.querySelectorAll(".taskCard")).map(
          (el) => Number(el.dataset.id),
        );

        const res = await fetch(`${API_BASE}/api/tarefas/reordenar`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids }),
        });

        if (!res.ok) {
          throw await parseApiError(res, {
            method: "PUT",
            fallback: "Não foi possível salvar a nova ordem das tarefas.",
          });
        }
      } catch (err) {
        console.error(err);
        const networkMessage = getNetworkMessage(err);
        setMsg(
          networkMessage ||
            err.message ||
            "Não foi possível salvar a nova ordem.",
          "erro",
        );

        await loadTasks();
      }
    },
  });
}

function checkIdsOrder() {
  const cards = document.querySelectorAll(".taskCard");
  return Array.from(cards).map((el) => Number(el.dataset.id));
}

async function saveOrder() {
  const ids = checkIdsOrder();

  const res = await fetch(`${API_BASE}/api/tarefas/reordenar`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids }),
  });

  if (!res.ok) {
    throw new Error(`Falha ao salvar ordem: HTTP ${res.status}`);
  }
}

/**
 *
 * @param {*} texto
 * @param {*} tipo
 */
function setMsg(texto, tipo = "info") {
  msg.textContent = texto;
  msg.dataset.tipo = tipo;
}

/**
 *
 * @param {*} date
 * @returns
 */
function formatDate(date) {
  const format = String(date).slice(0, 10);
  const [y, m, d] = format.split("-");

  return `${d}/${m}/${y}`;
}

/**
 *
 * @param {*} value
 * @returns
 */
function formatPrice(value) {
  const valor = Number(value);

  if (!Number.isFinite(valor)) return "R$ 0";

  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(valor);
}

/**
 *
 * @param {*} array
 */
function calculateSum(array) {
  const total = Array.isArray(array)
    ? array.reduce((acc, item) => acc + Number(item?.custo || 0), 0)
    : 0;

  if (!priceSumEl) return;
  priceSumEl.textContent = `Custo estimado: ${formatPrice(total)}`;
}

function startCreateMode() {
  editingTaskId = null;
  if (formTitle) formTitle.textContent = "Nova tarefa";
  if (submitBtn) submitBtn.textContent = "Salvar";
}

function startEditMode(task) {
  editingTaskId = task.id;
  if (formTitle) formTitle.textContent = "Editar tarefa";
  if (submitBtn) submitBtn.textContent = "Atualizar";
  nomeEl.value = task.nome;
  custoEl.value = task.custo;
  dataEl.value = task.data_limite;
  setMsg("", "info");
}

function escapeAttr(value) {
  return String(value).replaceAll('"', "&quot;");
}

includeBtn?.addEventListener("click", () => {
  form.reset();
  setMsg("", "info");
  startCreateMode();
});

dialog?.addEventListener("close", () => {
  form.reset();
  setMsg("", "info");
  startCreateMode();
});

window.addEventListener("DOMContentLoaded", loadTasks);
