import assert from 'node:assert/strict'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { after, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  composeFromEnv,
  composePrismaSchema,
} from './compose-prisma-schema.mjs'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const api = join(root, 'apps/api')
const fixture = join(root, 'scripts/fixtures/hosted-extension/schema')
const scratch = mkdtempSync(join(tmpdir(), 'compose-schema-'))
after(() => rmSync(scratch, { recursive: true, force: true }))

let counter = 0
/** A tiny Community tree and an extension tree to compose. */
function tree({ extension = {}, migrations = {} } = {}) {
  const base = join(scratch, `t${counter++}`)
  const schemaDir = join(base, 'schema')
  const migrationsDir = join(base, 'migrations')
  const extensionsDir = join(base, 'ext')
  mkdirSync(schemaDir, { recursive: true })
  mkdirSync(join(migrationsDir, '20260101000000_init'), { recursive: true })
  mkdirSync(extensionsDir, { recursive: true })
  writeFileSync(
    join(schemaDir, 'schema.prisma'),
    'generator client {\n  provider = "prisma-client"\n}\n\ndatasource db {\n  provider = "postgresql"\n}\n'
  )
  writeFileSync(
    join(schemaDir, 'issue.prisma'),
    'model Issue {\n  id String @id\n  @@map("issues")\n}\n\nenum IssueState {\n  OPEN\n}\n'
  )
  writeFileSync(join(migrationsDir, '20260101000000_init/migration.sql'), '--')
  writeFileSync(
    join(migrationsDir, 'migration_lock.toml'),
    'provider = "postgresql"'
  )
  for (const [name, source] of Object.entries(extension))
    writeFileSync(join(extensionsDir, name), source)
  for (const [name, sql] of Object.entries(migrations)) {
    mkdirSync(join(extensionsDir, 'migrations', name), { recursive: true })
    if (sql !== null)
      writeFileSync(
        join(extensionsDir, 'migrations', name, 'migration.sql'),
        sql
      )
  }
  return {
    schemaDir,
    migrationsDir,
    extensionsDir,
    outDir: join(base, 'out'),
  }
}

const note = 'model Note {\n  id String @id\n  @@map("notes")\n}\n'

