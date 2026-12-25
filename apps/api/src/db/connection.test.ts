import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { databasePoolConfig, databaseProblems } from './connection.js'

const SECRET = 's3cret-token'
const REMOTE = `postgresql://user:${SECRET}@db.internal:5432/projects`

describe('databaseProblems', () => {
  it('names a missing or unusable address without printing it', () => {
    expect(databaseProblems(undefined)).toEqual([
      'PROJECTS_DATABASE_URL is not configured.',
    ])
    expect(databaseProblems('   ')).toEqual([
      'PROJECTS_DATABASE_URL is not configured.',
    ])
    expect(databaseProblems('not a url')).toEqual([
      'PROJECTS_DATABASE_URL is not a valid database address.',
    ])
    expect(databaseProblems('https://example.com/db')).toEqual([
      'PROJECTS_DATABASE_URL must be a postgres address.',
    ])
  })

  it('accepts a local address without schema or sslmode', () => {
    expect(
      databaseProblems('postgresql://postgres@127.0.0.1:5432/delivery_test')
    ).toEqual([])
    expect(databaseProblems('postgresql://test:test@localhost:1/test')).toEqual(
      []
    )
    expect(
      databaseProblems('postgresql://postgres@[::1]:5432/delivery_test')
    ).toEqual([])
  })

  it('names missing schema and sslmode on a remote address without printing it', () => {
    const problems = databaseProblems(REMOTE)
    expect(problems).toEqual([
      'PROJECTS_DATABASE_URL is missing schema.',
      'PROJECTS_DATABASE_URL is missing sslmode.',
    ])
    expect(problems.join('\n')).not.toContain(SECRET)
    expect(problems.join('\n')).not.toContain('db.internal')
  })

  it('names a bad schema, an unknown sslmode, and verify-ca without a certificate', () => {
    expect(
      databaseProblems(
        'postgresql://postgres@127.0.0.1/db?schema=not-valid&sslmode=require'
      )
    ).toContain('PROJECTS_DATABASE_URL schema is not a valid identifier.')
    expect(
      databaseProblems('postgresql://postgres@127.0.0.1/db?sslmode=sometimes')
    ).toContain('PROJECTS_DATABASE_URL sslmode is not a recognized mode.')
    expect(
      databaseProblems('postgresql://postgres@127.0.0.1/db?sslmode=verify-ca')
    ).toContain('PROJECTS_DATABASE_URL sslmode verify-ca needs sslrootcert.')
  })
})

describe('databasePoolConfig', () => {
  it('leaves a local address unchanged', () => {
    const url = 'postgresql://postgres@127.0.0.1:5432/delivery_test'
    expect(databasePoolConfig(url)).toEqual({ connectionString: url })
  })

  it('applies schema search_path and libpq TLS for require', () => {
    const url = `${REMOTE}?schema=app&sslmode=require`
    const built = databasePoolConfig(url)
    expect(built.schema).toBe('app')
    expect(built.options).toBe('-c search_path=app')
    expect(built.connectionString).toBe(`${url}&uselibpqcompat=true`)
  })

  it('does not add a second uselibpqcompat or rewrite verify-full', () => {
    const compat = `${REMOTE}?schema=app&sslmode=require&uselibpqcompat=true`
    expect(databasePoolConfig(compat).connectionString).toBe(compat)
    const full = `${REMOTE}?schema=app&sslmode=verify-full`
    expect(databasePoolConfig(full).connectionString).toBe(full)
    expect(
      databasePoolConfig(`${REMOTE}?sslmode=disable`).connectionString
    ).toBe(`${REMOTE}?sslmode=disable`)
  })
})

function runSync(url: string | undefined): Promise<{
  code: number | null
  stderr: string
  stdout: string
}> {
  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../..'
  )
  const env = { ...process.env }
  if (url === undefined) delete env.PROJECTS_DATABASE_URL
  else env.PROJECTS_DATABASE_URL = url
  return new Promise((resolve, reject) => {
    const child = spawn(
      'pnpm',
      ['exec', 'tsx', 'src/scripts/sync-ai-catalog.ts'],
      {
        cwd: root,
        env,
      }
    )
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString()
    })
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString()
    })
    child.on('error', reject)
    child.on('close', (code) => resolve({ code, stderr, stdout }))
  })
}

describe('catalog sync settings', () => {
  it('stops before connecting when the address is missing', async () => {
    const result = await runSync(undefined)
    expect(result.code).toBe(1)
    expect(result.stderr).toContain('PROJECTS_DATABASE_URL is not configured.')
    expect(result.stderr).not.toContain('P1011')
    expect(result.stdout).toBe('')
  }, 20_000)

  it('names missing remote settings and does not print the address', async () => {
    const result = await runSync(REMOTE)
    const output = `${result.stdout}\n${result.stderr}`
    expect(result.code).toBe(1)
    expect(result.stderr).toContain('PROJECTS_DATABASE_URL is missing schema.')
    expect(result.stderr).toContain('PROJECTS_DATABASE_URL is missing sslmode.')
    expect(output).not.toContain(SECRET)
    expect(output).not.toContain('db.internal')
    expect(output).not.toContain('P1011')
    expect(output).not.toContain('P2021')
  }, 20_000)
})
