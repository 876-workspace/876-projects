import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  installService,
  launchdPlistPath,
  systemdUnitPath,
  uninstallService,
  type ServiceRunner,
} from './service.js'

let home: string
let calls: string[]
const runner: ServiceRunner = async (file, args) => {
  calls.push([file, ...args].join(' '))
}
beforeEach(async () => {
  home = await mkdtemp(`${tmpdir()}/876-service-`)
  calls = []
})
afterEach(() => rm(home, { recursive: true, force: true }))

const input = () => ({
  homeDir: home,
  node: '/usr/bin/node',
  daemonEntry: '/opt/eight76/daemon.js',
  path: '/usr/bin:/bin',
  uid: 501,
  username: 'alice',
  runner,
})

describe('daemon service', () => {
  it('writes a systemd user unit that always restarts, leaves workers running, drops session variables, and enables linger', async () => {
    const file = await installService({ ...input(), platform: 'linux' })
    expect(file).toBe(systemdUnitPath(home))
    const unit = await readFile(file, 'utf8')
    expect(unit).toContain('ExecStart=/usr/bin/node /opt/eight76/daemon.js')
    expect(unit).toContain('Restart=always')
    expect(unit).toContain('KillMode=process')
    expect(unit).toMatch(/UnsetEnvironment=.*CLAUDE_CONFIG_DIR/)
    expect(unit).toMatch(/UnsetEnvironment=.*PROJECTS_OFFLINE_EXECUTION_ID/)
    expect(unit).toMatch(/UnsetEnvironment=.*CLAUDE_SESSION_ID/)
    expect(unit).toMatch(/UnsetEnvironment=.*CLAUDE_ENV_FILE/)
    expect(unit).toMatch(/UnsetEnvironment=.*CLAUDE_CODE_OAUTH_TOKEN/)
    expect(unit).toMatch(/UnsetEnvironment=.*CLAUDE_CODE_ENTRYPOINT/)
    expect(unit).toMatch(/UnsetEnvironment=.*CLAUDE_CODE_SESSION_ID/)
    expect(unit).toMatch(/#.*CLAUDE_CODE_\*.*PROJECTS_WORKER_\*/)
    const unsetLine = unit
      .split('\n')
      .find((line) => line.startsWith('UnsetEnvironment='))
    expect(unsetLine).toBeDefined()
    for (const kept of [
      'CLAUDE_CODE_USE_VERTEX',
      'CLAUDE_CODE_USE_BEDROCK',
      'CLAUDE_CODE_USE_FOUNDRY',
      'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC',
      'CLAUDE_CODE_GIT_BASH_PATH',
    ]) {
      expect(unsetLine).not.toContain(kept)
    }
    expect(calls).toEqual([
      'systemctl --user daemon-reload',
      'systemctl --user enable --now eight76-daemon.service',
      'loginctl enable-linger alice',
    ])
  })

  it('still succeeds when loginctl enable-linger is unavailable', async () => {
    const flakyRunner: ServiceRunner = async (file, args) => {
      calls.push([file, ...args].join(' '))
      if (file === 'loginctl')
        throw new Error('System has not been booted with systemd')
    }
    const file = await installService({
      ...input(),
      platform: 'linux',
      runner: flakyRunner,
    })
    expect(file).toBe(systemdUnitPath(home))
    expect(calls).toEqual([
      'systemctl --user daemon-reload',
      'systemctl --user enable --now eight76-daemon.service',
      'loginctl enable-linger alice',
    ])
  })

  it('writes a launchd plist on macOS', async () => {
    const file = await installService({ ...input(), platform: 'darwin' })
    expect(file).toBe(launchdPlistPath(home))
    expect(await readFile(file, 'utf8')).toContain(
      '<string>/opt/eight76/daemon.js</string>'
    )
    expect(calls).toEqual([`launchctl bootstrap gui/501 ${file}`])
  })

  it('removes the unit again', async () => {
    const file = await installService({ ...input(), platform: 'linux' })
    calls = []
    await uninstallService({ ...input(), platform: 'linux' })
    await expect(stat(file)).rejects.toThrow()
    expect(calls[0]).toBe(
      'systemctl --user disable --now eight76-daemon.service'
    )
  })
})