describe('composePrismaSchema', () => {
  it('copies Community files untouched and adds the extension set', () => {
    const paths = tree({
      extension: { 'note.prisma': note },
      migrations: { '20260102000000_note': 'CREATE TABLE notes();' },
    })
    const composed = composePrismaSchema(paths)
    assert.deepEqual(composed.models, ['Note'])
    assert.ok(existsSync(join(composed.schemaPath, 'issue.prisma')))
    assert.ok(existsSync(join(composed.schemaPath, 'note.prisma')))
    assert.ok(existsSync(join(composed.migrationsPath, '20260101000000_init')))
    assert.ok(
      existsSync(
        join(composed.migrationsPath, '20260102000000_note/migration.sql')
      )
    )
    assert.ok(existsSync(join(composed.migrationsPath, 'migration_lock.toml')))
    // The source trees are not edited.
    assert.equal(existsSync(join(paths.schemaDir, 'note.prisma')), false)
    assert.equal(
      existsSync(join(paths.migrationsDir, '20260102000000_note')),
      false
    )
  })

  it('keeps relative generator outputs at their original destinations', () => {
    const paths = tree()
    paths.outDir = join(paths.schemaDir, '..', '.composed')
    const sources = {
      'schema.prisma': `generator client {
  provider = "prisma-client"
  output   = "../../src/db/generated/prisma" // API client
}

generator types {
  provider = "types-generator"
  output = "./generated/types"
}
`,
      'generators.prisma': `generator docs {
  provider = "docs-generator"
  output = "generated/docs"
}
`,
    }
    for (const [file, source] of Object.entries(sources))
      writeFileSync(join(paths.schemaDir, file), source)

    const composed = composePrismaSchema(paths)
    for (const [file, source] of Object.entries(sources)) {
      const outputs = (text) =>
        [...text.matchAll(/output\s*=\s*"([^"]+)"/g)].map(
          (match) => match[1]
        )
      const result = readFileSync(join(composed.schemaPath, file), 'utf8')
      assert.deepEqual(
        outputs(result).map((output) => resolve(composed.schemaPath, output)),
        outputs(source).map((output) => resolve(paths.schemaDir, output))
      )
      assert.equal(readFileSync(join(paths.schemaDir, file), 'utf8'), source)
    }
    assert.match(
      readFileSync(join(composed.schemaPath, 'schema.prisma'), 'utf8'),
      /output   = "\.\.\/\.\.\/\.\.\/src\/db\/generated\/prisma" \/\/ API client/
    )
  })

  it('preserves absolute, environment and omitted generator outputs', () => {
    const paths = tree()
    const source = `generator absolute {
  provider = "prisma-client"
  output = ${JSON.stringify(join(scratch, 'generated/prisma'))}
}

generator configured {
  provider = "prisma-client"
  output = env("PRISMA_CLIENT_OUTPUT")
}

generator defaultClient {
  provider = "prisma-client-js"
  // output = "./commented-output"
}

model Artifact {
  id String @id
  output String @default("./artifact-output")
}
`
    writeFileSync(join(paths.schemaDir, 'schema.prisma'), source)
    const composed = composePrismaSchema(paths)
    assert.equal(
      readFileSync(join(composed.schemaPath, 'schema.prisma'), 'utf8'),
      source
    )
  })

  const rejects = (name, setup, pattern) =>
    it(name, () =>
      assert.throws(() => composePrismaSchema(tree(setup)), pattern)
    )

  rejects(
    'rejects generator and datasource blocks',
    {
      extension: {
        'x.prisma': 'datasource db {\n  provider = "postgresql"\n}\n',
      },
    },
    /must not declare generator or datasource/
  )
  rejects(
    'rejects a model name that exists in Community',
    { extension: { 'x.prisma': 'model Issue {\n  id String @id\n}\n' } },
    /"Issue" already exists/
  )
  rejects(
    'rejects a table that exists in Community',
    {
      extension: {
        'x.prisma': 'model Other {\n  id String @id\n  @@map("issues")\n}\n',
      },
    },
    /table "issues" already exists/
  )
  rejects(
    'rejects a relation to a Community model',
    {
      extension: {
        'x.prisma':
          'model Note {\n  id String @id\n  issueId String\n  issue Issue @relation(fields: [issueId], references: [id])\n}\n',
      },
    },
    /must not have relations to Community tables/
  )
  rejects(
    'rejects a file name that collides with a Community schema file',
    { extension: { 'issue.prisma': note } },
    /file name collides/
  )
  it('rejects badly named, colliding or empty migrations (all reported)', () => {
    const paths = tree({
      extension: { 'x.prisma': note },
      migrations: {
        'not-a-timestamp': '--',
        '20260101000000_init': '--',
        '20260103000000_empty': null,
      },
    })
    assert.throws(
      () => composePrismaSchema(paths),
      (error) => {
        for (const expected of [
          /not-a-timestamp: name must match/,
          /20260101000000_init: collides with a Community migration/,
          /20260103000000_empty: migration\.sql is missing/,
        ])
          assert.match(error.message, expected)
        return true
      }
    )
  })

  it('allows relations between extension models', () => {
    const composed = composePrismaSchema(
      tree({
        extension: {
          'x.prisma':
            'model Parent {\n  id String @id\n  children Child[]\n}\n\nmodel Child {\n  id String @id\n  parentId String\n  parent Parent @relation(fields: [parentId], references: [id])\n}\n',
        },
      })
    )
    assert.deepEqual(composed.models.sort(), ['Child', 'Parent'])
  })

  it('fails clearly when the directory is missing', () => {
    const paths = tree()
    assert.throws(
      () =>
        composePrismaSchema({ ...paths, extensionsDir: join(scratch, 'nope') }),
      /does not point at a directory/
    )
  })
})

describe('composeFromEnv', () => {
  it('composes nothing without the variable (Community)', () => {
    assert.equal(composeFromEnv({}, api), undefined)
    assert.equal(
      composeFromEnv({ PROJECTS_SCHEMA_EXTENSIONS_DIR: '  ' }, api),
      undefined
    )
  })
})

describe('fixture extension against the real Community schema', () => {
  it('composes without conflicts', () => {
    const out = join(scratch, 'real')
    const composed = composePrismaSchema({
      schemaDir: join(api, 'prisma/schema'),
      migrationsDir: join(api, 'prisma/migrations'),
      extensionsDir: fixture,
      outDir: out,
    })
    assert.deepEqual(composed.models, ['FixtureExtensionNote'])
    assert.match(
      readFileSync(
        join(composed.schemaPath, 'fixture_extension.prisma'),
        'utf8'
      ),
      /fixture_extension_notes/
    )
  })
})
