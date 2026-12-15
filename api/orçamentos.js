import { db, json, bad, requireAuth, parseBody, sanitize, toNumber } from './_lib.js';

const STATUS = ['pendente', 'em_producao', 'concluido', 'entregue', 'cancelado'];

function calcularTotal(produto, largura, altura, quantidade) {
  const v = toNumber(produto.valor_unitario, 0);
  const q = Math.max(1, toNumber(quantidade, 1));
  if (produto.unidade === 'm²') return v * largura * altura * q;
  if (produto.unidade === 'ml') return v * Math.max(largura, altura) * q;
  return v * q;
}

export default async function handler(req, res) {
  const user = await requireAuth(req, res);
  if (!user) return;
  const sql = db();

  if (req.method === 'GET') {
    const rows = await sql`
      select o.*, c.nome as cliente_nome, p.nome as produto_nome, p.unidade as produto_unidade,
             u.nome as criado_por_nome
      from orcamentos o
      left join clientes c on c.id = o.cliente_id
      left join produtos p on p.id = o.produto_id
      left join usuarios u on u.id = o.criado_por
      order by o.criado_em desc
    `;
    return json(res, 200, rows);
  }

  if (req.method === 'POST') {
    const b = parseBody(req);
    const cliente_id = Number(b.cliente_id) || null;
    const produto_id = Number(b.produto_id) || null;
    const quantidade = Math.max(1, toNumber(b.quantidade, 1));
    const largura = Math.max(0, toNumber(b.largura, 0));
    const altura = Math.max(0, toNumber(b.altura, 0));
    const status = STATUS.includes(b.status) ? b.status : 'pendente';
    const prazo = sanitize(b.prazo, 10) || null;
    const descricao = sanitize(b.descricao, 1000);

    if (!cliente_id) return bad(res, 'Selecione um cliente');
    if (!produto_id) return bad(res, 'Selecione um produto');

    const prodRows = await sql`select * from produtos where id=${produto_id} and ativo=true`;
    const produto = prodRows[0];
    if (!produto) return bad(res, 'Produto inválido');

    if (produto.unidade === 'm²' && (largura <= 0 || altura <= 0))
      return bad(res, 'Informe largura e altura (maiores que zero) para produtos em m²');
    if (produto.unidade === 'ml' && (largura <= 0 && altura <= 0))
      return bad(res, 'Informe largura ou altura para produtos em metro linear');

    const valor_total = calcularTotal(produto, largura, altura, quantidade);

    const rows = await sql`
      insert into orcamentos (cliente_id, produto_id, descricao, largura, altura, quantidade,
        valor_unitario, valor_total, status, prazo, criado_por)
      values (${cliente_id}, ${produto_id}, ${descricao}, ${largura}, ${altura}, ${quantidade},
        ${produto.valor_unitario}, ${valor_total}, ${status}, ${prazo}, ${user.id})
      returning *
    `;
    return json(res, 201, rows[0]);
  }

  if (req.method === 'PUT') {
    const b = parseBody(req);
    const id = Number(b.id);
    if (!id) return bad(res, 'ID inválido');
    const status = STATUS.includes(b.status) ? b.status : null;
    const descricao = sanitize(b.descricao, 1000);
    const rows = await sql`
      update orcamentos set status = coalesce(${status}, status), descricao = ${descricao}
      where id=${id} returning *
    `;
   
