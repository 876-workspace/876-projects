import { AGENT_TYPES } from '@876/projects/agent-types'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { writeInstalls } from './daemon/test-installs.js'
import { envFileDir } from './runtimes/env-files.js'
import {
  buildNativeWorkerCommand,
  NativeWorkerAccessError,
} from './native-worker-command.js'

async function build(
  access: 'standard' | 'trusted' | undefined,
  chosen?: 'standard' | 'trusted'
) {
  const homeDir = await mkdtemp(join(tmpdir(), '876-native-worker-'))
  try {
    await writeInstalls(homeDir, {
      profiles: {
        codex: {
          harness: 'codex',
          account: 'work',
          configDir: '/codex-work',
          ...(access ? { access } : {}),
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
      type: AGENT_TYPES.implementer,
      parentExecutionId: 'parent',
      taskId: 'task',
      target: { account: 'work', model: 'gpt-test', effort: 'high' },
      ...(chosen ? { access: chosen } : {}),
      onWarning: (warning) => warnings.push(warning),
    })
    const promptDir = envFileDir(homeDir)
    const [promptFile] = await readdir(promptDir)
    return {
      command,
      warnings,
      prompt: await readFile(join(promptDir, promptFile!), 'utf8'),
    }
  } finally {
    await rm(homeDir, { recursive: true, force: true })
  }
}

describe('native worker command access', () => {
  it('builds a worker command from the requested account and model with the install’s standard access', async () => {
    const { command, warnings, prompt } = await build('standard')
    expect(command).toContain('CODEX_HOME=/codex-work')
    expect(command).toContain('--model gpt-test')
    expect(command).toContain('model_reasoning_effort="high"')
    expect(command).not.toContain('--dangerously-bypass-approvals-and-sandbox')
    expect(command).toContain('-u IS_SANDBOX')
    expect(command).not.toContain('You are a delegated worker')
    expect(prompt).toContain('You are a delegated worker')
    expect(warnings).toEqual([expect.stringContaining('using standard access')])
  })

  it('keeps the install’s trusted access', async () => {
    const { command, warnings } = await build('trusted')
    expect(command).toContain('--dangerously-bypass-approvals-and-sandbox')
    expect(warnings).toEqual([
      expect.stringContaining('using trusted access from the route'),
    ])
  })

  it('launches with standard access when the caller chose it', async () => {
    const { command, warnings } = await build(undefined, 'standard')
    expect(command).not.toContain('--dangerously-bypass-approvals-and-sandbox')
    expect(warnings).toEqual([expect.stringContaining('as requested with --access')])
  })

  it('fails instead of lowering access when the install sets none', async () => {
    const error = await build(undefined).catch((caught) => caught)
    expect(error).toBeInstanceOf(NativeWorkerAccessError)
    expect(error.message).toContain('--access standard')
  })
})
