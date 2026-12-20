import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { computeSourceHash } from '@876/projects/agent-tools/build-provenance'

import {
  inspectAgentToolsBuilds,
  staleCliBuildWarning,
} from './build-currency.js'

let repo: string
let moduleUrl: string

function write(path: string, content: string) {
  mkdirSync(join(repo, path, '..'), { recursive: true })
  writeFileSync(join(repo, path), content)
}

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'cli-build-currency-'))
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: repo, stdio: 'ignore' })
  git('init', '-q')
  git('config', 'user.email', 'test@example.com')
  git('config', 'user.name', 'Test')
  git('config', 'commit.gpgsign', 'false')
  write('cli/package.json', '{}')
  write('cli/src/cli.ts', 'export const a = 1\n')
  write('mcp/src/index.ts', 'export const b = 1\n')
  git('add', '.')
  git('commit', '-q', '-m', 'init')
  write(
    'cli/dist/build-info.json',
    JSON.stringify({
      package: 'cli',
      commit: 'abc',
      dirty: false,
      sourceHash: computeSourceHash(repo),
      builtAt: '2026-11-08T00:00:00.000Z',
    })
  )
  moduleUrl = pathToFileURL(join(repo, 'cli', 'dist', 'cli.js')).href
})

afterEach(() => rmSync(repo, { recursive: true, force: true }))

describe('agent tool build currency', () => {
  it('stays quiet while the build is current and warns once it is stale', () => {
    expect(staleCliBuildWarning(moduleUrl)).toBeNull()
    write('cli/src/cli.ts', 'export const a = 2\n')
    expect(staleCliBuildWarning(moduleUrl)).toBe(
      `eight76: this build from ${repo} is stale (its sources changed since it was built); run: pnpm --dir ${repo} agent-tools:build`
    )
  })

  it('points a stale build in a shared checkout at the daemon’s tools checkout', () => {
    const tools = mkdtempSync(join(tmpdir(), 'cli-tools-checkout-'))
    mkdirSync(join(tools, 'cli', 'dist'), { recursive: true })
    writeFileSync(join(tools, 'cli', 'dist', 'cli.js'), '')
    write('cli/src/cli.ts', 'export const a = 3\n')
    expect(staleCliBuildWarning(moduleUrl, tools)).toBe(
      `eight76: this build from ${repo} is stale (its sources changed since it was built); run ${join(tools, 'scripts', 'agent-tools', 'install.sh')} to use the build the daemon keeps current`
    )
    // Without a build there, the warning names the running build's own fix.
    expect(staleCliBuildWarning(moduleUrl, join(tools, 'missing'))).toContain(
      `run: pnpm --dir ${repo} agent-tools:build`
    )
  })

  it('reports each bundle for doctor, MCP missing without a build', () => {
    const builds = inspectAgentToolsBuilds(moduleUrl)
    expect(builds?.cli.status).toBe('current')
    expect(builds?.mcp.status).toBe('missing')
  })
})
