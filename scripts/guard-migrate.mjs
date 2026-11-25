#!/usr/bin/env node
/**
 * Refuses to run `prisma migrate dev`. There is no override.
 *
 * Every Prisma service's development database is also its production database
 * until launch. `migrate dev` can reset its target when it detects drift, so it
 * must never run, not even behind an environment variable that an agent or a
 * script could set.
 *
 * Generate migrations offline with `prisma migrate diff` and apply them with
 * `prisma migrate deploy`, which applies pending migrations and never inspects
 * drift.
 *
 * Run from the API package (`db:migrate`).
 */
const packageName = process.env.npm_package_name ?? '@876/projects-api'

console.error(
  [
    '',
    'guard-migrate: REFUSING to run `prisma migrate dev`.',
    '',
    '  `migrate dev` may reset its target when it detects drift, and the',
    '  development database is also production until launch. There is no override.',
    '  Do this instead:',
    '    1. Edit apps/api/prisma/schema/*.prisma.',
    '    2. Generate the SQL offline with prisma migrate diff (shadow database: a throwaway local Postgres only):',
    '         pnpm --filter @876/projects-api exec prisma migrate diff \\',
    '           --from-migrations prisma/migrations --to-schema prisma/schema \\',
    '           --shadow-database-url <throwaway local Postgres> --script',
    '       and save it as prisma/migrations/<timestamp>_<name>/migration.sql.',
    '    3. Review it, then apply it with:',
    `         pnpm --filter ${packageName} db:deploy`,
    '',
  ].join('\n')
)
process.exit(1)
