const crypto = require("crypto");
const { neon } = require("@neondatabase/serverless");

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const bad = (m) => {
  throw new HttpError(400, m);
};

/* ---------- banco ---------- */
let _sql;
const db = (text, params = []) => {
  if (!process.env.DATABASE_URL) {
    throw new HttpError(500, "DATABASE_URL não configurada (conecte o banco Neon ao projeto na Vercel)");
  }
  _sql = _sql || neon(process.env.DATABASE_URL);
  return _sql.query(text, params);
};

const limpa = (e) => {
  let m = String((e && e.message) || e);
  try {
    const u = new URL(process.env.DATABASE_URL);
    [u.username, u.password, u.hostname].filter(Boolean).forEach((s) => {
      m = m.split(s).join("***");
    });
  } catch (_) {}
  return m.slice(0, 300);
};

const DDL = [
  `create table if not exists clientes (id serial primary key, nome text not null, telefone text, email text, documento text, endereco text, criado_em timestamptz default now())`,
  `create table if not exists orcamentos (id serial primary key, cliente_nome text not null, telefone text not null, email text, servico text not null, largura numeric not null, altura numeric not null, quantidade int not null, acabamento text not null default 'padrao', instalacao boolean not null default false, total numeric not null, status text not null default 'novo', prazo date, criado_em timestamptz default now())`,
  `create table if not exists documentos (id serial primary key, nome text not null, categoria text, cliente text, mime text, tamanho int, dados text not null, criado_em timestamptz default now())`,
  `create table if not exists ponto (id serial primary key, funcionario text not null, tipo text not null, selfie text, criado_em timestamptz default now())`,
  `alter table clientes add column if not exists documento text`,
  `alter table clientes add column if not exists endereco text`,
  `alter table orcamentos add column if not exists prazo date`,
];

// Cria as tabelas que faltarem, uma vez por inicialização da função.
let ready;
let lastErr = "";
const ensure = () =>
  ready ||
  (ready = (async () => {
    for (const q of DDL) await db(q);
  })().catch((e) => {
    ready = null;
    lastErr = limpa(e);
    if (e instanceof HttpError) throw e;
    throw new HttpError(500, "Banco indisponível. Abra /api/saude para ver o diagnóstico.");
  }));

/* ---------- senha do painel ---------- */
const h = (s) => crypto.createHash("sha256").update(String(s)).digest();
const isAdmin = (req) => {
  const pass = (process.env.ADMIN_PASSWORD || "").trim();
  if (!pass) return false;
  const sent = String(req.headers.authorization || "").replace(/^Bearer /, "").trim();
  return crypto.timingSafeEqual(h(sent), h(pass));
};
const admin = (req) => {
  if (!(process.env.ADMIN_PASSWORD || "").trim()) {
    throw new HttpError(503, "A senha do painel (ADMIN_PASSWORD) não está configurada na Vercel");
  }
  if (!isAdmin(req)) throw new HttpError(401, "Acesso negado");
};

/* ---------- utilidades ---------- */
const body = (req) => {
  let b = req.body;
  if (typeof b === "string") {
    try {
      b = JSON.parse(b);
    } catch (_) {
      bad("JSON inválido");
    }
  }
  if (!b || typeof b !== "object") bad("Corpo da requisição vazio");
  return b;
};
const str = (v, max) => String(v == null ? "" : v).trim().slice(0, max);
const idParam = (req) => {
  const n = parseInt(new URL(req.url, "http://x").searchParams.get("id"), 10);
  if (!(n > 0)) bad("Informe o id");
  return n;
};
const hasId = (req) => new URL(req.url, "http://x").searchParams.has("id");
const dataOk = (p) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p)) return false;
  const d = new Date(p + "T00:00:00Z");
  return !isNaN(d) && d.toISOString().slice(0, 10) === p;
};

/* Tabela de preços por m² (o servidor recalcula o total, o cliente não altera) */
const SERVICOS = {
  "Banner em lona": 45,
  "Adesivo vinil": 60,
  "Fachada em ACM": 280,
  "Lona backlight": 120,
  Envelopamento: 90,
  "Placa em PVC": 150,
};
const ACABAMENTO = { padrao: 1, laminado: 1.15, urgente: 1.3 };
const tem = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const preco = (serv, l, a, q, acab, inst) => {
  if (!tem(SERVICOS, serv) || !tem(ACABAMENTO, acab)) return null;
  const t = l * a * q * SERVICOS[serv] * ACABAMENTO[acab] + (inst ? 120 : 0);
  return Math.round(t * 100) / 100;
};

/* Envolve cada função: garante banco pronto e responde sempre em JSON */
const route = (fn) => async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    await ensure();
    await fn(req, res);
  } catch (e) {
    const known = e instanceof HttpError;
    if (!known) console.error(e);
    const out = { erro: known ? e.message : "Erro no servidor" };
    if (!known && isAdmin(req)) out.detalhe = limpa(e);
    res.status(known ? e.status : 500).json(out);
  }
};

module.exports = { db, route, admin, body, str, idParam, hasId, dataOk, bad, preco, ensure, limpa, HttpError, getErr: () => lastErr };
