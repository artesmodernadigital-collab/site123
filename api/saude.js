const { db, ensure, limpa, getErr } = require("./_lib");

// Diagnóstico: abra /api/saude no navegador. Não mostra senhas.
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const out = {
    ok: true,
    senha_configurada: !!(process.env.ADMIN_PASSWORD || "").trim(),
    banco_configurado: !!process.env.DATABASE_URL,
  };
  try {
    const r = await db("select now()::text as agora");
    out.hora_do_banco = r[0].agora;
    await ensure();
    out.banco = "ok";
  } catch (e) {
    out.ok = false;
    out.banco = "erro";
    out.detalhe = getErr() || limpa(e);
  }
  if (!out.senha_configurada) out.ok = false;
  res.status(out.ok ? 200 : 500).json(out);
};
