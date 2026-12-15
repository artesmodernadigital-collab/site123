const {
  db,
  rowsOf,
  route,
  admin,
  body,
  str,
  idParam,
  dataOk,
  bad,
  calcTotalProduto,
  SERVICOS,
  ACABAMENTO,
  currentUser,
  HttpError,
} = require("./_lib.js");

const STATUS = ["novo", "em_producao", "pronto", "entregue", "cancelado"];

async function resolverProduto(b) {
  const pid = Number(b.produto_id);
  if (pid) {
    const rows = rowsOf(await db("select * from produtos where id = $1 and ativo = true", [pid]));
    if (rows[0]) return { id: rows[0].id, nome: rows[0].nome, unidade: rows[0].unidade, valor_unitario: Number(rows[0].valor_unitario) };
  }
  const servico = str(b.servico || b.produto_nome, 120);
  if (servico) {
    const rows = rowsOf(
      await db("select * from produtos where lower(nome) = lower($1) and ativo = true limit 1", [servico])
    );
    if (rows[0]) return { id: rows[0].id, nome: rows[0].nome, unidade: rows[0].unidade, valor_unitario: Number(rows[0].valor_unitario) };
    if (Object.prototype.hasOwnProperty.call(SERVICOS, servico)) {
      return { id: null, nome: servico, unidade: "m²", valor_unitario: SERVICOS[servico] };
    }
  }
  bad("Serviço ou produto inválido");
}

async function montarLinha(b, user) {
  const nome = str(b.nome || b.cliente_nome, 120);
  const telefone = str(b.telefone, 30);
  const email = str(b.email, 160);
  const quantidade = Math.max(1, parseInt(b.quantidade, 10) || 1);
  const largura = Math.max(0, Number(b.largura) || 0);
  const altura = Math.max(0, Number(b.altura) || 0);
  const acabamento = str(b.acabamento || "padrao", 20);
  const instalacao = !!b.instalacao;
  const prazo = str(b.prazo, 10) || null;
  const status = STATUS.includes(b.status) ? b.status : "novo";
  const descricao = str(b.descricao, 1000);

  if (!nome) bad("Informe o nome do cliente");
  if (telefone.length < 8) bad("Informe um telefone válido com DDD");
  if (!Object.prototype.hasOwnProperty.call(ACABAMENTO, acabamento)) bad("Acabamento inválido");
  if (prazo && !dataOk(prazo)) bad("Prazo inválido");

  const produto = await resolverProduto(b);

  if (produto.unidade === "m²" && (largura <= 0 || altura <= 0)) {
    bad("Informe largura e altura (maiores que zero) para produtos em m²");
  }
  if (produto.unidade === "ml" && Math.max(largura, altura) <= 0) {
    bad("Informe o comprimento (maior que zero) para produtos em metro linear");
  }

  const total = calcTotalProduto(produto, largura, altura, quantidade, acabamento, instalacao);
  const criadoPor = user ? user.nome || user.email || String(user.id) : "painel";

  return {
    nome,
    telefone,
    email,
    servico: produto.nome,
    produto_id: produto.id,
    unidade: produto.unidade,
    valor_unitario: produto.valor_unitario,
    largura,
    altura,
    quantidade,
    acabamento,
    instalacao,
    total,
    status,
    prazo,
    descricao,
    criado_por: criadoPor,
  };
}

module.exports = route(async (req, res) => {
  admin(req);
  const user = currentUser(req);

  if (req.method === "GET") {
    const rows = rowsOf(await db("select * from orcamentos order by criado_em desc"));
    return res.status(200).json(rows);
  }

  if (req.method === "POST") {
    const b = body(req);
    const d = await montarLinha(b, user);
    const rows = rowsOf(
      await db(
        `insert into orcamentos
         (cliente_nome, telefone, email, servico, largura, altura, quantidade, acabamento, instalacao, total, status, prazo, produto_id, unidade, valor_unitario, criado_por, descricao)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
         returning *`,
        [
          d.nome, d.telefone, d.email, d.servico, d.largura, d.altura, d.quantidade, d.acabamento,
          d.instalacao, d.total, d.status, d.prazo, d.produto_id, d.unidade, d.valor_unitario, d.criado_por, d.descricao,
        ]
      )
    );
    return res.status(201).json(rows[0]);
  }

  if (req.method === "PATCH") {
    const id = idParam(req);
    const b = body(req);
    const atuais = rowsOf(await db("select * from orcamentos where id = $1", [id]));
    const atual = atuais[0];
    if (!atual) throw new HttpError(404, "Pedido não encontrado");

    const status = b.status !== undefined ? (STATUS.includes(b.status) ? b.status : bad("Status inválido")) : atual.status;
    let prazo = atual.prazo;
    if ("prazo" in b) {
      prazo = b.prazo ? str(b.prazo, 10) : null;
      if (prazo && !dataOk(prazo)) bad("Prazo inválido");
    }
    const descricao = b.descricao !== undefined ? str(b.descricao, 1000) : atual.descricao;

    const rows = rowsOf(
      await db(
        "update orcamentos set status=$1, prazo=$2, descricao=$3 where id=$4 returning *",
        [status, prazo, descricao, id]
      )
    );
    return res.status(200).json
