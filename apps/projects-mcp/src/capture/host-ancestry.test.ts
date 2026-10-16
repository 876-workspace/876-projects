import { describe, expect, it } from 'vitest'
import { findOwningHostPid } from './host-ancestry'

/** Minimal /proc/<pid>/stat shape: `(comm)` then space-separated fields. */
function statLine(command: string, ppid: number): string {
  return `1 (${command}) S ${ppid} 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 100 0 0 0`
}

function reader(table: Record<number, { command: string; ppid: number }>) {
  return async (pid: number) => {
    const row = table[pid]
    if (!row) throw new Error(`no such process: ${pid}`)
    return statLine(row.command, row.ppid)
  }
}

describe('findOwningHostPid', () => {
  it('matches the exact harness command in the ancestry', async () => {
    const pid = await findOwningHostPid(
      'codex',
      30,
      reader({
        30: { command: 'node', ppid: 20 },
        20: { command: 'codex', ppid: 1 },
      })
    )
    expect(pid).toBe(20)
  })

  it('matches versioned Muse host binaries truncated by comm', async () => {
    const pid = await findOwningHostPid(
      'muse',
      30,
      reader({
        30: { command: 'bash', ppid: 20 },
        20: { command: 'muse-bin-1.4.9', ppid: 1 },
      })
    )
    expect(pid).toBe(20)
  })

  it('returns null when no harness ancestor exists', async () => {
    const pid = await findOwningHostPid(
      'muse',
      30,
      reader({
        30: { command: 'node', ppid: 20 },
        20: { command: 'systemd', ppid: 1 },
      })
    )
    expect(pid).toBeNull()
  })

  it('does not match unrelated commands sharing a prefix', async () => {
    const pid = await findOwningHostPid(
      'muse',
      30,
      reader({
        30: { command: 'museum-catalog', ppid: 20 },
        20: { command: 'musette', ppid: 1 },
      })
    )
    expect(pid).toBeNull()
  })
})
