const { db, route, admin, body, str, idParam, dataOk, bad, preco } = require("./_lib");

const STATUS = ["novo", "em_producao", "pronto", "entregue", "cancelado"];

module.exports = route(async (req, res) => {
  const m = req.method;
  // O site público só pode CRIAR orçamentos. O resto exige a senha do painel.
  if (m === "POST") return criar(req, res);
  admin(req);
  if (m === "GET") {
    const rows = await db(
      `SELECT id, cliente_nome, telefone, email, servico, largura::float8 AS largura, altura::float8 AS altura,
              quantidade, acabamento, instalacao, total::float8 AS total, status, prazo::text AS prazo, criado_em::text AS criado_em
       FROM orcamentos ORDER BY id DESC LIMIT 500`
    );
    return res.status(200).json(rows);
  }
  if (m === "PATCH") return mudar(req, res);
  if (m === "DELETE") {
    await db("DELETE FROM orcamentos WHERE id = $1::int", [String(idParam(req))]);
    return res.status(200).json({ ok: true });
  }
  res.status(405).json({ erro: "Método não permitido" });
});

async function criar(req, res) {
  const n = body(req);
  const nome = str(n.nome, 80);
  const tel = str(n.telefone, 25);
  const email = str(n.email, 80);
  const prazo = str(n.prazo, 10);
  if (!nome || tel.length < 8) bad("Informe nome e telefone válidos");
  if (prazo && !dataOk(prazo)) bad("Prazo inválido");
  const larg = Number(n.largura);
  const alt = Number(n.altura);
  const qtd = parseInt(n.quantidade, 10);
  if (!(larg >= 0.1 && larg <= 50 && alt >= 0.1 && alt <= 50 && qtd >= 1 && qtd <= 10000)) {
    bad("Medidas ou quantidade fora do limite");
  }
  const inst = n.instalacao === true || n.instalacao === "true";
  const total = preco(n.servico, larg, alt, qtd, n.acabamento, inst);
  if (total === null) bad("Serviço ou acabamento inválido");

  // Cria o cliente se ainda não existir e grava o orçamento.
  const rows = await db(
    `WITH c AS (
       INSERT INTO clientes (nome, telefone, email)
       SELECT $1::text, $2::text, $3::text
       WHERE NOT EXISTS (SELECT 1 FROM clientes WHERE lower(nome) = lower($1::text) AND telefone = $2::text)
       RETURNING id)
     INSERT INTO orcamentos (cliente_nome, telefone, email, servico, largura, altura, quantidade, acabamento, instalacao, total, prazo)
     VALUES ($1::text, $2::text, $3::text, $4::text, $5::numeric, $6::numeric, $7::int, $8::text, $9::boolean, $10::numeric, NULLIF($11::text, '')::date)
     RETURNING id`,
    [nome, tel, email, n.servico, String(larg), String(alt), String(qtd), n.acabamento, String(inst), String(total), prazo]
  );
  res.status(201).json({ id: rows[0].id, total });
}

async function mudar(req, res) {
  const id = idParam(req);
  const b = body(req);
  let status = null;
  let prazo = null;
  if (b.status != null) {
    if (!STATUS.includes(b.status)) bad("Status inválido");
    status = b.status;
  }
  if (b.prazo != null) {
    prazo = str(b.prazo, 10);
    if (prazo && !dataOk(prazo)) bad("Prazo inválido");
  }
  await db(
    `UPDATE orcamentos
     SET status = COALESCE($1::text, status),
         prazo = CASE WHEN $2::text IS NULL THEN prazo ELSE NULLIF($2::text, '')::date END
     WHERE id = $3::int`,
    [status, prazo, String(id)]
  );
  res.status(200).json({ ok: true });
}
