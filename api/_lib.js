const crypto = require("crypto");
const { neon } = require("@neondatabase/serverless");

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (m) => { throw new HttpError(400, m); };

let _sql;
const db = (text, params = []) => {
  if (!process.env.DATABASE_URL) throw new HttpError(500, "DATABASE_URL não configurada na Vercel");
  _sql = _sql || neon(process.env.DATABASE_URL);
  return _sql.query(text, params);
};
const rowsOf = (r) => (Array.isArray(r) ? r : (r && Array.isArray(r.rows) ? r.rows : []));
const limpa = (e) => {
  let m = String((e && e.message) || e);
  try {
    const u = new URL(process.env.DATABASE_URL);
    [u.username, u.password, u.hostname].filter(Boolean).forEach((s) => { m = m.split(s).join("***"); });
  } catch (_) {}
  return m.slice(0, 300);
};

const DDL = [
  `create table if not exists clientes (id serial primary key, nome text not null, telefone text, email text, documento text, endereco text, criado_em timestamptz default now())`,
  `create table if not exists orcamentos (id serial primary key, cliente_nome text not null, telefone text not null, email text, servico text not null, largura numeric not null, altura numeric not null, quantidade int not null, acabamento text not null default 'padrao', instalacao boolean not null default false, total numeric not null, status text not null default 'novo', prazo date, criado_em timestamptz default now())`,
  `create table if not exists documentos (id serial primary key, nome text not null, categoria text, cliente text, mime text, tamanho int, dados text not null, criado_em timestamptz default now())`,
  `create table if not exists ponto (id serial primary key, funcionario text not null, tipo text not null, selfie text, criado_em timestamptz default now())`,
  `create table if not exists produtos (id serial primary key, nome text not null, unidade text not null default 'm²', valor_unitario numeric(12,2) not null default 0, categoria text, ativo boolean not null default true, criado_em timestamptz default now())`,
  `create table if not exists usuarios (id serial primary key, nome text not null, email text unique not null, senha_hash text not null, role text not null default 'operador', ativo boolean not null default true, criado_em timestamptz default now())`,
  `alter table clientes add column if not exists documento text`,
  `alter table clientes add column if not exists endereco text`,
  `alter table orcamentos add column if not exists prazo date`,
  `alter table orcamentos add column if not exists produto_id int`,
  `alter table orcamentos add column if not exists unidade text`,
  `alter table orcamentos add column if not exists valor_unitario numeric`,
  `alter table orcamentos add column if not exists criado_por text`,
  `alter table orcamentos add column if not exists descricao text`,
];

const SEED = [
  ["Banner em lona 440g", "m²", 45, "Impressão"],
  ["Adesivo vinil brilho", "m²", 60, "Impressão"],
  ["Fachada em ACM", "m²", 280, "Fachada"],
  ["Lona backlight", "m²", 120, "Impressão"],
  ["Envelopamento automotivo", "m²", 90, "Aplicação"],
  ["Placa em PVC 3mm", "m²", 150, "Fachada"],
  ["Faixa em lona", "m²", 55, "Impressão"],
  ["Cartão de visita", "und", 1.2, "Papelaria"],
  ["Panfleto A5", "und", 0.85, "Papelaria"],
  ["Adesivo recorte eletrônico", "m²", 75, "Impressão"],
  ["Wind banner", "und", 180, "Displays"],
  ["Totem em MDF", "und", 450, "Displays"],
];

let ready, lastErr = "";
const ensure = () => ready || (ready = (async () => {
  for (const q of DDL) await db(q);
  const c = rowsOf(await db("select count(*)::int as c from produtos"));
  if (!(c[0] && c[0].c > 0)) {
    for (const p of SEED) {
      await db("insert into produtos (nome,unidade,valor_unitario,categoria) values ($1,$2,$3,$4)", p);
    }
  }
})().catch((e) => {
  ready = null; lastErr = limpa(e);
  if (e instanceof HttpError) throw e;
  throw new HttpError(500, "Banco indisponível. Abra /api/saude.");
}));

