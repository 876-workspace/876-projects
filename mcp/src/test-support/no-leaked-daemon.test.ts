import { spawn } from 'node:child_process'
import { once } from 'node:events'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  assertNoLeakedDaemon,
  isEight76DaemonCommand,
  snapshotDaemonPids,
  type DaemonProcessInfo,
} from './no-leaked-daemon.js'

describe('no-leaked-daemon test guard (PROJ-161)', () => {
  it('recognizes real eight76 daemon commands and ignores unrelated processes', () => {
    expect(
      isEight76DaemonCommand(
        '/usr/bin/node /workspace/876-projects/cli/dist/daemon.js'
      )
    ).toBe(true)
    expect(
      isEight76DaemonCommand(
        'node /tmp/node_modules/@876/agent-runtime/dist/daemon.js'
      )
    ).toBe(true)
    expect(isEight76DaemonCommand('eight76 daemon run')).toBe(true)
    expect(isEight76DaemonCommand('/usr/bin/dbus-daemon --system')).toBe(false)
    expect(isEight76DaemonCommand('node /app/server.js')).toBe(false)
  })

  it('passes when pre-existing daemons remain unchanged and fails when a test leaves a new daemon', () => {
    const existing: DaemonProcessInfo[] = [
      {
        pid: 1001,
        command: '/usr/bin/node /workspace/876-projects/cli/dist/daemon.js',
      },
    ]
    const before = snapshotDaemonPids(() => existing)

    // Pre-existing live host daemon does not trigger a false failure.
    expect(() =>
      assertNoLeakedDaemon(before, { listProcesses: () => existing })
    ).not.toThrow()

    // A new daemon spawned during the test fails the test with pid and command.
    const withLeaked: DaemonProcessInfo[] = [
      ...existing,
      {
        pid: 2002,
        command: '/usr/bin/node /workspace/876-projects/cli/dist/daemon.js',
      },
    ]
    expect(() =>
      assertNoLeakedDaemon(before, { listProcesses: () => withLeaked })
    ).toThrow(/Test left a running eight76 daemon process.*pid 2002/)
  })

  it.runIf(existsSync('/proc'))(
    'counts a daemon that this test started and not one that started beside it',
    async () => {
      const dir = mkdtempSync(join(tmpdir(), 'mcp-daemon-leak-'))
      const script = join(dir, 'cli', 'dist', 'daemon.js')
      mkdirSync(join(dir, 'cli', 'dist'), { recursive: true })
      writeFileSync(script, 'setInterval(() => {}, 1000)')
      const before = snapshotDaemonPids()
      const beside = spawn(process.execPath, [script], {
        stdio: 'ignore',
        env: { PATH: process.env.PATH },
      })
      let left: ReturnType<typeof spawn> | undefined
      try {
        await once(beside, 'spawn')
        expect(() => assertNoLeakedDaemon(before)).not.toThrow()
        left = spawn(process.execPath, [script], {
          stdio: 'ignore',
          detached: true,
        })
        await once(left, 'spawn')
        expect(() => assertNoLeakedDaemon(before)).toThrow(`pid ${left.pid}:`)
      } finally {
        beside.kill()
        left?.kill()
        rmSync(dir, { recursive: true, force: true })
      }
    }
  )

  it('fails when a test leaves a daemon socket or lock file in its daemon directory', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mcp-daemon-leak-'))
    try {
      const before = snapshotDaemonPids(() => [])
      expect(() =>
        assertNoLeakedDaemon(before, {
          listProcesses: () => [],
          daemonDir: dir,
        })
      ).not.toThrow()

      writeFileSync(join(dir, 'daemon.sock'), '')
      expect(() =>
        assertNoLeakedDaemon(before, {
          listProcesses: () => [],
          daemonDir: dir,
        })
      ).toThrow(/Test left an eight76 daemon runtime file behind.*daemon\.sock/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
