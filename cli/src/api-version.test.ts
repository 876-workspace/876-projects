import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { apiVersion, inspectMcpBuildCurrency } from './api-version.js'

const tempDirs: string[] = []
afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true })
  }
})

it('reports the API commit and identifies deployments without version metadata', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ data: { commit: 'abc123' } }))
    )
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ data: { status: 'ok' } }))
    )
  await expect(apiVersion('https://projects.test/', fetch)).resolves.toBe(
    'abc123'
  )
  expect(fetch).toHaveBeenCalledWith(
    'https://projects.test/health',
    expect.any(Object)
  )
  await expect(apiVersion('https://projects.test', fetch)).resolves.toContain(
    'does not report a commit'
  )
})

it('detects when a built MCP revision lags checkout origin/main or API minClientVersion', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mcp-currency-'))
  tempDirs.push(dir)
  const mcpDir = join(dir, 'mcp')
  await mkdir(join(mcpDir, 'dist'), { recursive: true })
  await writeFile(
    join(mcpDir, 'package.json'),
    JSON.stringify({ name: '@876/projects-mcp', version: '0.1.0' })
  )
  await writeFile(join(mcpDir, 'dist', '.build-revision'), 'cec0cb44\n')

  execFileSync('git', ['init', '-b', 'main'], { cwd: dir })
  execFileSync('git', ['config', 'user.email', 'test@876.test'], { cwd: dir })
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir })
  execFileSync('git', ['add', '.'], { cwd: dir })
  execFileSync('git', ['commit', '-m', 'init'], { cwd: dir })
  const head = execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], {
    cwd: dir,
    encoding: 'utf8',
  }).trim()
  execFileSync('git', ['update-ref', 'refs/remotes/origin/main', 'HEAD'], {
    cwd: dir,
  })

  const fetchMock = vi
    .fn()
    .mockResolvedValue(
      new Response(
        JSON.stringify({ data: { commit: head, minClientVersion: '0.2.0' } })
      )
    )
  const result = await inspectMcpBuildCurrency({
    homeDir: dir,
    env: { PROJECTS_MCP_SOURCE: dir },
    apiBaseUrl: 'https://projects.test',
    fetchImpl: fetchMock,
  })

  expect(result.builtRevision).toBe('cec0cb44')
  expect(result.originMain).toBe(head)
  expect(result.clientVersion).toBe('0.1.0')
  expect(result.minClientVersion).toBe('0.2.0')
  expect(result.stale).toBe(true)
  expect(result.warning).toContain('cec0cb44')
  expect(result.warning).toContain(head)
  expect(result.warning).toContain('version 0.1.0')
  expect(result.warning).toContain('minimum 0.2.0')
  expect(result.warning).toContain('agent-tools:build')
})

it('reads x-projects-min-client-version header when health body omits minClientVersion', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mcp-currency-header-'))
  tempDirs.push(dir)
  const mcpDir = join(dir, 'mcp')
  await mkdir(join(mcpDir, 'dist'), { recursive: true })
  await writeFile(
    join(mcpDir, 'package.json'),
    JSON.stringify({ name: '@876/projects-mcp', version: '0.1.0' })
  )
  await writeFile(join(mcpDir, 'dist', '.build-revision'), 'dev\n')

  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ data: { commit: null } }), {
      headers: { 'x-projects-min-client-version': '0.3.0' },
    })
  )
  const result = await inspectMcpBuildCurrency({
    homeDir: dir,
    env: { PROJECTS_MCP_SOURCE: dir },
    apiBaseUrl: 'https://projects.test',
    fetchImpl: fetchMock,
  })

  expect(result.minClientVersion).toBe('0.3.0')
  expect(result.stale).toBe(true)
  expect(result.warning).toContain('minimum 0.3.0')
})

it('treats a built feature branch commit containing origin/main as current', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mcp-currency-ancestry-ok-'))
  tempDirs.push(dir)
  const mcpDir = join(dir, 'mcp')
  await mkdir(join(mcpDir, 'dist'), { recursive: true })
  await writeFile(
    join(mcpDir, 'package.json'),
    JSON.stringify({ name: '@876/projects-mcp', version: '0.1.0' })
  )
  execFileSync('git', ['init'], { cwd: dir })
  execFileSync('git', ['config', 'user.email', 'test@example.com'], {
    cwd: dir,
  })
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir })
  await writeFile(join(mcpDir, 'index.ts'), 'base\n')
  execFileSync('git', ['add', '.'], { cwd: dir })
  execFileSync('git', ['commit', '-m', 'main'], { cwd: dir })
  execFileSync('git', ['update-ref', 'refs/remotes/origin/main', 'HEAD'], {
    cwd: dir,
  })

  await writeFile(join(mcpDir, 'feature.ts'), 'feature\n')
  execFileSync('git', ['add', '.'], { cwd: dir })
  execFileSync('git', ['commit', '-m', 'feature ahead of main'], { cwd: dir })
  const featureHead = execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], {
    cwd: dir,
    encoding: 'utf8',
  }).trim()
  await writeFile(
    join(mcpDir, 'dist', '.build-revision'),
    `${featureHead}-dirty\n`
  )

  const result = await inspectMcpBuildCurrency({
    homeDir: dir,
    env: { PROJECTS_MCP_SOURCE: dir },
  })

  expect(result.stale).toBe(false)
  expect(result.warning).toBeNull()
})

it('flags an ancestor commit strictly behind origin/main as stale', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mcp-currency-ancestry-behind-'))
  tempDirs.push(dir)
  const mcpDir = join(dir, 'mcp')
  await mkdir(join(mcpDir, 'dist'), { recursive: true })
  await writeFile(
    join(mcpDir, 'package.json'),
    JSON.stringify({ name: '@876/projects-mcp', version: '0.1.0' })
  )
  execFileSync('git', ['init'], { cwd: dir })
  execFileSync('git', ['config', 'user.email', 'test@example.com'], {
    cwd: dir,
  })
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir })
  await writeFile(join(mcpDir, 'index.ts'), 'base\n')
  execFileSync('git', ['add', '.'], { cwd: dir })
  execFileSync('git', ['commit', '-m', 'old'], { cwd: dir })
  const oldRev = execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], {
    cwd: dir,
    encoding: 'utf8',
  }).trim()

  await writeFile(join(mcpDir, 'index.ts'), 'newer main\n')
  execFileSync('git', ['add', '.'], { cwd: dir })
  execFileSync('git', ['commit', '-m', 'new main'], { cwd: dir })
  execFileSync('git', ['update-ref', 'refs/remotes/origin/main', 'HEAD'], {
    cwd: dir,
  })
  await writeFile(join(mcpDir, 'dist', '.build-revision'), `${oldRev}\n`)

  const result = await inspectMcpBuildCurrency({
    homeDir: dir,
    env: { PROJECTS_MCP_SOURCE: dir },
  })

  expect(result.stale).toBe(true)
  expect(result.warning).toContain(`Built MCP revision (${oldRev}) is behind`)
})
