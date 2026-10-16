import { execFileSync } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  GatedWorkspace,
  probeGatedWorkspace,
  type ExecFn,
} from './gated-workspace'

function fakeExec(onCall?: (command: string, args: string[]) => void): {
  exec: ExecFn
  calls: [string, string[]][]
} {
  const calls: [string, string[]][] = []
  return {
    calls,
    exec: async (command, args) => {
      calls.push([command, args])
      onCall?.(command, args)
      return { stdout: '', stderr: '' }
    },
  }
}

describe('gated workspace', () => {
  it('refuses non-Linux platforms with an explicit reason', async () => {
    const probe = await probeGatedWorkspace('darwin')
    expect(probe.supported).toBe(false)
    expect(probe.reason).toContain('Linux-only')
  })

  it('reports missing mount namespaces instead of pretending', async () => {
    const probe = await probeGatedWorkspace('linux', async () => {
      throw new Error('unshare failed')
    })
    expect(probe.supported).toBe(false)
    expect(probe.reason).toContain('mount namespaces unavailable')
  })

  it('prepares read-only, then flips rw/ro in order', async () => {
    const { exec, calls } = fakeExec()
    const gate = new GatedWorkspace({
      source: '/repo',
      mountpoint: '/mnt/repo',
      exec,
    })
    await gate.prepare()
    expect(gate.isPrepared).toBe(true)
    expect(gate.isAdmitted).toBe(false)
    await gate.setAdmitted(true)
    await gate.setAdmitted(false)
    expect(gate.isAdmitted).toBe(false)
    expect(calls.map(([, args]) => args.join(' '))).toEqual([
      '--bind /repo /mnt/repo',
      '-o remount,ro,bind,private /mnt/repo',
      '-o remount,rw,bind /mnt/repo',
      '-o remount,ro,bind /mnt/repo',
    ])
    await gate.cleanup()
    expect(calls[calls.length - 1]).toEqual(['umount', ['/mnt/repo']])
    expect(gate.isPrepared).toBe(false)
  })

  it('skips redundant flips and refuses use before prepare', async () => {
    const { exec, calls } = fakeExec()
    const gate = new GatedWorkspace({
      source: '/repo',
      mountpoint: '/mnt/repo',
      exec,
    })
    await expect(gate.setAdmitted(true)).rejects.toThrow('before prepare')
    await gate.prepare()
    await gate.setAdmitted(false)
    expect(calls).toHaveLength(2)
  })

  it('serializes concurrent flips so the last one wins', async () => {
    const order: string[] = []
    const { exec } = fakeExec((_command, args) => {
      order.push(args.join(' '))
    })
    const gate = new GatedWorkspace({
      source: '/repo',
      mountpoint: '/mnt/repo',
      exec,
    })
    await gate.prepare()
    await Promise.all([
      gate.setAdmitted(true),
      gate.setAdmitted(false),
      gate.setAdmitted(true),
    ])
    expect(gate.isAdmitted).toBe(true)
    expect(
      order.filter(
        (line) =>
          line.startsWith('-o remount,rw,bind ') ||
          line.startsWith('-o remount,ro,bind ')
      )
    ).toEqual([
      '-o remount,rw,bind /mnt/repo',
      '-o remount,ro,bind /mnt/repo',
      '-o remount,rw,bind /mnt/repo',
    ])
  })

  it('proves the ro/rw flip on a real mount when privileged', async () => {
    const probe = await probeGatedWorkspace()
    if (!probe.supported) {
      console.log(`skipping real gate test: ${probe.reason}`)
      return
    }
    const root = await mkdtemp(join(tmpdir(), 'gate-real-'))
    const source = join(root, 'src')
    const mountpoint = join(root, 'mnt')
    await Promise.all([
      import('node:fs/promises').then((fs) => fs.mkdir(source)),
      import('node:fs/promises').then((fs) => fs.mkdir(mountpoint)),
    ])
    await writeFile(join(source, 'file.txt'), 'data\n')
    // The flip must run inside a private mount namespace so the test
    // never disturbs the host mount table.
    const script = [
      `mount --bind ${source} ${mountpoint}`,
      `mount -o remount,ro,bind ${mountpoint}`,
      `if echo x >> ${mountpoint}/file.txt 2>/dev/null; then echo LEAKED; exit 1; fi`,
      `mount -o remount,rw,bind ${mountpoint}`,
      `echo y >> ${mountpoint}/file.txt`,
      `umount ${mountpoint}`,
      'echo GATE-OK',
    ].join(' && ')
    let output: string
    try {
      output = execFileSync(
        'unshare',
        ['--mount', '--propagation', 'private', 'bash', '-c', script],
        { encoding: 'utf8', timeout: 30000 }
      )
    } catch (error) {
      await rm(root, { recursive: true, force: true })
      const stderr = String((error as { stderr?: unknown }).stderr ?? error)
      if (/permission|operation not permitted/i.test(stderr)) {
        console.log('skipping real gate test: mount denied in this sandbox')
        return
      }
      throw error
    }
    expect(output).toContain('GATE-OK')
    await rm(root, { recursive: true, force: true })
  }, 60000)
})
