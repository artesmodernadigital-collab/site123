const {
  db,
  rowsOf,
  route,
  body,
  str,
  bad,
  hashSenha,
  verificaSenha,
  signToken,
  currentUser,
  HttpError,
} = require("./_lib.js");

module.exports = route(async (req, res) => {
  const action = new URL(req.url, "http://x").searchParams.get("action") || "login";

  if (req.method === "GET") {
    if (action === "status") {
      const rows = rowsOf(await db("select count(*)::int as c from usuarios"));
      const c = rows[0] ? rows[0].c : 0;
      return res.status(200).json({ hasUsers: c > 0 });
    }
    if (action === "me") {
      const u = currentUser(req);
      if (!u) throw new HttpError(401, "Não autorizado");
      return res.status(200).json({ user: u });
    }
    return bad("Ação inválida");
  }

  if (req.method !== "POST") return bad("Método não permitido");
  const b = body(req);

  if (action === "login") {
    const email = str(b.email, 160).toLowerCase();
    const senha = String(b.senha || "");
    if (!email || !senha) bad("Informe e-mail e senha");
    const rows = rowsOf(
      await db("select id, nome, email, senha_hash, role, ativo from usuarios where lower(email) = $1 limit 1", [email])
    );
    const u = rows[0];
    if (!u || !u.ativo || !verificaSenha(senha, u.senha_hash)) {
      throw new HttpError(401, "Credenciais inválidas");
    }
    const token = signToken({ uid: u.id, nome: u.nome, email: u.email, role: u.role });
    return res.status(200).json({
      token,
      user: { id: u.id, nome: u.nome, email: u.email, role: u.role },
    });
  }

  if (action === "bootstrap") {
    const cntRows = rowsOf(await db("select count(*)::int as c from usuarios"));
    const cnt = cntRows[0] ? cntRows[0].c : 0;
    if (cnt > 0) throw new HttpError(403, "Sistema já configurado");
    const nome = str(b.nome, 120);
    const email = str(b.email, 160).toLowerCase();
    const senha = String(b.senha || "");
    if (!nome || !email || senha.length < 6) {
      bad("Preencha nome, e-mail e senha (mínimo 6 caracteres)");
    }
    const hash = hashSenha(senha);
    const rows = rowsOf(
      await db(
        "insert into usuarios (nome, email, senha_hash, role) values ($1,$2,$3,'admin') returning id, nome, email, role",
        [nome, email, hash]
      )
    );
    const u = rows[0];
    const token = signToken({ uid: u.id, nome: u.nome, email: u.email, role: u.role });
    return res.status(201).json({ token, user: u });
  }

  return bad("Ação inválida");
});
