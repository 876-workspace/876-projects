import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { claudeTelemetry } from './claude-telemetry.js'

const TOKEN = 'pjrt_secret'

let home: string
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'telemetry-'))
})
afterEach(() => rm(home, { recursive: true, force: true }))

function setup(options: { tracking?: boolean; acceptsLogs?: boolean } = {}) {
  const logs: string[] = []
  const launch = {
    mintObserverCredential: vi.fn(async () => ({
      data: {
        id: 'rtcred_1',
        token: TOKEN,
        expiresAt: 1,
        acceptsLogs: options.acceptsLogs ?? true,
      } as { id: string; token: string; expiresAt: number } | null,
      error: null as string | null,
    })),
    revokeObserverCredential: vi.fn(async () => ({}) as never),
    runtimeOtlpEndpoint: () => 'https://projects.example/runtime/otlp',
  }
  const start = (env: Record<string, string> = {}) =>
    claudeTelemetry({
      env: { HOME: home, ...env },
      launch: launch as never,
      trackingEnabled: async () => options.tracking ?? true,
      registerObserver: async () => ({ id: 'rtobs_1' }),
      log: (message) => logs.push(message),
    })
  return { launch, logs, start }
}

describe('claudeTelemetry', () => {
  it('sends only request events, without content, to Projects', async () => {
    const s = setup()
    const telemetry = await s.start()
    expect(telemetry?.credentialId).toBe('rtcred_1')
    expect(telemetry?.env).toMatchObject({
      CLAUDE_CODE_ENABLE_TELEMETRY: '1',
      OTEL_LOGS_EXPORTER: 'otlp',
      OTEL_METRICS_EXPORTER: 'none',
      OTEL_EXPORTER_OTLP_LOGS_PROTOCOL: 'http/protobuf',
      OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: 'https://projects.example/runtime/otlp',
      OTEL_EXPORTER_OTLP_LOGS_HEADERS: `Authorization=Bearer ${TOKEN},x-876-otlp-signal=logs`,
      OTEL_LOG_USER_PROMPTS: '0',
      OTEL_LOG_ASSISTANT_RESPONSES: '0',
      OTEL_LOG_TOOL_DETAILS: '0',
      OTEL_LOG_TOOL_CONTENT: '0',
      OTEL_LOG_RAW_API_BODIES: '0',
    })
    expect(s.logs).toEqual([])
  })

  it('leaves the telemetry of the person alone', async () => {
    const s = setup()
    const setups: Record<string, string>[] = [
      { CLAUDE_CODE_ENABLE_TELEMETRY: '0' },
      { OTEL_TRACES_EXPORTER: 'console' },
      { OTEL_EXPORTER_OTLP_ENDPOINT: 'http://localhost:4318' },
    ]
    for (const env of setups) expect(await s.start(env)).toBeNull()

    const work = join(home, 'work')
    await mkdir(work)
    await writeFile(
      join(work, 'settings.json'),
      JSON.stringify({ env: { OTEL_METRICS_EXPORTER: 'otlp' } })
    )
    expect(await s.start({ CLAUDE_CONFIG_DIR: work })).toBeNull()
    expect(s.logs).toEqual(
      Array(setups.length + 1).fill(
        'request telemetry is off: Claude telemetry already configured'
      )
    )
    expect(s.launch.mintObserverCredential).not.toHaveBeenCalled()
    // Settings without telemetry do not count.
    await writeFile(
      join(work, 'settings.json'),
      JSON.stringify({ env: { FOO: '1' } })
    )
    expect(await s.start({ CLAUDE_CONFIG_DIR: work })).not.toBeNull()
  })

  it('stays off without tracking, a credential or an API that reads events', async () => {
    const disabled = setup({ tracking: false })
    expect(await disabled.start()).toBeNull()
    expect(disabled.logs).toEqual([])

    const refused = setup()
    refused.launch.mintObserverCredential.mockResolvedValueOnce({
      data: null,
      error: 'projects/refused',
    })
    expect(await refused.start()).toBeNull()

    const broken = setup()
    broken.launch.mintObserverCredential.mockRejectedValueOnce(
      new Error(`failed with ${TOKEN}`)
    )
    expect(await broken.start()).toBeNull()

    const old = setup({ acceptsLogs: false })
    expect(await old.start()).toBeNull()
    expect(old.launch.revokeObserverCredential).toHaveBeenCalledWith('rtcred_1')
    for (const { logs } of [refused, broken, old]) {
      expect(logs).toHaveLength(1)
      expect(logs[0]).not.toContain(TOKEN)
    }
  })
})
