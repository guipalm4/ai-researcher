import { existsSync } from 'node:fs';
import { defineConfig } from 'drizzle-kit';

// Localmente, DATABASE_URL vem do `.env` da raiz — o mesmo que a API usa no `pnpm dev`.
// Os scripts do pnpm rodam dentro de `packages/agent`, por isso o caminho sobe dois níveis.
// Em outro ambiente (CI, Cloud SQL via proxy), a variável já chega definida e o arquivo não existe.
const ENV_FILE = '../../.env';
if (existsSync(ENV_FILE)) {
  process.loadEnvFile(ENV_FILE);
}

// `generate` só lê o schema e escreve o SQL em `drizzle/` — não conecta no banco.
// `migrate` aplica esse SQL no banco de DATABASE_URL e registra o que já rodou
// na tabela `drizzle.__drizzle_migrations`, então rodar de novo não duplica nada.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: {
    // Vazio só quebra o `migrate`, que é o único comando aqui que conecta.
    url: process.env.DATABASE_URL ?? '',
  },
});
