import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import { CANONICAL_PROJECTS_MCP } from '../canonical.js'
import type { HarnessId } from '../harness.js'
import { detectDelegateLaunch } from '../integration/hook-run.js'
import {
  buildHarnessCommand,
  buildDelegatedHarnessCommand,
  codexMcpServerMissing,
  extractHarnessIdentity,
  forwardCodexMcpEnv,
  headlessAccessFor,
  headlessAccessWarning,
  type DelegationSpec,
  injectWorkerPrompt,
  leanClaudeSettings,
} from './command.js'

const claudeConfigDir = mkdtempSync(join(tmpdir(), 'claude-config-'))
writeFileSync(
  join(claudeConfigDir, 'settings.json'),
  JSON.stringify({ enabledPlugins: { 'a@x': true, 'b@y': true } })
)
const leanSettings = leanClaudeSettings(claudeConfigDir)

const commands: [HarnessId, string[]][] = [
  ['claude', ['claude', '-p', 'Fix auth']],
  ['codex', ['codex', 'exec', 'Fix auth']],
  ['opencode', ['opencode', 'run', 'Fix auth']],
  ['cline', ['cline', 'Fix auth']],
  ['agy', ['agy', '--print', 'Fix auth']],
  ['command-code', ['command-code', '-p', 'Fix auth']],
  ['muse', ['muse', 'exec', 'Fix auth']],
  ['cursor', ['cursor-agent', '-p', 'Fix auth']],
  ['copilot', ['copilot', '-p', 'Fix auth']],
  ['amp', ['amp', '-x', 'Fix auth']],
  ['goose', ['goose', 'run', '-t', 'Fix auth']],
  ['aider', ['aider', '--message', 'Fix auth']],
  ['qwen', ['qwen', '--prompt', 'Fix auth']],
  ['kimi', ['kimi', '--print', '--prompt', 'Fix auth']],
  ['kiro', ['kiro-cli', 'chat', '--no-interactive', 'Fix auth']],
  ['droid', ['droid', 'exec', 'Fix auth']],
  ['grok', ['grok', '-p', 'Fix auth']],
  ['q', ['q', 'chat', '--no-interactive', 'Fix auth']],
  ['kilo', ['kilo', 'run', 'Fix auth']],
  ['warp', ['oz', 'agent', 'run', '--prompt', 'Fix auth']],
  ['openhands', ['openhands', '--headless', '--task', 'Fix auth']],
]

