#!/usr/bin/env node
/**
 * Composes Community's Prisma schema and migrations with an optional
 * extension-owned set (`PROJECTS_SCHEMA_EXTENSIONS_DIR`).
 *
 * The extension directory holds `*.prisma` files (models and enums only) and a
 * `migrations/<timestamp>_<name>/migration.sql` tree. Community's own
 * `prisma/schema` and `prisma/migrations` are never edited: the composition is
 * written to a separate, gitignored directory that `prisma.config.ts` points
 * Prisma at, so `generate`, `migrate` and `deploy` all see the same set. With
 * no extension directory nothing is composed and Community sees no extra table.
 *
 * Extension tables must be independent: no Community table may reference
 * them (Community files are untouched) and extension models may not declare
 * relations to Community models.
 */
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path'

const DECLARATION = /^\s*(model|enum|view|type)\s+(\w+)\s*\{/gm
const BLOCK = /^\s*(generator|datasource)\s+\w+\s*\{/m
const MIGRATION_NAME = /^\d{14}_[a-z][a-z0-9_]*$/

const prismaFiles = (dir) =>
  readdirSync(dir)
    .filter((name) => name.endsWith('.prisma'))
    .sort()

/** Models, enums and the table each model maps to. */
export function declarations(source) {
  const names = new Set()
  const tables = new Set()
  const bodies = new Map()
  for (const match of source.matchAll(DECLARATION)) {
    const [, kind, name] = match
    names.add(name)
    const start = match.index + match[0].length
    const end = source.indexOf('\n}', start)
    const body = source.slice(start, end === -1 ? undefined : end)
    if (kind === 'model') {
      bodies.set(name, body)
      tables.add(body.match(/@@map\("([^"]+)"\)/)?.[1] ?? name)
    }
  }
  return { names, tables, bodies }
}

function read(dir) {
  const merged = { names: new Set(), tables: new Set(), bodies: new Map() }
  for (const file of prismaFiles(dir)) {
    const found = declarations(readFileSync(join(dir, file), 'utf8'))
    for (const name of found.names) merged.names.add(name)
    for (const table of found.tables) merged.tables.add(table)
    for (const [name, body] of found.bodies) merged.bodies.set(name, body)
  }
  return merged
}

function relocateGeneratorOutputs(source, schemaDir, schemaOut) {
  return source.replace(
    /^[ \t]*generator\s+\w+\s*\{[\s\S]*?^[ \t]*\}/gm,
    (block) =>
      block.replace(
        /^([ \t]*output[ \t]*=[ \t]*)("(?:\\.|[^"\\])*")/gm,
        (assignment, prefix, literal) => {
          const output = JSON.parse(literal)
          if (isAbsolute(output)) return assignment
          const relocated = relative(schemaOut, resolve(schemaDir, output))
          return `${prefix}${JSON.stringify(relocated.split(sep).join('/') || '.')}`
        }
      )
  )
}

export function validateExtensionSchema({ community, extensionDir }) {
  const errors = []
  const files = prismaFiles(extensionDir)
  const communityFiles = new Set(community.files)
  const extension = { names: new Set(), tables: new Set(), bodies: new Map() }
  for (const file of files) {
    const source = readFileSync(join(extensionDir, file), 'utf8')
    if (communityFiles.has(file))
      errors.push(`${file}: file name collides with a Community schema file.`)
    if (BLOCK.test(source))
      errors.push(
        `${file}: extension schema must not declare generator or datasource blocks.`
      )
    const found = declarations(source)
    for (const name of found.names) {
      if (community.names.has(name))
        errors.push(
          `${file}: "${name}" already exists in the Community schema.`
        )
      extension.names.add(name)
    }
    for (const table of found.tables) {
      if (community.tables.has(table))
        errors.push(
          `${file}: table "${table}" already exists in the Community schema.`
        )
      extension.tables.add(table)
    }
    for (const [name, body] of found.bodies) extension.bodies.set(name, body)
  }
  for (const [model, body] of extension.bodies)
    for (const line of body.split('\n')) {
      const type = line.trim().match(/^\w+\s+(\w+)(?:\[\])?\??(?:\s|$)/)?.[1]
      if (type && community.names.has(type) && !extension.names.has(type))
        errors.push(
          `${model}: field "${line.trim()}" references Community model "${type}"; extension tables must not have relations to Community tables.`
        )
    }
  return errors
}

export function validateExtensionMigrations({
  communityMigrations,
  extensionDir,
}) {
  const errors = []
  const dir = join(extensionDir, 'migrations')
  if (!existsSync(dir)) return errors
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (!statSync(path).isDirectory()) continue
    if (!MIGRATION_NAME.test(name))
      errors.push(`migrations/${name}: name must match ${MIGRATION_NAME}.`)
    if (communityMigrations.has(name))
      errors.push(`migrations/${name}: collides with a Community migration.`)
    if (!existsSync(join(path, 'migration.sql')))
      errors.push(`migrations/${name}: migration.sql is missing.`)
  }
  return errors
}

/**
 * @param {{ schemaDir: string, migrationsDir: string, extensionsDir: string, outDir: string }} paths
 */
export function composePrismaSchema({
  schemaDir,
  migrationsDir,
  extensionsDir,
  outDir,
}) {
  if (!existsSync(extensionsDir) || !statSync(extensionsDir).isDirectory())
    throw new Error(
      `PROJECTS_SCHEMA_EXTENSIONS_DIR does not point at a directory: ${extensionsDir}`
    )
  const community = { ...read(schemaDir), files: prismaFiles(schemaDir) }
  const communityMigrations = new Set(
    readdirSync(migrationsDir).filter((name) =>
      statSync(join(migrationsDir, name)).isDirectory()
    )
  )
  const errors = [
    ...validateExtensionSchema({ community, extensionDir: extensionsDir }),
    ...validateExtensionMigrations({
      communityMigrations,
      extensionDir: extensionsDir,
    }),
  ]
  if (errors.length)
    throw new Error(
      `Invalid extension schema:\n${errors.map((e) => `  - ${e}`).join('\n')}`
    )

  rmSync(outDir, { recursive: true, force: true })
  const schemaOut = join(outDir, 'schema')
  const migrationsOut = join(outDir, 'migrations')
  mkdirSync(schemaOut, { recursive: true })
  mkdirSync(migrationsOut, { recursive: true })
  cpSync(schemaDir, schemaOut, { recursive: true })
  // Generator paths are relative to their schema file, which has moved.
  for (const file of community.files) {
    const path = join(schemaOut, file)
    const source = readFileSync(path, 'utf8')
    const relocated = relocateGeneratorOutputs(source, schemaDir, schemaOut)
    if (relocated !== source) writeFileSync(path, relocated)
  }
  cpSync(migrationsDir, migrationsOut, { recursive: true })
  for (const file of prismaFiles(extensionsDir))
    cpSync(join(extensionsDir, file), join(schemaOut, file))
  const extensionMigrations = join(extensionsDir, 'migrations')
  if (existsSync(extensionMigrations))
    for (const name of readdirSync(extensionMigrations))
      if (statSync(join(extensionMigrations, name)).isDirectory())
        cpSync(join(extensionMigrations, name), join(migrationsOut, name), {
          recursive: true,
        })
  return {
    schemaPath: schemaOut,
    migrationsPath: migrationsOut,
    models: [...read(extensionsDir).bodies.keys()],
  }
}

/**
 * Composition for the API package from the environment, or `undefined` when
 * no extension directory is configured (Community).
 */
export function composeFromEnv(env = process.env, cwd = process.cwd()) {
  const value = env.PROJECTS_SCHEMA_EXTENSIONS_DIR?.trim()
  if (!value) return undefined
  return composePrismaSchema({
    schemaDir: resolve(cwd, 'prisma/schema'),
    migrationsDir: resolve(cwd, 'prisma/migrations'),
    extensionsDir: resolve(cwd, value),
    outDir: resolve(cwd, 'prisma/.composed'),
  })
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const composed = composeFromEnv()
  console.log(
    composed
      ? `Composed schema with extension models: ${composed.models.join(', ') || '(none)'} -> ${basename(composed.schemaPath)}`
      : 'No PROJECTS_SCHEMA_EXTENSIONS_DIR set; Community schema only.'
  )
}
