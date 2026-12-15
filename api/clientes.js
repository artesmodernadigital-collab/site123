const { db, route, admin, body, str, idParam, bad } = require("./_lib");

module.exports = route(async (req, res) => {
  admin(req);
  const m = req.method;
  if (m === "GET") {
    const rows = await db(
      "SELECT id, nome, telefone, email, documento, endereco, criado_em::text AS criado_em FROM clientes ORDER BY id DESC LIMIT 1000"
    );
    return res.status(200).json(rows);
  }
  if (m === "POST") {
    const b = body(req);
    const nome = str(b.nome, 80);
    if (!nome) bad("Informe o nome do cliente");
    const rows = await db(
      "INSERT INTO clientes (nome, telefone, email, documento, endereco) VALUES ($1::text, $2::text, $3::text, $4::text, $5::text) RETURNING id",
      [nome, str(b.telefone, 25), str(b.email, 80), str(b.documento, 20), str(b.endereco, 120)]
    );
    return res.status(201).json({ id: rows[0].id });
  }
  if (m === "DELETE") {
    await db("DELETE FROM clientes WHERE id = $1::int", [String(idParam(req))]);
    return res.status(200).json({ ok: true });
  }
  res.status(405).json({ erro: "Método não permitido" });
});
