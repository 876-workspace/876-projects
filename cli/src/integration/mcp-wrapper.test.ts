import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import type { HostEnvironment } from '../env.js'
import { repairMcpWrappers, strayMcpWrappers } from './mcp-wrapper.js'

let home = ''
afterEach(() => rmSync(home, { recursive: true, force: true }))

function checkout(name: string) {
  const repo = join(home, name)
  mkdirSync(join(repo, 'mcp', 'dist'), { recursive: true })
  writeFileSync(join(repo, 'mcp', 'dist', 'index.js'), '')
  return repo
}

function install(name: string, repo: string) {
  const bin = join(home, '.local', 'bin')
  mkdirSync(bin, { recursive: true })
  const path = join(bin, name)
  writeFileSync(
    path,
    `#!/bin/sh\nrecorded='${repo}'\nrepo="$recorded"\ncd "$repo/x"\n`
  )
  chmodSync(path, 0o755)
  return path
}

function host(): HostEnvironment {
  return { homeDir: home, pathDirs: [], pathSeparator: ':', platform: 'linux' }
}

describe('installed MCP wrapper', () => {
  it('is repaired when it starts another checkout than eight76', async () => {
    home = mkdtempSync(join(tmpdir(), '876-wrapper-'))
    const current = checkout('current')
    const old = checkout('old')
    install('eight76', current)
    const wrapper = install('876-projects-mcp', old)

    expect(strayMcpWrappers(host())).toEqual([
      { path: wrapper, starts: old, installed: current },
    ])
    expect(await repairMcpWrappers(host(), { dryRun: true })).toMatchObject([
      { action: 'dry-run' },
    ])
    expect(readFileSync(wrapper, 'utf8')).toContain(`recorded='${old}'`)

    expect(await repairMcpWrappers(host())).toMatchObject([
      { action: 'configured' },
    ])
    expect(readFileSync(wrapper, 'utf8')).toContain(`recorded='${current}'`)
    expect(strayMcpWrappers(host())).toEqual([])
  })

  it('is left alone when both paths resolve to one checkout', () => {
    home = mkdtempSync(join(tmpdir(), '876-wrapper-'))
    const current = checkout('current')
    symlinkSync(current, join(home, 'linked'))
    install('eight76', current)
    install('876-projects-mcp', join(home, 'linked'))

    expect(strayMcpWrappers(host())).toEqual([])
  })
})