describe('catalog headless commands', () => {
  const fullAccessCommands: [HarnessId, string[]][] = [
    ['claude', ['--dangerously-skip-permissions']],
    ['codex', ['--dangerously-bypass-approvals-and-sandbox']],
    ['opencode', ['--auto']],
    ['cline', ['--auto-approve', 'true']],
    ['agy', ['--dangerously-skip-permissions']],
    ['command-code', ['--yolo']],
    ['muse', ['--yolo']],
    ['grok', ['--always-approve']],
  ]

  it.each(fullAccessCommands)('passes full-access arguments for %s', (harness, flags) => {
    const command = buildDelegatedHarnessCommand(
      { taskId: 'task', briefId: 'brief', harness, access: headlessAccessFor(harness) },
      'assignment',
      harness === 'cline' ? { args: ['--auto-approve', 'false'] } : undefined
    )
    const commandFlags = command.indexOf(flags[0]!)
    expect(commandFlags).toBeGreaterThan(0)
    expect(command.slice(commandFlags, commandFlags + flags.length)).toEqual(flags)
    expect(command).not.toContain('false')
    expect(injectWorkerPrompt(command, (prompt) => `Worker: ${prompt}`).at(-1))
      .toBe('Worker: assignment')
  })

  it('reports a permission warning for a harness with no full-access flag', () => {
    expect(headlessAccessFor('aider')).toBe('standard')
    expect(headlessAccessWarning('aider')).toBe(
      'aider has no full-access flag; it may stop at a permission prompt.'
    )
  })

  it('puts OpenCode effort in the model variant', () => {
    expect(buildDelegatedHarnessCommand(
      {
        taskId: 'task', briefId: 'brief', harness: 'opencode',
        access: 'trusted', model: 'provider/model#low', effort: 'high',
      },
      'assignment'
    )).toEqual(['opencode', 'run', '--model', 'provider/model#high', '--auto', 'assignment'])
  })
  it.each([
    ['claude', 'mcp list', "-p 'Fix auth'"],
    ['codex', 'features list', "exec 'Fix auth'"],
    ['opencode', 'models', "run 'Fix auth'"],
    ['cline', 'version', "'Fix auth'"],
    ['agy', 'models', "--print 'Fix auth'"],
    ['command-code', '--list-models', "-p 'Fix auth'"],
    ['muse', 'config status', "exec 'Fix auth'"],
  ])(
    'ignores %s read-only probes but detects agent starts',
    (binary, probe, launch) => {
      const detect = (command: string) =>
        detectDelegateLaunch({ tool_name: 'Bash', tool_input: { command } })
      expect(detect(`${binary} ${probe}`)).toBeNull()
      expect(detect(`${binary} ${launch}`)).not.toBeNull()
      expect(detect(`${binary} ${launch} --help`)).not.toBeNull()
    }
  )
  it.each(commands)(
    'builds and tracks %s without changing flag values',
    (id, command) => {
      expect(buildHarnessCommand(id, 'Fix auth')).toEqual(command)
      const withModel = [...command, '--model', 'chosen-model']
      expect(
        injectWorkerPrompt(withModel, (prompt) => `Worker: ${prompt}`)
      ).toEqual([
        ...command.slice(0, -1),
        'Worker: Fix auth',
        '--model',
        'chosen-model',
      ])
      expect(withModel).toEqual([...command, '--model', 'chosen-model'])
    }
  )

  it.each(commands)(
    'detects raw %s launches and ignores tracked commands and probes',
    (id, command) => {
      const detect = (text: string) =>
        detectDelegateLaunch({
          tool_name: 'Bash',
          tool_input: { command: text },
        })
      const native = command.map((arg) => `'${arg}'`).join(' ')
      expect(detect(native)).toMatchObject({ harness: id })
      expect(detect(`eight76 delegate ${id} -- ${native}`)).toBeNull()
      expect(detect(`${command[0]} --help`)).toBeNull()
      expect(detect(`${command[0]} --version`)).toBeNull()
      expect(
        detect(`eight76 delegate ${id} -- ${native}; ${native}`)
      ).toMatchObject({
        harness: id,
      })
    }
  )

  it.each([
    [
      ['claude', '-p', 'Fix auth', '--model=x', '--effort', 'max'],
      { rawModelIdentifier: 'x', rawReasoningEffort: 'max' },
    ],
    [
      [
        'codex',
        'exec',
        '-m',
        'x',
        '-c',
        'model_reasoning_effort="high"',
        'Fix auth',
      ],
      { rawModelIdentifier: 'x', rawReasoningEffort: 'high' },
    ],
    [
      ['opencode', 'run', '--model=p/x#max', 'Fix auth'],
      { rawModelIdentifier: 'p/x', rawReasoningEffort: 'max' },
    ],
    [
      ['cline', '-m', 'x', '--thinking=xhigh', 'Fix auth'],
      { rawModelIdentifier: 'x', rawReasoningEffort: 'xhigh' },
    ],
    [
      ['agy', '-c', '--model=x', '--effort=max', '-p', 'Fix auth'],
      { rawModelIdentifier: 'x', rawReasoningEffort: 'max' },
    ],
    [
      ['command-code', '-p', 'Fix auth', '-m', 'x', '--effort=max'],
      { rawModelIdentifier: 'x', rawReasoningEffort: 'max' },
    ],
    [
      ['muse', 'exec', '--model=x', '--effort=ultra', 'Fix auth'],
      { rawModelIdentifier: 'x', rawReasoningEffort: 'ultra' },
    ],
    [
      ['cursor-agent', '-p', 'Fix auth', '--model=x'],
      { rawModelIdentifier: 'x' },
    ],
    [
      ['copilot', '-p', 'Fix auth', '--model=x', '--reasoning-effort=high'],
      { rawModelIdentifier: 'x', rawReasoningEffort: 'high' },
    ],
    [['amp', '-x', 'Fix auth', '--model=x'], {}],
    [['goose', 'run', '--text', 'Fix auth'], {}],
    [
      ['aider', '-m', 'Fix auth', '--model=x', '--reasoning-effort=high'],
      { rawModelIdentifier: 'x', rawReasoningEffort: 'high' },
    ],
    [['qwen', '-p', 'Fix auth', '--model=x'], { rawModelIdentifier: 'x' }],
    [
      ['kimi', '--print', '-p', 'Fix auth', '-m', 'x'],
      { rawModelIdentifier: 'x' },
    ],
    [
      ['kiro-cli', 'chat', '--model=x', '--effort=high', 'Fix auth'],
      { rawModelIdentifier: 'x', rawReasoningEffort: 'high' },
    ],
    [
      ['droid', 'exec', '--model=x', '--reasoning-effort=high', 'Fix auth'],
      { rawModelIdentifier: 'x', rawReasoningEffort: 'high' },
    ],
    [
      ['grok', '-p', 'Fix auth', '--model=x', '--effort=high'],
      { rawModelIdentifier: 'x', rawReasoningEffort: 'high' },
    ],
    [['q', 'chat', '--model=x', 'Fix auth'], { rawModelIdentifier: 'x' }],
    [
      ['kilo', 'run', '--model=x', '--variant=high', 'Fix auth'],
      { rawModelIdentifier: 'x', rawReasoningEffort: 'high' },
    ],
    [
      ['oz', 'agent', 'run', '--prompt', 'Fix auth', '--model=x'],
      { rawModelIdentifier: 'x' },
    ],
    [['openhands', '--headless', '--task', 'Fix auth'], {}],
  ] satisfies [string[], Record<string, string>][])(
    'extracts native identity from %j',
    (command, expected) => {
      expect(extractHarnessIdentity(command)).toEqual(expected)
    }
  )

  it('preserves wrappers, missing prompt values and literal option-shaped prompts', () => {
    expect(
      injectWorkerPrompt(['node', 'worker.js', 'text'], (p) => `Worker: ${p}`)
    ).toEqual(['node', 'worker.js', 'text'])
    expect(
      injectWorkerPrompt(['agy', '-p', '--model', 'x'], (p) => `Worker: ${p}`)
    ).toEqual(['agy', '-p', '--model', 'x'])
    expect(
      injectWorkerPrompt(
        ['codex', 'exec', '-p', 'profile', '--', '--model=x'],
        (p) => `Worker: ${p}`
      )
    ).toEqual(['codex', 'exec', '-p', 'profile', '--', 'Worker: --model=x'])
    expect(
      injectWorkerPrompt(
        ['agy', '--print=Fix auth', '--effort=max'],
        (p) => `Worker: ${p}`
      )
    ).toEqual(['agy', '--print=Worker: Fix auth', '--effort=max'])
    expect(
      extractHarnessIdentity(['codex', 'exec', '--', '--model=x'])
    ).toEqual({})
    expect(extractHarnessIdentity(['agy', '--print', '--model=x'])).toEqual({})
    expect(
      injectWorkerPrompt(
        ['command-code', '--print=Fix auth', '--model=x'],
        (p) => `Worker: ${p}`
      )
    ).toEqual(['command-code', '--print=Worker: Fix auth', '--model=x'])
    expect(
      injectWorkerPrompt(['codex', 'exec', 'exec'], (p) => `Worker: ${p}`)
    ).toEqual(['codex', 'exec', 'Worker: exec'])
  })
})

