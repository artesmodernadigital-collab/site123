# Magenta Visual – site + backend em Rust na Vercel

- `public/index.html` – site (orçamento enviado ao banco)
- `public/admin.html` – painel da gráfica (acesso em `/admin`)
- `api/orcamentos.rs`, `api/clientes.rs` – funções Rust
- `src/lib.rs` – banco (Neon via HTTP), senha e cálculo de preço
- `schema.sql` – tabelas

## Como publicar
1. Suba esta pasta para um repositório no GitHub e importe na Vercel.
2. No projeto, aba **Storage**, crie um banco **Neon (Postgres)** e conecte ao projeto. Isso cria `DATABASE_URL`.
3. No painel do Neon (SQL Editor), cole e rode o conteúdo de `schema.sql`.
4. Em **Settings > Environment Variables**, crie `ADMIN_PASSWORD` com uma senha forte.
5. Faça o deploy (ou `vercel --prod`). Acesse `seudominio/admin` e entre com a senha.

Teste local: `vercel dev` (precisa de Rust instalado e das variáveis em `.env.local`).

## Observações
- Troque o número do WhatsApp (`5585999990000`) e o endereço em `public/index.html`.
- O preço é recalculado no servidor; a tabela fica em `src/lib.rs` e no site.
- Se a versão do runtime mudar, confira `vercel-rust` em `vercel.json` na documentação da Vercel.
