const {
  db,
  rowsOf,
  route,
  admin,
  body,
  str,
  idParam,
  bad,
  UNIDADES,
  HttpError,
} = require("./_lib.js");

module.exports = route(async (req, res) => {
  admin(req);

  if (req.method === "GET") {
    const rows = rowsOf(
      await db(
        `select p.*,
                count(o.id)::int as pedidos,
                coalesce(sum(case when o.status in ('em_producao','pronto','entregue') then o.total else 0 end),0)::float8 as aprovado
         from produtos p
         left join orcamentos o on o.servico = p.nome
         group by p.id
         order by p.ativo desc, p.nome asc`
      )
    );
    return res.status(200).json(rows);
  }

  if (req.method === "POST") {
    const b = body(req);
    const nome = str(b.nome, 120);
    const unidade = str(b.unidade, 10);
    const valor = Number(b.valor_unitario);
    if (!nome) bad("Informe o nome do produto");
    if (!UNIDADES.includes(unidade)) bad("Unidade inválida (use m², und, ml ou kg)");
    if (!(valor >= 0)) bad("Informe um valor válido");
    const rows = rowsOf(
      await db(
        "insert into produtos (nome, unidade, valor_unitario, categoria, ativo) values ($1,$2,$3,$4,$5) returning *",
        [nome, unidade, valor, str(b.categoria, 80), b.ativo !== false]
      )
    );
    return res.status(201).json(rows[0]);
  }

  if (req.method === "PUT") {
    const b = body(req);
    const id = Number(b.id);
    if (!id) bad("ID inválido");
    const atuais = rowsOf(await db("select * from produtos where id = $1", [id]));
    const atual = atuais[0];
    if (!atual) throw new HttpError(404, "Produto não encontrado");

    const nome = b.nome !== undefined ? str(b.nome, 120) : atual.nome;
    const unidade = b.unidade !== undefined ? str(b.unidade, 10) : atual.unidade;
    const valor = b.valor_unitario !== undefined ? Number(b.valor_unitario) : Number(atual.valor_unitario);
    const categoria = b.categoria !== undefined ? str(b.categoria, 80) : atual.categoria;
    const ativo = b.ativo !== undefined ? !!b.ativo : atual.ativo;

    if (!nome) bad("Informe o nome do produto");
    if (!UNIDADES.includes(unidade)) bad("Unidade inválida");
    if (!(valor >= 0)) bad("Informe um valor válido");

    const rows = rowsOf(
      await db(
        "update produtos set nome=$1, unidade=$2, valor_unitario=$3, categoria=$4, ativo=$5 where id=$6 returning *",
        [nome, unidade, valor, categoria, ativo, id]
      )
    );
    return res.status(200).json(rows[0]);
  }

  if (req.method === "DELETE") {
    const id = idParam(req);
    await db("update produtos set ativo = false where id = $1", [id]);
    return res.status(200).json({ ok: true });
  }

  return bad("Método não permitido");
});
