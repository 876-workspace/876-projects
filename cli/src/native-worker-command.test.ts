import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { writeAccountsConfig } from './daemon/accounts.js'
import { buildNativeWorkerCommand } from './native-worker-command.js'

it('builds a worker command from the requested account and model', async () => {
  const homeDir = await mkdtemp(join(tmpdir(), '876-native-worker-'))
  try {
    await writeAccountsConfig(homeDir, {
      accounts: {},
      instances: {
        codex: {
          id: 'codex',
          harness: 'codex',
          accountKey: 'work',
          configDir: '/codex-work',
        },
      },
    })
    const warnings: string[] = []
    const command = await buildNativeWorkerCommand({
      env: { homeDir, pathDirs: [], platform: 'linux', pathSeparator: ':' },
      brief: {
        id: 'brief-1',
        key: 'work',
        title: 'Work',
        objective: null,
        scopePaths: [],
        forbiddenPaths: [],
      },
      cwd: '/repo',
      parentExecutionId: 'parent',
      taskId: 'task',
      target: {
        account: 'work',
        model: 'gpt-test',
        effort: 'high',
      },
      onWarning: (warning) => warnings.push(warning),
    })
    expect(command).toContain('CODEX_HOME=/codex-work')
    expect(command).toContain('--model gpt-test')
    expect(command).toContain('model_reasoning_effort="high"')
    expect(command).not.toContain('--dangerously-bypass-approvals-and-sandbox')
    expect(command).toContain('-u IS_SANDBOX')
    expect(warnings).toEqual([expect.stringContaining('using standard access')])
  } finally {
    await rm(homeDir, { recursive: true, force: true })
  }
})