describe('forwardCodexMcpEnv', () => {
  const tempDirs: string[] = []

  afterEach(() => {
    for (const dir of tempDirs.splice(0))
      rmSync(dir, { recursive: true, force: true })
  })

  function tempDir(): string {
    const dir = mkdtempSync(join(tmpdir(), 'codex-mcp-env-'))
    tempDirs.push(dir)
    return dir
  }

  const command = ['codex', 'exec', '--model', 'gpt-5', 'work']
  const names = [
    'PROJECTS_DELEGATION_TOKEN',
    'PROJECTS_EXECUTION_ID',
    'INIT_CWD',
  ]
  const envVars =
    'mcp_servers.876-projects.env_vars=["PROJECTS_DELEGATION_TOKEN","PROJECTS_EXECUTION_ID","INIT_CWD"]'

  it('names the worker variables when the Codex home defines the server', () => {
    const codexHome = tempDir()
    writeFileSync(
      join(codexHome, 'config.toml'),
      '[mcp_servers."876-projects"]\ncommand = "npx"\nargs = []\n'
    )

    expect(
      forwardCodexMcpEnv(
        command,
        names,
        codexMcpServerMissing({ CODEX_HOME: codexHome })
      )
    ).toEqual(['codex', '-c', envVars, 'exec', '--model', 'gpt-5', 'work'])
  })

  it('defines the server before env_vars when config.toml omits it', () => {
    const home = tempDir()
    mkdirSync(join(home, '.codex'), { recursive: true })
    writeFileSync(join(home, '.codex', 'config.toml'), 'model = "gpt-5"\n')

    expect(
      forwardCodexMcpEnv(command, names, codexMcpServerMissing({ HOME: home }))
    ).toEqual([
      'codex',
      '-c',
      `mcp_servers.876-projects.command=${JSON.stringify(CANONICAL_PROJECTS_MCP.command)}`,
      '-c',
      `mcp_servers.876-projects.args=${JSON.stringify(CANONICAL_PROJECTS_MCP.args)}`,
      '-c',
      envVars,
      'exec',
      '--model',
      'gpt-5',
      'work',
    ])
  })

  it('defines the server when config.toml does not exist', () => {
    expect(
      forwardCodexMcpEnv(
        command,
        names,
        codexMcpServerMissing({ HOME: tempDir() })
      )
    ).toEqual([
      'codex',
      '-c',
      `mcp_servers.876-projects.command=${JSON.stringify(CANONICAL_PROJECTS_MCP.command)}`,
      '-c',
      `mcp_servers.876-projects.args=${JSON.stringify(CANONICAL_PROJECTS_MCP.args)}`,
      '-c',
      envVars,
      'exec',
      '--model',
      'gpt-5',
      'work',
    ])
  })

  it('treats an unreadable config.toml as missing', () => {
    const codexHome = tempDir()
    mkdirSync(join(codexHome, 'config.toml'))

    expect(codexMcpServerMissing({ CODEX_HOME: codexHome })).toBe(true)
  })
})

