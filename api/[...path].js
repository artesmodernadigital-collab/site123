const crypto = require("crypto");
const { neon } = require("@neondatabase/serverless");

const PERMS_ALL = ["dash","cli","prod","orc","kanban","ps","doc","pon","rec","fin","usu"];

let _sql;
const sql = (strings, ...values) => {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL não configurada na Vercel");
  if (!_sql) _sql = neon(process.env.DATABASE_URL);
  return _sql(strings, ...values);
};
const runRaw = async (text) => {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL não configurada na Vercel");
  if (!_sql) _sql = neon(process.env.DATABASE_URL);
  if (typeof _sql.query === "function") return await _sql.query(text);
  return await _sql([text]);
};
const rowsOf = (r) => (Array.isArray(r) ? r : r && Array.isArray(r.rows) ? r.rows : []);

let ready;
const ensure = () => ready || (ready = (async () => {
  const ddl = [
    `create table if not exists clientes (id serial primary key, nome text not null, telefone text, email text, documento text, endereco text, criado_em timestamptz default now())`,
    `create table if not exists produtos (id serial primary key, nome text not null, unidade text not null default 'm²', valor_unitario numeric(12,2) not null default 0, categoria text, ativo boolean not null default true, criado_em timestamptz default now())`,
    `create table if not exists orcamentos (id serial primary key, cliente_nome text not null, telefone text not null default '', email text, servico text not null, largura numeric not null default 0, altura numeric not null default 0, quantidade int not null default 1, acabamento text not null default 'padrao', instalacao boolean not null default false, total numeric not null default 0, status text not null default 'novo', prazo date, criado_em timestamptz default now())`,
    `create table if not exists documentos (id serial primary key, nome text not null, categoria text, cliente text, mime text, tamanho int, dados text not null, criado_em timestamptz default now())`,
    `create table if not exists ponto (id serial primary key, funcionario text not null, tipo text not null, selfie text, criado_em timestamptz default now())`,
    `create table if not exists usuarios (id serial primary key, nome text not null, email text unique not null, senha_hash text not null, role text not null default 'operador', ativo boolean not null default true, permissoes text, criado_em timestamptz default now())`,
    `create table if not exists financeiro (id serial primary key, tipo text not null, valor numeric not null, descricao text, categoria text, data date, pedido_id int, criado_em timestamptz default now())`,
    `alter table clientes add column if not exists documento text`,
    `alter table clientes add column if not exists endereco text`,
    `alter table orcamentos add column if not exists prazo date`,
    `alter table orcamentos add column if not exists produto_id int`,
    `alter table orcamentos add column if not exists unidade text`,
    `alter table orcamentos add column if not exists valor_unitario numeric`,
    `alter table orcamentos add column if not exists criado_por text`,
    `alter table orcamentos add column if not exists descricao text`,
    `alter table usuarios add column if not exists permissoes text`,
  ];
  for (const q of ddl) await runRaw(q);

  const cnt = rowsOf(await sql`select count(*)::int as c from produtos`);
  if (!(cnt[0] && cnt[0].c > 0)) {
    const seed = [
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
    for (const p of seed) {
      await sql`insert into produtos (nome,unidade,valor_unitario,categoria) values (${p[0]},${p[1]},${p[2]},${p[3]})`;
    }
  }
})().catch((e) => { ready = null; throw e; }));

function parsePerms(v, role){
  if (Array.isArray(v)) return v;
  if (typeof v === "string") {
    try { const p = JSON.parse(v); return Array.isArray(p) ? p : (role === "admin" ? PERMS_ALL : PERMS_ALL); }
    catch { return role === "admin" ? PERMS_ALL : PERMS_ALL; }
  }
  return role === "admin" ? PERMS_ALL : PERMS_ALL;
}

const SECRET = process.env.AUTH_SECRET || process.env.ADMIN_PASSWORD || "moderna-secret";
const isBypass = () => /^(true|1|yes|on)$/i.test(String(process.env.BYPASS_AUTH || "").trim());
const timingSafe = (a, b) => {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
};
const signToken = (p) => {
  const body = Buffer.from(JSON.stringify({ ...p, exp: Date.now() + 7 * 864e5 })).toString("base64url");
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
const bearer = (req) => String(req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
const currentUser = (req) => {
  if (isBypass()) return { id: 0, nome: "Administrador", email: "admin", role: "admin", master: true, permissoes: PERMS_ALL };
  const adminPass = (process.env.ADMIN_PASSWORD || "").trim();
  const sent = bearer(req);
  if (adminPass && sent && timingSafe(sent, adminPass)) {
    return { id: 0, nome: "Administrador", email: "admin", role: "admin", master: true, permissoes: PERMS_ALL };
  }
  const p = verifyToken(sent);
  if (p) return { id: p.uid, nome: p.nome || "Usuário", email: p.email || "", role: p.role || "operador", master: false, permissoes: p.permissoes };
  if (!adminPass && !process.env.AUTH_SECRET) return { id: 0, nome: "Administrador", email: "admin", role: "admin", master: true, permissoes: PERMS_ALL };
  return null;
};

const str = (v, max = 500) => String(v == null ? "" : v).trim().slice(0, max);
const body = (req) => {
  let b = req.body;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } }
  return b && typeof b === "object" ? b : {};
};
const qparam = (req, k) => new URL(req.url || "/", "http://x").searchParams.get(k);

const calcTotal = (prod, l, a, q, acab, inst) => {
  const v = Number(prod.valor_unitario) || 0;
  const Q = Math.max(1, Number(q) || 1);
  const L = Number(l) || 0;
  const A = Number(a) || 0;
  const mult = acab === "laminado" ? 1.15 : acab === "urgente" ? 1.3 : 1;
  let base = prod.unidade === "m²" ? L * A * Q * v : prod.unidade === "ml" ? Math.max(L, A) * Q * v : Q * v;
  return Math.round((base * mult + (inst ? 120 : 0)) * 100) / 100;
};

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method === "OPTIONS") { res.status(204).end(); return; }

  const url = new URL(req.url || "/", "http://x");
  const rawPath = (req.headers["x-vercel-original-url"] || url.pathname || "").replace(/^\/api\/?/, "").replace(/\/+$/, "");
  const route = rawPath.split("/")[0] || "saude";

  try {
    await ensure();

    if (route === "saude") {
      return res.status(200).json({ ok: true, db: !!process.env.DATABASE_URL, bypassAuth: isBypass(), hasAdminPass: !!process.env.ADMIN_PASSWORD, route });
    }

    if (route === "auth") {
      const action = url.searchParams.get("action") || "login";
      if (req.method === "GET") {
        if (action === "status") {
          const c = rowsOf(await sql`select count(*)::int as c from usuarios`)[0]?.c || 0;
          return res.status(200).json({ hasUsers: c > 0 });
        }
        if (action === "me") {
          const u = currentUser(req);
          if (!u) return res.status(401).json({ erro: "Não autorizado" });
          if (u.master) return res.status(200).json({ user: u });
          const rows = rowsOf(await sql`select id,nome,email,role,ativo,permissoes from usuarios where id=${u.id} limit 1`);
          const dbUser = rows[0];
          if (!dbUser || !dbUser.ativo) return res.status(401).json({ erro: "Não autorizado" });
          const perms = parsePerms(dbUser.permissoes, dbUser.role);
          return res.status(200).json({ user: { id: dbUser.id, nome: dbUser.nome, email: dbUser.email, role: dbUser.role, master: false, permissoes: perms } });
        }
        return res.status(400).json({ erro: "Ação inválida" });
      }
      const b = body(req);
      if (action === "login") {
        const email = str(b.email, 160).toLowerCase(), senha = String(b.senha || "");
        if (!email || !senha) return res.status(400).json({ erro: "Informe e-mail e senha" });
        const u = rowsOf(await sql`select id,nome,email,senha_hash,role,ativo,permissoes from usuarios where lower(email)=${email} limit 1`)[0];
        if (!u || !u.ativo || !verificaSenha(senha, u.senha_hash)) return res.status(401).json({ erro: "Credenciais inválidas" });
        const perms = parsePerms(u.permissoes, u.role);
        const token = signToken({ uid: u.id, nome: u.nome, email: u.email, role: u.role, permissoes: perms });
        return res.status(200).json({ token, user: { id: u.id, nome: u.nome, email: u.email, role: u.role, master: false, permissoes: perms } });
      }
      if (action === "bootstrap") {
        const cnt = rowsOf(await sql`select count(*)::int as c from usuarios`)[0]?.c || 0;
        if (cnt > 0) return res.status(403).json({ erro: "Sistema já configurado" });
        const nome = str(b.nome, 120), email = str(b.email, 160).toLowerCase(), senha = String(b.senha || "");
        if (!nome || !email || senha.length < 6) return res.status(400).json({ erro: "Preencha nome, e-mail e senha (mín. 6)" });
        const permsJson = JSON.stringify(PERMS_ALL);
        const u = rowsOf(await sql`insert into usuarios (nome,email,senha_hash,role,permissoes) values (${nome},${email},${hashSenha(senha)},'admin',${permsJson}) returning id,nome,email,role`)[0];
        const token = signToken({ uid: u.id, nome: u.nome, email: u.email, role: u.role, permissoes: PERMS_ALL });
        return res.status(201).json({ token, user: { id: u.id, nome: u.nome, email: u.email, role: u.role, master: false, permissoes: PERMS_ALL } });
      }
      return res.status(400).json({ erro: "Ação inválida" });
    }

    const user = currentUser(req);
    if (!user) return res.status(401).json({ erro: "Acesso negado" });

    if (route === "clientes") {
      if (req.method === "GET") return res.status(200).json(rowsOf(await sql`select * from clientes order by nome asc`));
      if (req.method === "POST") {
        const b = body(req), nome = str(b.nome, 120);
        if (!nome) return res.status(400).json({ erro: "Informe o nome do cliente" });
        const row = rowsOf(await sql`insert into clientes (nome,documento,telefone,email,endereco) values (${nome},${str(b.documento,30)},${str(b.telefone,30)},${str(b.email,160)},${str(b.endereco,240)}) returning *`)[0];
        return res.status(201).json(row);
      }
      if (req.method === "PUT") {
        const b = body(req), id = Number(b.id);
        if (!id) return res.status(400).json({ erro: "ID inválido" });
        const row = rowsOf(await sql`update clientes set nome=${str(b.nome,120)},documento=${str(b.documento,30)},telefone=${str(b.telefone,30)},email=${str(b.email,160)},endereco=${str(b.endereco,240)} where id=${id} returning *`)[0];
        if (!row) return res.status(404).json({ erro: "Cliente não encontrado" });
        return res.status(200).json(row);
      }
      if (req.method === "DELETE") {
        const id = Number(qparam(req, "id") || body(req).id);
        if (!id) return res.status(400).json({ erro: "ID inválido" });
        await sql`delete from clientes where id=${id}`;
        return res.status(200).json({ ok: true });
      }
      return res.status(405).json({ erro: "Método não permitido" });
    }

    if (route === "produtos") {
      if (req.method === "GET") return res.status(200).json(rowsOf(await sql`select * from produtos order by ativo desc, nome asc`));
      if (req.method === "POST") {
        const b = body(req), nome = str(b.nome, 120), uni = str(b.unidade || "m²", 10), val = Number(b.valor_unitario) || 0;
        if (!nome) return res.status(400).json({ erro: "Informe o nome" });
        const row = rowsOf(await sql`insert into produtos (nome,unidade,valor_unitario,categoria,ativo) values (${nome},${uni},${val},${str(b.categoria,80)},true) returning *`)[0];
        return res.status(201).json(row);
      }
      if (req.method === "PUT") {
        const b = body(req), id = Number(b.id);
        if (!id) return res.status(400).json({ erro: "ID inválido" });
        const cur = rowsOf(await sql`select * from produtos where id=${id}`)[0];
        if (!cur) return res.status(404).json({ erro: "Produto não encontrado" });
        const nome = b.nome !== undefined ? str(b.nome, 120) : cur.nome;
        const uni = b.unidade !== undefined ? str(b.unidade, 10) : cur.unidade;
        const val = b.valor_unitario !== undefined ? Number(b.valor_unitario) : Number(cur.valor_unitario);
        const cat = b.categoria !== undefined ? str(b.categoria, 80) : cur.categoria;
        const row = rowsOf(await sql`update produtos set nome=${nome},unidade=${uni},valor_unitario=${val},categoria=${cat} where id=${id} returning *`)[0];
        return res.status(200).json(row);
      }
      if (req.method === "DELETE") {
        const id = Number(qparam(req, "id") || body(req).id);
        if (!id) return res.status(400).json({ erro: "ID inválido" });
        await sql`update produtos set ativo=false where id=${id}`;
        return res.status(200).json({ ok: true });
      }
      return res.status(405).json({ erro: "Método não permitido" });
    }

    if (route === "orcamentos") {
      if (req.method === "GET") return res.status(200).json(rowsOf(await sql`select * from orcamentos order by criado_em desc`));
      if (req.method === "POST") {
        const b = body(req);
        const nome = str(b.nome || b.cliente_nome, 120) || "Cliente";
        const telefone = str(b.telefone, 30);
        const email = str(b.email, 160);
        const qtd = Math.max(1, parseInt(b.quantidade, 10) || 1);
        const l = Number(b.largura) || 0;
        const a = Number(b.altura) || 0;
        const acab = str(b.acabamento || "padrao", 20);
        const inst = !!b.instalacao;
        const prazo = str(b.prazo, 10) || null;
        const desc = str(b.descricao, 1000);
        const status = str(b.status || "novo", 20);
        let prod = null;
        if (b.produto_id) prod = rowsOf(await sql`select * from produtos where id=${Number(b.produto_id)} limit 1`)[0];
        const servName = str(b.servico || b.produto_nome || "Serviço", 120);
        if (!prod) prod = rowsOf(await sql`select * from produtos where lower(nome)=lower(${servName}) limit 1`)[0];
        if (!prod) prod = { id: null, nome: servName, unidade: "m²", valor_unitario: 0 };
        const total = calcTotal(prod, l, a, qtd, acab, inst);
        const row = rowsOf(await sql`
          insert into orcamentos (cliente_nome,telefone,email,servico,largura,altura,quantidade,acabamento,instalacao,total,status,prazo,produto_id,unidade,valor_unitario,criado_por,descricao)
          values (${nome},${telefone},${email},${prod.nome},${l},${a},${qtd},${acab},${inst},${total},${status},${prazo},${prod.id},${prod.unidade},${Number(prod.valor_unitario)||0},${user.nome||"painel"},${desc})
          returning *
        `)[0];
        return res.status(201).json(row);
      }
      if (req.method === "PATCH" || req.method === "PUT") {
        const id = Number(qparam(req, "id") || body(req).id);
        if (!id) return res.status(400).json({ erro: "ID inválido" });
        const b = body(req);
        const cur = rowsOf(await sql`select * from orcamentos where id=${id}`)[0];
        if (!cur) return res.status(404).json({ erro: "Pedido não encontrado" });
        const status = b.status !== undefined ? str(b.status, 20) : cur.status;
        const prazo = "prazo" in b ? (b.prazo ? str(b.prazo, 10) : null) : cur.prazo;
        const desc = b.descricao !== undefined ? str(b.descricao, 1000) : cur.descricao;
        const row = rowsOf(await sql`update orcamentos set status=${status}, prazo=${prazo}, descricao=${desc} where id=${id} returning *`)[0];
        return res.status(200).json(row);
      }
      if (req.method === "DELETE") {
        const id = Number(qparam(req, "id") || body(req).id);
        if (!id) return res.status(400).json({ erro: "ID inválido" });
        await sql`delete from orcamentos where id=${id}`;
        return res.status(200).json({ ok: true });
      }
      return res.status(405).json({ erro: "Método não permitido" });
    }

    if (route === "financeiro") {
      if (req.method === "GET") return res.status(200).json(rowsOf(await sql`select * from financeiro order by data desc nulls last, criado_em desc`));
      if (req.method === "POST") {
        const b = body(req), tipo = b.tipo === "entrada" ? "entrada" : "saida", valor = Number(b.valor) || 0;
        if (!(valor > 0)) return res.status(400).json({ erro: "Valor inválido" });
        const row = rowsOf(await sql`insert into financeiro (tipo,valor,descricao,categoria,data,pedido_id) values (${tipo},${valor},${str(b.descricao||b.desc,200)},${str(b.categoria,80)},${str(b.data,10)||null},${b.pedido_id?Number(b.pedido_id):null}) returning *`)[0];
        return res.status(201).json(row);
      }
      if (req.method === "DELETE") {
        const id = Number(qparam(req, "id") || body(req).id);
        if (!id) return res.status(400).json({ erro: "ID inválido" });
        await sql`delete from financeiro where id=${id}`;
        return res.status(200).json({ ok: true });
      }
      return res.status(405).json({ erro: "Método não permitido" });
    }

    if (route === "documentos") {
      if (req.method === "GET") {
        const id = Number(qparam(req, "id"));
        if (id) return res.status(200).json(rowsOf(await sql`select * from documentos where id=${id}`));
        return res.status(200).json(rowsOf(await sql`select id,nome,categoria,cliente,mime,tamanho,criado_em from documentos order by criado_em desc`));
      }
      if (req.method === "POST") {
        const b = body(req);
        const row = rowsOf(await sql`insert into documentos (nome,categoria,cliente,mime,tamanho,dados) values (${str(b.nome,200)},${str(b.categoria,100)},${str(b.cliente,120)},${str(b.mime,100)},${Number(b.tamanho)||0},${String(b.dados||"")}) returning id,nome,categoria,cliente,mime,tamanho,criado_em`)[0];
        return res.status(201).json(row);
      }
      if (req.method === "DELETE") {
        const id = Number(qparam(req, "id") || body(req).id);
        if (!id) return res.status(400).json({ erro: "ID inválido" });
        await sql`delete from documentos where id=${id}`;
        return res.status(200).json({ ok: true });
      }
      return res.status(405).json({ erro: "Método não permitido" });
    }

    if (route === "ponto") {
      if (req.method === "GET") {
        const id = Number(qparam(req, "id"));
        if (id) return res.status(200).json(rowsOf(await sql`select * from ponto where id=${id}`));
        return res.status(200).json(rowsOf(await sql`select id,funcionario,tipo,selfie is not null as tem_selfie,criado_em from ponto order by criado_em desc`));
      }
      if (req.method === "POST") {
        const b = body(req);
        const row = rowsOf(await sql`insert into ponto (funcionario,tipo,selfie) values (${str(b.funcionario,120)},${str(b.tipo,40)},${b.selfie||null}) returning *`)[0];
        return res.status(201).json(row);
      }
      return res.status(405).json({ erro: "Método não permitido" });
    }

    if (route === "usuarios") {
      if (!(user.master || user.role === "admin")) return res.status(403).json({ erro: "Acesso restrito a administradores" });
      if (req.method === "GET") {
        const rows = rowsOf(await sql`select id,nome,email,role,ativo,permissoes,criado_em from usuarios order by nome asc`);
        return res.status(200).json(rows.map(u => ({ ...u, permissoes: parsePerms(u.permissoes, u.role) })));
      }
      if (req.method === "POST") {
        const b = body(req), nome = str(b.nome, 120), email = str(b.email, 160).toLowerCase(), senha = String(b.senha || "");
        const role = b.role === "admin" ? "admin" : "operador";
        if (!nome || !email || senha.length < 6) return res.status(400).json({ erro: "Informe nome, e-mail e senha (mín. 6)" });
        const exists = rowsOf(await sql`select id from usuarios where lower(email)=${email} limit 1`);
        if (exists[0]) return res.status(400).json({ erro: "E-mail já cadastrado" });
        const perms = Array.isArray(b.permissoes) ? b.permissoes : PERMS_ALL;
        const permsJson = JSON.stringify(perms);
        const row = rowsOf(await sql`insert into usuarios (nome,email,senha_hash,role,ativo,permissoes) values (${nome},${email},${hashSenha(senha)},${role},true,${permsJson}) returning id,nome,email,role,ativo,criado_em,permissoes`)[0];
        return res.status(201).json({ ...row, permissoes: parsePerms(row.permissoes, row.role) });
      }
      if (req.method === "PUT") {
        const b = body(req), id = Number(b.id);
        if (!id) return res.status(400).json({ erro: "ID inválido" });
        const cur = rowsOf(await sql`select * from usuarios where id=${id}`)[0];
        if (!cur) return res.status(404).json({ erro: "Usuário não encontrado" });
        const nome = b.nome !== undefined ? str(b.nome, 120) : cur.nome;
        const email = b.email !== undefined ? str(b.email, 160).toLowerCase() : cur.email;
        const role = b.role === "admin" ? "admin" : b.role === "operador" ? "operador" : cur.role;
        const ativo = b.ativo !== undefined ? !!b.ativo : cur.ativo;
        const perms = b.permissoes !== undefined ? (Array.isArray(b.permissoes) ? b.permissoes : PERMS_ALL) : parsePerms(cur.permissoes, cur.role);
        const permsJson = JSON.stringify(perms);
        const hash = b.senha ? hashSenha(String(b.senha)) : cur.senha_hash;
        const row = rowsOf(await sql`update usuarios set nome=${nome},email=${email},role=${role},ativo=${ativo},senha_hash=${hash},permissoes=${permsJson} where id=${id} returning id,nome,email,role,ativo,criado_em,permissoes`)[0];
        return res.status(200).json({ ...row, permissoes: parsePerms(row.permissoes, row.role) });
      }
      if (req.method === "DELETE") {
        const id = Number(qparam(req, "id") || body(req).id);
        if (!id) return res.status(400).json({ erro: "ID inválido" });
        await sql`delete from usuarios where id=${id}`;
        return res.status(200).json({ ok: true });
      }
      return res.status(405).json({ erro: "Método não permitido" });
    }

    return res.status(404).json({ erro: "Rota não encontrada: " + route });
  } catch (e) {
    console.error(e);
    const known = e && (e.status === 400 || e.status === 401 || e.status === 403);
    return res.status(known ? e.status : 500).json({
      erro: e && e.message ? String(e.message).slice(0, 300) : "Erro no servidor",
    });
  }
};
