import { describe, expect, it, vi } from 'vitest'

import {
  TESTED_T3_VERSIONS,
  createT3VersionGuard,
  normalizeT3Version,
  parseT3EnvironmentList,
  parseT3Status,
  probeT3,
} from './t3-probe.js'

describe('t3-probe', () => {
  it('returns empty probe values cleanly when t3 binary is absent', async () => {
    const enoent = Object.assign(new Error('spawn t3 ENOENT'), {
      code: 'ENOENT',
    })
    const exec = vi.fn().mockRejectedValue(enoent)
    await expect(probeT3(exec)).resolves.toEqual({
      t3EnvironmentId: null,
      t3Version: null,
      t3LinkedEnvironments: [],
    })
    expect(exec).toHaveBeenCalledTimes(1)

    const failed = vi.fn().mockRejectedValue(new Error('t3 crashed'))
    await expect(probeT3(failed)).resolves.toEqual({
      t3EnvironmentId: null,
      t3Version: null,
      t3LinkedEnvironments: [],
    })
    expect(failed).toHaveBeenCalledTimes(1)
  })

  it('parses JSON and text t3 status output without throwing', () => {
    expect(
      parseT3Status(
        JSON.stringify({ environmentId: 'env_json', version: '0.1.6' })
      )
    ).toEqual({
      environmentId: 'env_json',
      version: '0.1.6',
    })

    expect(
      parseT3Status(
        [
          'T3 Code CLI',
          'Version: 0.1.6',
          'Environment ID: env_text_42',
          'Status: online',
        ].join('\n')
      )
    ).toEqual({
      environmentId: 'env_text_42',
      version: '0.1.6',
    })

    expect(parseT3Status('Environment ID: none\nStatus: offline')).toEqual({
      environmentId: null,
      version: null,
    })
  })

  it('parses JSON, table, and bulleted t3 environment list outputs cleanly', () => {
    expect(
      parseT3EnvironmentList(
        JSON.stringify({
          environments: [
            {
              id: 'env_a',
              label: 'Laptop',
              url: 'http://127.0.0.1:3773',
              connected: true,
            },
            {
              id: 'env_a',
              label: 'Duplicate',
            },
          ],
        })
      )
    ).toEqual([
      {
        id: 'env_a',
        label: 'Laptop',
        url: 'http://127.0.0.1:3773',
        status: 'connected',
      },
    ])

    expect(
      parseT3EnvironmentList(
        [
          'ID | Name | URL | Status',
          '---|------|-----|-------',
          'env_1 | Build Host | https://t3-one.example | online',
          'env_2 | Secondary | offline',
        ].join('\n')
      )
    ).toEqual([
      {
        id: 'env_1',
        label: 'Build Host',
        url: 'https://t3-one.example',
        status: 'online',
      },
      {
        id: 'env_2',
        label: 'Secondary',
        status: 'offline',
      },
    ])

    expect(
      parseT3EnvironmentList(
        '- env_bullet (Local Mac) http://127.0.0.1:3900 [connected]'
      )
    ).toEqual([
      {
        id: 'env_bullet',
        label: 'Local Mac',
        url: 'http://127.0.0.1:3900',
        status: 'connected',
      },
    ])

    expect(parseT3EnvironmentList('No linked environments.')).toEqual([])
  })

  it('caps parsed linked environments at 50 entries', () => {
    const list = Array.from({ length: 65 }, (_, index) => ({
      id: `env_${index}`,
      status: 'online',
    }))
    expect(parseT3EnvironmentList(JSON.stringify(list))).toHaveLength(50)
  })

  it('collects version, status, and linked environments while tolerating failed subcommands', async () => {
    const exec = vi.fn(async (args: string[]) => {
      if (args[0] === '--version') return 't3 v0.1.6\n'
      if (args[0] === 'status') return 'Environment ID: env_local\n'
      throw new Error('environment list unavailable')
    })
    await expect(probeT3(exec)).resolves.toEqual({
      t3EnvironmentId: 'env_local',
      t3Version: '0.1.6',
      t3LinkedEnvironments: [],
    })
  })

  it('warns once per unknown T3 version and stays silent for tested versions', () => {
    const warn = vi.fn()
    const guard = createT3VersionGuard(warn)
    expect(normalizeT3Version('t3 v0.1.6\nextra')).toBe('0.1.6')
    for (const tested of TESTED_T3_VERSIONS) {
      expect(guard.check(tested)).toBe(tested)
    }
    expect(warn).not.toHaveBeenCalled()

    expect(guard.check('0.2.0-rc.1')).toBe('0.2.0-rc.1')
    expect(guard.check('0.2.0-rc.1')).toBe('0.2.0-rc.1')
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0]?.[0]).toContain('0.2.0-rc.1')

    expect(guard.check('0.3.0')).toBe('0.3.0')
    expect(warn).toHaveBeenCalledTimes(2)
  })
})
