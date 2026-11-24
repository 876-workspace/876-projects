#!/usr/bin/env node
/**
 * Requires an explicit opt-in before running `prisma migrate dev`.
 *
 * Every Prisma service's development database is also its production database
 * until launch. `migrate dev` can reset its target when it detects drift, so it
 * must never run accidentally against a persistent environment.
 *
 * Generate migrations offline with `prisma migrate diff`, or author them against
 * a disposable scratch Postgres database, and apply them in real environments
 * with `prisma migrate deploy`, which applies pending migrations and never
 * inspects drift.
 *
 * Run from the API package (`db:migrate`). Override for a genuinely
 * disposable database with ALLOW_MIGRATE_DEV=1.
 */
import { execFileSync } from 'node:child_process'

const packageName = process.env.npm_package_name ?? '<package>'

function main() {
  if (process.env.ALLOW_MIGRATE_DEV !== '1') {
    console.error(
      [
        '',
        'guard-migrate: REFUSING to run `prisma migrate dev`.',
        '',
        '  `migrate dev` may reset its target when it detects drift, and the',
        '  development database is also production until launch.',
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
        '  Only for a genuinely disposable scratch database, opt in with',
        `    ALLOW_MIGRATE_DEV=1 pnpm --filter ${packageName} db:migrate`,
        '',
      ].join('\n')
    )
    process.exit(1)
  }

  console.warn(
    'guard-migrate: ALLOW_MIGRATE_DEV=1 — confirm the direct database URL is disposable.'
  )
  execFileSync(
    'pnpm',
    ['exec', 'prisma', 'migrate', 'dev', ...process.argv.slice(2)],
    { stdio: 'inherit' }
  )
}

main()
