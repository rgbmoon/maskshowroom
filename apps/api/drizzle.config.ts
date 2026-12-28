import { defineConfig } from 'drizzle-kit'

// Только генерация миграций: применяет их src/db/migrate.ts, поэтому адреса базы здесь нет
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './src/db/migrations',
})
