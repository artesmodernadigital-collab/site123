import { db, json, bad, requireAuth, parseBody, sanitize } from './_lib.js';

export default async function handler(req, res) {
  const user = await requireAuth(req, res);
  if (!user) return;
  const sql = db();

  if (req.method === 'GET') {
    const rows = await sql`select * from clientes order by nome asc`;
    return json(res, 200, rows);
  }

  if (req.method === 'POST') {
    const b = parseBody(req);
    const nome = sanitize(b.nome, 200);
    if (!nome) return bad(res, 'Informe o nome do cliente');
    const rows = await sql`
      insert into clientes (nome, documento, telefone, email, endereco)
      values (${nome}, ${sanitize(b.documento, 30)}, ${sanitize(b.telefone, 30)}, ${sanitize(b.email, 200)}, ${sanitize(b.endereco, 500)})
      returning *
    `;
    return json(res, 201, rows[0]);
  }

  if (req.method === 'PUT') {
    const b = parseBody(req);
    const id = Number(b.id);
    if (!id) return bad(res, 'ID inválido');
    const nome = sanitize(b.nome, 200);
    if (!nome) return bad(res, 'Informe o nome do cliente');
    const rows = await sql`
      update clientes set nome=${nome}, documento=${sanitize(b.documento, 30)},
        telefone=${sanitize(b.telefone, 30)}, email=${sanitize(b.email, 200)},
        endereco=${sanitize(b.endereco, 500)}
      where id=${id} returning *
    `;
    if (!rows[0]) return bad(res, 'Cliente não encontrado', 404);
    return json(res, 200, rows[0]);
  }

  if (req.method === 'DELETE') {
    const id = Number(req.query.id || parseBody(req).id);
    if (!id) return bad(res, 'ID inválido');
    await sql`delete from clientes where id=${id}`;
    return json(res, 200, { ok: true });
  }

  return bad(res, 'Método não permitido', 405);
}
