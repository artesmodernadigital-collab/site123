// scripts/init-db.js
import fs from 'fs/promises';
import path from 'path';
import { neon } from '@neondatabase/serverless';

const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  console.error('❌ DATABASE_URL não encontrada. Abortando inicialização do banco.');
  // Não interrompe o build, apenas avisa. O deploy pode continuar.
  process.exit(0);
}

async function main() {
  console.log('🔄 Iniciando a criação/atualização das tabelas...');

  const sql = neon(DATABASE_URL);

  // Lê o arquivo schema.sql que está na raiz do projeto
  const schemaPath = path.join(process.cwd(), 'schema.sql');
  const schemaSql = await fs.readFile(schemaPath, 'utf-8');

  // Divide o arquivo em instruções individuais (separadas por ;)
  // Isso é necessário porque o driver Neon executa uma instrução por vez.
  const statements = schemaSql
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !s.startsWith('--')); // ignora comentários

  for (const statement of statements) {
    try {
      await sql(statement);
    } catch (error) {
      // Se a tabela já existir, o erro é esperado (IF NOT EXISTS) e pode ser ignorado.
      // Para outros erros, logamos para diagnóstico.
      if (!error.message.includes('already exists')) {
        console.error('❌ Erro ao executar instrução:', statement);
        console.error(error.message);
      }
    }
  }

  console.log('✅ Banco de dados pronto!');
}

main().catch((err) => {
  console.error('❌ Falha crítica na inicialização do banco:', err);
  // Não interrompe o build para não travar o deploy.
  process.exit(0);
});
