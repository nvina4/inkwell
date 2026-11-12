import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema.ts',
  out: './migrations',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'postgres://inkwell:inkwell@localhost:5432/inkwell',
  },
  strict: true,
  verbose: true,
});
