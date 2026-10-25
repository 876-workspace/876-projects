import { RICHDOC_SCHEMA, RICHDOC_VERSION, type RichDoc } from './schema.js'
import { RichDocError, parseRichDoc } from './validate.js'

/**
 * Migration from one document version to the next. Migrations must be
 * deterministic, retain block IDs and never mutate their input; historical
 * snapshots stay immutable and only the migrated copy changes.
 */
export type RichDocMigration = (snapshot: unknown) => unknown

/**
 * Registry of forward migrations keyed by source version. Empty while v1 is
 * the only format; v2 will register a `1 -> 2` entry here.
 */
export const RICHDOC_MIGRATIONS: Record<number, RichDocMigration> = {}

export function getRichDocVersion(input: unknown): number | null {
  if (typeof input !== 'object' || input === null) return null
  const version = (input as { version?: unknown }).version
  return typeof version === 'number' && Number.isInteger(version)
    ? version
    : null
}

/**
 * Dispatch by document version, migrate older snapshots forward, then
 * validate. Newer versions fail visibly; they are never silently downgraded.
 */
export function migrateRichDoc(input: unknown): RichDoc {
  if (
    typeof input !== 'object' ||
    input === null ||
    (input as { schema?: unknown }).schema !== RICHDOC_SCHEMA
  ) {
    throw new RichDocError([
      {
        code: 'richdoc/unknown-schema',
        message: `Unsupported document schema; expected "${RICHDOC_SCHEMA}".`,
        path: ['schema'],
      },
    ])
  }

  const version = getRichDocVersion(input)
  if (version === null || version < 1 || version > RICHDOC_VERSION) {
    throw new RichDocError([
      {
        code: 'richdoc/unsupported-version',
        message:
          version === null
            ? `Unsupported RichDoc with a missing or invalid version; supported versions: ${RICHDOC_VERSION}.`
            : `Unsupported RichDoc version ${version}; supported versions: ${RICHDOC_VERSION}.`,
        path: ['version'],
      },
    ])
  }

  let snapshot: unknown = input
  for (let from = version; from < RICHDOC_VERSION; from += 1) {
    const migration = RICHDOC_MIGRATIONS[from]
    if (!migration) {
      throw new RichDocError([
        {
          code: 'richdoc/unsupported-version',
          message: `No migration registered from version ${from}.`,
          path: ['version'],
        },
      ])
    }
    snapshot = migration(snapshot)
  }

  return parseRichDoc(snapshot)
}
