import { db, json, bad, requireAuth, parseBody, sanitize, toNumber } from './_lib.js';

const UNIDADES = ['m²', 'und', 'ml', 'kg'];

export default async function handler(req, res) {
  const user = await requireAuth(req, res);
  if (!user) return;
  const sql = db();

  if (req.method === 'GET') {
    const rows = await sql`select * from produtos order by ativo desc, nome asc`;
    return json(res, 200, rows);
  }

  if (req.method === 'POST') {
    const b = parseBody(req);
    const nome = sanitize(b.nome, 200);
    const unidade = sanitize(b.unidade, 10);
    if (!nome) return bad(res, 'Informe o nome do produto');
    if (!UNIDADES.includes(unidade)) return bad(res, 'Unidade inválida (use m², und, ml ou kg)');
    const valor = toNumber(b.valor_unitario, -1);
    if (valor < 0) return bad(res, 'Informe um valor válido');
    const rows = await sql`
      insert into produtos (nome, unidade, valor_unitario, categoria)
      values (${nome}, ${unidade}, ${valor}, ${sanitize(b.categoria, 100)})
      returning *
    `;
    return json(res, 201, rows[0]);
  }

  if (req.method === 'PUT') {
    const b = parseBody(req);
    const id = Number(b.id);
    if (!id) return bad(res, 'ID inválido');
    const nome = sanitize(b.nome, 200);
    const unidade = sanitize(b.unidade, 10);
    if (!nome) return bad(res, 'Informe o nome do produto');
    if (!UNIDADES.includes(unidade)) return bad(res, 'Unidade inválida');
    const valor = toNumber(b.valor_unitario, -1);
    if (valor < 0) return bad(res, 'Informe um valor válido');
    const rows = await sql`
      update produtos set nome=${nome}, unidade=${unidade}, valor_unitario=${valor},
        categoria=${sanitize(b.categoria, 100)}, ativo=${b.ativo !== false}
      where id=${id} returning *
    `;
    if (!rows[0]) return bad(res, 'Produto não encontrado', 404);
    return json(res, 200, rows[0]);
  }

  if (req.method === 'DELETE') {
    const id = Number(req.query.id || parseBody(req).id);
    if (!id) return bad(res, 'ID inválido');
    await sql`update produtos set ativo = false where id=${id}`;
    return json(res, 200, { ok: true });
  }

  return bad(res, 'Método não permitido', 405);
}