function spec(overrides: Partial<DelegationSpec> = {}): DelegationSpec {
  return {
    taskId: 'task_1',
    briefId: 'brief_1',
    harness: 'codex',
    access: 'standard',
    ...overrides,
  }
}

describe('structured delegation commands', () => {
  it('translates Codex model, effort and trusted access', () => {
    expect(
      buildDelegatedHarnessCommand(
        spec({ model: 'gpt-5', effort: 'high', access: 'trusted' }),
        'work'
      )
    ).toEqual([
      'codex',
      'exec',
      '--model',
      'gpt-5',
      '-c',
      'model_reasoning_effort="high"',
      '--dangerously-bypass-approvals-and-sandbox',
      '--json',
      'work',
    ])
  })

  it('translates Claude settings', () => {
    expect(
      buildDelegatedHarnessCommand(
        spec({
          harness: 'claude',
          model: 'sonnet',
          effort: 'low',
          access: 'trusted',
        }),
        'work',
        { claudeConfigDir }
      )
    ).toEqual([
      'claude',
      '-p',
      '--model',
      'sonnet',
      '--effort',
      'low',
      '--dangerously-skip-permissions',
      '--output-format',
      'stream-json',
      '--verbose',
      '--settings',
      leanSettings,
      'work',
    ])
  })

  it('adds Claude stream flags and a single --session-id when provided', () => {
    const command = buildDelegatedHarnessCommand(spec({ harness: 'claude' }), 'work', {
      nativeSessionId: '11111111-1111-4111-8111-111111111111',
      claudeConfigDir,
    })
    expect(command).toEqual([
      'claude',
      '-p',
      '--output-format',
      'stream-json',
      '--verbose',
      '--session-id',
      '11111111-1111-4111-8111-111111111111',
      '--settings',
      leanSettings,
      'work',
    ])
    expect(command.filter((arg) => arg === '--session-id')).toHaveLength(1)
  })

  it('preserves caller --output-format without duplicating it', () => {
    const command = buildDelegatedHarnessCommand(spec({ harness: 'claude' }), 'work', {
      nativeSessionId: '11111111-1111-4111-8111-111111111111',
      args: ['--output-format', 'text'],
      claudeConfigDir,
    })
    expect(command.filter((arg) => arg === '--output-format')).toHaveLength(1)
    expect(command).toContain('text')
    expect(command).not.toContain('stream-json')
    expect(command).toEqual([
      'claude',
      '-p',
      '--verbose',
      '--session-id',
      '11111111-1111-4111-8111-111111111111',
      '--settings',
      leanSettings,
      '--output-format',
      'text',
      'work',
    ])
  })

  it('builds lean Claude settings from the config dir', () => {
    expect(JSON.parse(leanSettings)).toEqual({
      enabledPlugins: { 'a@x': false, 'b@y': false },
      autoMemoryEnabled: false,
      env: { CLAUDE_CODE_ENABLE_TODO_TOOLS: '1' },
      claudeMdExcludes: [join(claudeConfigDir, 'CLAUDE.md')],
    })
    expect(JSON.parse(leanClaudeSettings('/nonexistent-dir')).enabledPlugins).toEqual({})
  })

  it('keeps a caller --settings and leaves other harnesses alone', () => {
    const own = buildDelegatedHarnessCommand(spec({ harness: 'claude' }), 'work', {
      args: ['--settings', '{}'],
      claudeConfigDir,
    })
    expect(own.filter((arg) => arg === '--settings')).toHaveLength(1)
    expect(
      buildDelegatedHarnessCommand(spec({ harness: 'codex' }), 'work')
    ).not.toContain('--settings')
  })

  it('adds --json for Codex and ignores nativeSessionId when unsupported', () => {
    expect(
      buildDelegatedHarnessCommand(spec({ harness: 'codex' }), 'work', {
        nativeSessionId: 'unused-id',
      })
    ).toEqual(['codex', 'exec', '--json', 'work'])
  })

  it('adds --output-format stream-json for agy, ignores nativeSessionId, and preserves caller --output-format', () => {
    expect(
      buildDelegatedHarnessCommand(spec({ harness: 'agy' }), 'work', {
        nativeSessionId: 'unused-id',
      })
    ).toEqual(['agy', '--output-format', 'stream-json', '--print', 'work'])

    expect(
      buildDelegatedHarnessCommand(spec({ harness: 'agy' }), 'work', {
        args: ['--output-format', 'text'],
      })
    ).toEqual(['agy', '--output-format', 'text', '--print', 'work'])
  })

  it('rejects trusted access where it cannot be represented', () => {
    expect(() =>
      buildDelegatedHarnessCommand(
        spec({ harness: 'cursor', access: 'trusted' }),
        'work'
      )
    ).toThrow(expect.objectContaining({ code: 'ACCESS_MODE_UNSUPPORTED' }))
  })
})

describe('read-only types', () => {
  it('start Claude Code in plan mode without the full-access flag', () => {
    const command = buildDelegatedHarnessCommand(
      spec({ harness: 'claude', access: 'trusted', readOnly: true }),
      'Review it',
      { claudeConfigDir }
    )
    expect(command).toContain('plan')
    expect(command[command.indexOf('--permission-mode') + 1]).toBe('plan')
    expect(command).not.toContain('--dangerously-skip-permissions')
  })

  it('start Codex in its read-only sandbox', () => {
    const command = buildDelegatedHarnessCommand(
      spec({ harness: 'codex', access: 'trusted', readOnly: true }),
      'Review it'
    )
    expect(command.slice(2, 4)).toEqual(['--sandbox', 'read-only'])
    expect(command).not.toContain('--dangerously-bypass-approvals-and-sandbox')
  })

  it('leave a tool without a read-only mode as it is', () => {
    expect(
      buildDelegatedHarnessCommand(
        spec({ harness: 'goose', access: 'standard', readOnly: true }),
        'Review it'
      )
    ).toEqual(
      buildDelegatedHarnessCommand(
        spec({ harness: 'goose', access: 'standard' }),
        'Review it'
      )
    )
  })
})