const SECRET = process.env.AUTH_SECRET || process.env.ADMIN_PASSWORD || "moderna-secret";
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest();
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const signToken = (p) => {
  const body = b64({ ...p, exp: Date.now() + 7 * 864e5 });
  return body + "." + crypto.createHmac("sha256", SECRET).update(body).digest("base64url");
};
const verifyToken = (t) => {
  try {
    const [b, s] = String(t || "").split(".");
    if (!b || !s) return null;
    const e = crypto.createHmac("sha256", SECRET).update(b).digest("base64url");
    if (s.length !== e.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(e))) return null;
    const p = JSON.parse(Buffer.from(b, "base64url").toString());
    return p.exp && p.exp < Date.now() ? null : p;
  } catch { return null; }
};
const hashSenha = (senha) => {
  const salt = crypto.randomBytes(16).toString("hex");
  return salt + ":" + crypto.scryptSync(String(senha), salt, 64).toString("hex");
};
const verificaSenha = (senha, stored) => {
  try {
    const [salt, hash] = String(stored || "").split(":");
    const test = crypto.scryptSync(String(senha), salt, 64).toString("hex");
    return !!(hash && hash.length === test.length && crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(test)));
  } catch { return false; }
};
const bearer = (req) => String(req.headers.authorization || "").replace(/^Bearer /, "").trim();
const isMaster = (req) => {
  const pass = (process.env.ADMIN_PASSWORD || "").trim();
  const sent = bearer(req);
  return !!(pass && sent && crypto.timingSafeEqual(sha(sent), sha(pass)));
};
const currentUser = (req) => {
  if (isMaster(req)) return { id: 0, nome: "Administrador", email: "admin", role: "admin", master: true };
  const p = verifyToken(bearer(req));
  return p ? { id: p.uid, nome: p.nome, email: p.email, role: p.role, master: false } : null;
};
const admin = (req) => { if (!currentUser(req)) throw new HttpError(401, "Acesso negado"); };
const requireAdmin = (req) => {
  const u = currentUser(req);
  if (!u) throw new HttpError(401, "Não autorizado");
  if (u.role !== "admin" && !u.master) throw new HttpError(403, "Acesso restrito a administradores");
  return u;
};

const body = (req) => {
  let b = req.body;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch { bad("JSON inválido"); } }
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

const SERVICOS = { "Banner em lona": 45, "Adesivo vinil": 60, "Fachada em ACM": 280, "Lona backlight": 120, Envelopamento: 90, "Placa em PVC": 150 };
const ACABAMENTO = { padrao: 1, laminado: 1.15, urgente: 1.3 };
const UNIDADES = ["m²", "und", "ml", "kg"];
const tem = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const preco = (serv, l, a, q, acab, inst) => {
  if (!tem(SERVICOS, serv) || !tem(ACABAMENTO, acab)) return null;
  return Math.round((l * a * q * SERVICOS[serv] * ACABAMENTO[acab] + (inst ? 120 : 0)) * 100) / 100;
};
const calcTotalProduto = (prod, l, a, q, acab, inst) => {
  const v = Number(prod.valor_unitario) || 0, Q = Math.max(1, Number(q) || 1);
  const L = Number(l) || 0, A = Number(a) || 0;
  let base = prod.unidade === "m²" ? L * A * Q * v : prod.unidade === "ml" ? Math.max(L, A) * Q * v : Q * v;
  const mult = ACABAMENTO[acab] != null ? ACABAMENTO[acab] : 1;
  return Math.round((base * mult + (inst ? 120 : 0)) * 100) / 100;
};

const route = (fn) => async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try { await ensure(); await fn(req, res); }
  catch (e) {
    const known = e instanceof HttpError;
    if (!known) console.error(e);
    const out = { erro: known ? e.message : "Erro no servidor" };
    if (!known && isMaster(req)) out.detalhe = limpa(e);
    res.status(known ? e.status : 500).json(out);
  }
};

module.exports = {
  db, rowsOf, route, admin, requireAdmin, currentUser, isMaster,
  signToken, verifyToken, hashSenha, verificaSenha,
  body, str, idParam, hasId, dataOk, bad,
  preco, calcTotal: calcTotalProduto, calcTotalProduto,
  SERVICOS, ACABAMENTO, UNIDADES,
  ensure, limpa, HttpError, getErr: () => lastErr,
};
