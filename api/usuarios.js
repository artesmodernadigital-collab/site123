const {
  db,
  rowsOf,
  route,
  requireAdmin,
  body,
  str,
  idParam,
  bad,
  hashSenha,
  HttpError,
} = require("./_lib.js");

module.exports = route(async (req, res) => {
  const me = requireAdmin(req);

  if (req.method === "GET") {
    const rows = rowsOf(
      await db("select id, nome, email, role, ativo, criado_em from usuarios order by nome asc")
    );
    return res.status(200).json(rows);
  }

  if (req.method === "POST") {
    const b = body(req);
    const nome = str(b.nome, 120);
    const email = str(b.email, 160).toLowerCase();
    const senha = String(b.senha || "");
    const role = b.role === "admin" ? "admin" : "operador";
    if (!nome || !email || senha.length < 6) bad("Informe nome, e-mail e senha (mínimo 6 caracteres)");
    const exists = rowsOf(await db("select id from usuarios where lower(email) = $1 limit 1", [email]));
    if (exists[0]) bad("Já existe um usuário com este e-mail");
    const hash = hashSenha(senha);
    const rows = rowsOf(
      await db(
        "insert into usuarios (nome, email, senha_hash, role, ativo) values ($1,$2,$3,$4,$5) returning id, nome, email, role, ativo, criado_em",
        [nome, email, hash, role, b.ativo !== false]
      )
    );
    return res.status(201).json(rows[0]);
  }

  if (req.method === "PUT") {
    const b = body(req);
    const id = Number(b.id);
    if (!id) bad("ID inválido");
    const atuais = rowsOf(await db("select * from usuarios where id = $1", [id]));
    const atual = atuais[0];
    if (!atual) throw new HttpError(404, "Usuário não encontrado");

    const nome = b.nome !== undefined ? str(b.nome, 120) : atual.nome;
    const email = b.email !== undefined ? str(b.email, 160).toLowerCase() : atual.email;
    const role = b.role === "admin" ? "admin" : b.role === "operador" ? "operador" : atual.role;
    const ativo = b.ativo !== undefined ? !!b.ativo : atual.ativo;
    if (!nome || !email) bad("Informe nome e e-mail");

    if (atual.role === "admin" && atual.ativo && (role !== "admin" || !ativo)) {
      const admins = rowsOf(await db("select count(*)::int as c from usuarios where role='admin' and ativo=true"));
      if ((admins[0] ? admins[0].c : 0) <= 1) bad("Não é possível remover o último administrador ativo");
    }
    if (id === me.id && !ativo) bad("Você não pode desativar seu próprio acesso");

    const senha_hash = b.senha ? hashSenha(String(b.senha)) : atual.senha_hash;
    if (b.senha && String(b.senha).length < 6) bad("A senha precisa ter no mínimo 6 caracteres");

    const rows = rowsOf(
      await db(
        "update usuarios set nome=$1, email=$2, role=$3, ativo=$4, senha_hash=$5 where id=$6 returning id, nome, email, role, ativo, criado_em",
        [nome, email, role, ativo, senha_hash, id]
      )
    );
    return res.status(200).json(rows[0]);
  }

  if (req.method === "DELETE") {
    const id = idParam(req);
    if (id === me.id) bad("Você não pode excluir seu próprio acesso");
    const atuais = rowsOf(await db("select * from usuarios where id = $1", [id]));
    const atual = atuais[0];
    if (!atual) throw new HttpError(404, "Usuário não encontrado");
    if (atual.role === "admin" && atual.ativo) {
      const admins = rowsOf(await db("select count(*)::int as c from usuarios where role='admin' and ativo=true"));
      if ((admins[0] ? admins[0].c : 0) <= 1) bad("Não é possível remover o último administrador ativo");
    }
    await db("delete from usuarios where id = $1", [id]);
    return res.status(200).json({ ok: true });
  }

  return bad("Método não permitido");
});
