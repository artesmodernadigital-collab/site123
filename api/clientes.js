const { db, rowsOf, route, admin, body, str, idParam, bad, HttpError } = require("./_lib.js");

module.exports = route(async (req, res) => {
  admin(req);

  if (req.method === "GET") {
    const rows = rowsOf(await db("select * from clientes order by nome asc"));
    return res.status(200).json(rows);
  }

  if (req.method === "POST") {
    const b = body(req);
    const nome = str(b.nome, 120);
    if (!nome) bad("Informe o nome do cliente");
    const rows = rowsOf(
      await db(
        "insert into clientes (nome, documento, telefone, email, endereco) values ($1,$2,$3,$4,$5) returning *",
        [nome, str(b.documento, 30), str(b.telefone, 30), str(b.email, 160), str(b.endereco, 240)]
      )
    );
    return res.status(201).json(rows[0]);
  }

  if (req.method === "PUT") {
    const b = body(req);
    const id = Number(b.id);
    if (!id) bad("ID inválido");
    const nome = str(b.nome, 120);
    if (!nome) bad("Informe o nome do cliente");
    const rows = rowsOf(
      await db(
        "update clientes set nome=$1, documento=$2, telefone=$3, email=$4, endereco=$5 where id=$6 returning *",
        [nome, str(b.documento, 30), str(b.telefone, 30), str(b.email, 160), str(b.endereco, 240), id]
      )
    );
    if (!rows[0]) throw new HttpError(404, "Cliente não encontrado");
    return res.status(200).json(rows[0]);
  }

  if (req.method === "DELETE") {
    const id = idParam(req);
    await db("delete from clientes where id = $1", [id]);
    return res.status(200).json({ ok: true });
  }

  return bad("Método não permitido");
});
