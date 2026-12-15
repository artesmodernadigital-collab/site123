const { db, route, admin, body, str, idParam, hasId, bad } = require("./_lib");

const TIPOS = ["entrada", "saida_almoco", "volta_almoco", "saida"];

module.exports = route(async (req, res) => {
  admin(req);
  const m = req.method;
  if (m === "GET") {
    if (hasId(req)) {
      const rows = await db("SELECT selfie FROM ponto WHERE id = $1::int", [String(idParam(req))]);
      if (!rows.length) return res.status(404).json({ erro: "Registro não encontrado" });
      return res.status(200).json(rows);
    }
    const rows = await db(
      "SELECT id, funcionario, tipo, criado_em::text AS criado_em, (coalesce(selfie, '') <> '') AS tem_selfie FROM ponto ORDER BY id DESC LIMIT 200"
    );
    return res.status(200).json(rows);
  }
  if (m === "POST") {
    const b = body(req);
    const nome = str(b.funcionario, 60);
    const selfie = String(b.selfie || "");
    if (!nome || !TIPOS.includes(b.tipo) || !selfie.startsWith("data:image/jpeg;base64,") || selfie.length > 300000) {
      bad("Dados do ponto inválidos");
    }
    // A hora é gravada pelo banco (now()), não pelo aparelho do funcionário.
    const rows = await db("INSERT INTO ponto (funcionario, tipo, selfie) VALUES ($1::text, $2::text, $3::text) RETURNING id", [nome, b.tipo, selfie]);
    return res.status(201).json({ id: rows[0].id });
  }
  res.status(405).json({ erro: "Método não permitido" });
});
