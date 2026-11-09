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

it('detects when a built MCP revision lags checkout origin/main or API minClientContract', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mcp-currency-'))
  tempDirs.push(dir)
  const mcpDir = join(dir, 'mcp')
  await mkdir(join(mcpDir, 'dist'), { recursive: true })
  await writeFile(join(mcpDir, 'package.json'), '{"name":"@876/projects-mcp"}')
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

  const fetchMock = vi.fn().mockResolvedValue(
    new Response(
      JSON.stringify({ data: { commit: head, minClientContract: 99 } })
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
  expect(result.minClientContract).toBe(99)
  expect(result.stale).toBe(true)
  expect(result.warning).toContain('cec0cb44')
  expect(result.warning).toContain(head)
  expect(result.warning).toContain('agent-tools:build')
})
