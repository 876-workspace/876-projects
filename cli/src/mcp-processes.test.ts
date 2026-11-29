import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import {
  findStaleMcpServers,
  formatStaleMcpServers,
  mcpDirOfCommand,
} from './mcp-processes.js'

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true })
})

const BOOT_S = 1_795_000_000

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'mcp-procs-'))
  dirs.push(root)
  const mcp = join(root, 'repo', 'mcp')
  mkdirSync(join(mcp, 'dist'), { recursive: true })
  writeFileSync(join(mcp, 'package.json'), '{"name":"@876/projects-mcp"}')
  writeFileSync(
    join(mcp, 'dist', 'build-info.json'),
    JSON.stringify({
      package: 'mcp',
      commit: 'a'.repeat(40),
      dirty: false,
      sourceHash: 'b'.repeat(64),
      // 1000 s after boot.
      builtAt: new Date((BOOT_S + 1000) * 1000).toISOString(),
    })
  )
  const proc = join(root, 'proc')
  mkdirSync(proc)
  writeFileSync(join(proc, 'stat'), `cpu 1 2 3\nbtime ${BOOT_S}\n`)
  const addProcess = (pid: number, argv: string[], startSec: number) => {
    const dir = join(proc, String(pid))
    mkdirSync(dir)
    writeFileSync(join(dir, 'cmdline'), `${argv.join('\0')}\0`)
    symlinkSync(mcp, join(dir, 'cwd'))
    // Field 22 (starttime) in ticks; the comm field holds a space.
    const rest = Array.from({ length: 18 }, () => '0')
    rest.push(String(startSec * 100))
    writeFileSync(
      join(dir, 'stat'),
      `${pid} (node main) S ${rest.join(' ')} 0 0`
    )
  }
  return { mcp, proc, addProcess }
}

describe('MCP servers older than the installed build', () => {
  it('lists servers started before the build, not newer ones or other programs', () => {
    const { mcp, proc, addProcess } = fixture()
    const server = ['node', '--conditions=react-server', 'dist/index.js']
    addProcess(101, server, 500)
    addProcess(102, server, 1500)
    addProcess(103, ['node', 'other.js'], 10)
    addProcess(104, ['/usr/bin/node', join(mcp, 'dist', 'index.js')], 20)
    const stale = findStaleMcpServers({ procRoot: proc, selfPid: 1 })
    expect(stale.map((s) => s.pid)).toEqual([101, 104])
    expect(stale[0]).toMatchObject({
      mcpDir: mcp,
      startedAt: new Date((BOOT_S + 500) * 1000).toISOString(),
    })
    const lines = formatStaleMcpServers(stale)
    expect(lines[0]).toContain('[ACTION]')
    expect(lines.at(-1)).toContain('kill 101 104')
  })

  it('ignores a dist/index.js that is not the 876 MCP package', () => {
    const root = mkdtempSync(join(tmpdir(), 'mcp-procs-'))
    dirs.push(root)
    writeFileSync(join(root, 'package.json'), '{"name":"something-else"}')
    expect(mcpDirOfCommand(['node', 'dist/index.js'], root)).toBeNull()
  })

  it('returns nothing when /proc cannot be read', () => {
    expect(findStaleMcpServers({ procRoot: '/nonexistent-proc' })).toEqual([])
  })
})
