const { db, route, admin, body, str, idParam, hasId, bad } = require("./_lib");

module.exports = route(async (req, res) => {
  admin(req);
  const m = req.method;
  if (m === "GET") {
    if (hasId(req)) {
      const rows = await db("SELECT nome, mime, dados FROM documentos WHERE id = $1::int", [String(idParam(req))]);
      if (!rows.length) return res.status(404).json({ erro: "Documento não encontrado" });
      return res.status(200).json(rows);
    }
    const rows = await db(
      "SELECT id, nome, categoria, cliente, mime, tamanho, criado_em::text AS criado_em FROM documentos ORDER BY id DESC LIMIT 300"
    );
    return res.status(200).json(rows);
  }
  if (m === "POST") {
    const b = body(req);
    const nome = str(b.nome, 200);
    const dados = String(b.dados || "");
    if (!nome || !dados.startsWith("data:") || dados.length > 3500000) bad("Arquivo inválido ou acima de 2,5 MB");
    const tam = Math.max(0, parseInt(b.tamanho, 10) || 0);
    const rows = await db(
      "INSERT INTO documentos (nome, categoria, cliente, mime, tamanho, dados) VALUES ($1::text, $2::text, $3::text, $4::text, $5::int, $6::text) RETURNING id",
      [nome, str(b.categoria, 40), str(b.cliente, 80), str(b.mime, 100), String(tam), dados]
    );
    return res.status(201).json({ id: rows[0].id });
  }
  if (m === "DELETE") {
    await db("DELETE FROM documentos WHERE id = $1::int", [String(idParam(req))]);
    return res.status(200).json({ ok: true });
  }
  res.status(405).json({ erro: "Método não permitido" });
});
