import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

/**
 * Linux gated-workspace spike (§10.1): the L3 launcher boundary.
 *
 * The repo is exposed to the harness through a broker-controlled bind
 * mount in a private mount namespace. While the Execution is not
 * admitted the mount is read-only (writes fail with EROFS/EACCES no
 * matter which tool, shell, or IDE path attempts them); on admission
 * the broker remounts read-write. Enforcement does not depend on any
 * hook, so it covers hosted tools, subagent gaps, and agent evasion
 * within the boundary.
 *
 * Architecture: `876 run --gated` re-execs the launcher under
 * `unshare --mount --propagation private` (util-linux, no native
 * deps), prepares the gate read-only, then spawns the harness as a
 * child — children inherit the private namespace and cannot escape
 * it. The broker flips ro/rw as admission changes.
 *
 * Privilege: mount(2) needs CAP_SYS_ADMIN in the namespace — real
 * root, a `--map-root-user` user namespace, or a container/VM that
 * grants it. Without that the spike refuses with an explicit reason
 * (blocked_external), it never pretends to gate.
 * Proven 2026-10-16 in this container: ro denies with EROFS, rw
 * releases, both via `mount -o remount,{ro,rw},bind`.
 */

export type GateProbe = {
  supported: boolean
  reason: string
}

export type ExecFn = (
  command: string,
  args: string[]
) => Promise<{ stdout: string; stderr: string }>

const realExec: ExecFn = async (command, args) => {
  const run = promisify(execFile)
  return run(command, args)
}

export async function probeGatedWorkspace(
  platform: NodeJS.Platform = process.platform,
  exec: ExecFn = realExec
): Promise<GateProbe> {
  if (platform !== 'linux')
    return {
      supported: false,
      reason: `gated workspace is Linux-only (this host: ${platform})`,
    }
  try {
    await exec('unshare', ['--mount', '--propagation', 'private', 'true'])
  } catch {
    return {
      supported: false,
      reason:
        'mount namespaces unavailable (need unshare + CAP_SYS_ADMIN or a user namespace)',
    }
  }
  try {
    await exec('mount', ['--version'])
  } catch {
    return { supported: false, reason: 'mount(8) not found' }
  }
  return { supported: true, reason: 'mount namespaces + mount(8) available' }
}

export type GatedWorkspaceOptions = {
  /** Repo source (host-visible path). */
  source: string
  /** Private mountpoint the harness sees. Must already exist. */
  mountpoint: string
  exec?: ExecFn
}

export class GatedWorkspace {
  private readonly source: string
  private readonly mountpoint: string
  private readonly exec: ExecFn
  private prepared = false
  private admitted = false
  private pending: Promise<void> = Promise.resolve()

  constructor(options: GatedWorkspaceOptions) {
    this.source = options.source
    this.mountpoint = options.mountpoint
    this.exec = options.exec ?? realExec
  }

  get isPrepared(): boolean {
    return this.prepared
  }

  /** Current gate position (last successful flip). */
  get isAdmitted(): boolean {
    return this.admitted
  }

  /**
   * Bind-mount source at mountpoint (private) and start read-only.
   * The caller must already be inside the private mount namespace.
   */
  async prepare(): Promise<void> {
    await this.exec('mount', ['--bind', this.source, this.mountpoint])
    await this.exec('mount', ['-o', 'remount,ro,bind,private', this.mountpoint])
    this.prepared = true
    this.admitted = false
  }

  /**
   * Flip the gate. Serialized: concurrent admission flaps apply in
   * order, and the last flip wins.
   */
  setAdmitted(admitted: boolean): Promise<void> {
    // Swallow prior rejections in the CHAIN so one failed flip never
    // poisons later flips; the returned promise still rejects for this
    // caller.
    this.pending = this.pending.catch(() => {}).then(() => this.flip(admitted))
    return this.pending
  }

  private async flip(admitted: boolean): Promise<void> {
    if (!this.prepared) throw new Error('gated workspace used before prepare()')
    if (admitted === this.admitted) return
    await this.exec('mount', [
      '-o',
      admitted ? 'remount,rw,bind' : 'remount,ro,bind',
      this.mountpoint,
    ])
    this.admitted = admitted
  }

  async cleanup(): Promise<void> {
    if (!this.prepared) return
    await this.exec('umount', [this.mountpoint])
    this.prepared = false
    this.admitted = false
  }
}
