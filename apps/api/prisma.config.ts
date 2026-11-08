import { config } from 'dotenv'
import { defineConfig, env } from 'prisma/config'
import { composeFromEnv } from '../../scripts/compose-prisma-schema.mjs'

config({
  path: ['.env.development.local', '.env.development', '.env'],
  quiet: true,
})

const DIRECT_DATABASE_COMMANDS = new Set(['db', 'migrate', 'studio'])
const requiresDirectDatabaseUrl = process.argv.some((argument) =>
  DIRECT_DATABASE_COMMANDS.has(argument)
)

// Optional extension-owned tables (PROJECTS_SCHEMA_EXTENSIONS_DIR); undefined in Community.
const composed = composeFromEnv()

export default defineConfig({
  schema: composed?.schemaPath ?? 'prisma/schema',
  migrations: { path: composed?.migrationsPath ?? 'prisma/migrations' },
  datasource: {
    url: requiresDirectDatabaseUrl
      ? env('PROJECTS_DIRECT_DATABASE_URL')
      : env('PROJECTS_DATABASE_URL'),
  },
})
