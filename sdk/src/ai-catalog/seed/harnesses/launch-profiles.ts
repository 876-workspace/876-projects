import type { HarnessLaunchProfile } from './launch-profile.js'

const json = (
  path: string,
  key = 'mcpServers'
): HarnessLaunchProfile['mcp'] => ({
  paths: [path],
  format: 'json',
  key,
  entry: 'stdio',
})

function profile<Id extends string>(
  id: Id,
  command: string[],
  prompt: HarnessLaunchProfile['prompt'],
  options: Partial<HarnessLaunchProfile> & Pick<HarnessLaunchProfile, 'source'>
): HarnessLaunchProfile & { id: Id } {
  return {
    binaries: [id],
    command,
    prompt,
    modelFlags: ['--model', '-m'],
    effortFlags: [],
    valueFlags: [],
    configEffortFlags: [],
    fullAccessFlags: [],
    readOnlyFlags: [],
    mcp: null,
    hooks: null,
    tap: { mode: 'process', flags: [] },
    probes: {
      help: ['--help'],
      version: ['--version'],
      readOnly: [['-h'], ['-V']],
    },
    liveCapabilities: {
      activity: 'unverified',
      dynamicTitle: 'unverified',
      todos: 'unverified',
      subAgents: 'unverified',
    },
    verification: 'unverified',
    verifiedAt: null,
    notes:
      'CLI not installed; local flags and MCP/hook integration unverified.',
    ...options,
    id,
  }
}

const positional = { kind: 'positional' } as const
const flag = (...flags: string[]): HarnessLaunchProfile['prompt'] => ({
  kind: 'flag',
  flags,
})
const verified = {
  verification: 'verified',
  verifiedAt: '2026-10-27',
  notes: 'Installed CLI help verified; no model prompt executed.',
} as const

// Help probes and vendor documentation consulted 2026-10-27. Verification
// describes local launch flags, independently of catalog identity confidence.
export const HARNESS_LAUNCH_PROFILES = {
  claude: profile('claude', ['-p'], positional, {
    ...verified,
    fullAccessFlags: ['--dangerously-skip-permissions'],
    readOnlyFlags: ['--permission-mode', 'plan'],
    notes: 'Full-access flag documented by claude --help.',
    tap: {
      mode: 'stream',
      flags: ['--output-format', 'stream-json', '--verbose'],
      sessionIdFlag: '--session-id',
    },
    liveCapabilities: {
      activity: 'supported',
      dynamicTitle: 'supported',
      todos: 'supported',
      subAgents: 'supported',
    },
    probes: {
      help: ['--help'],
      version: ['--version'],
      readOnly: [['-h'], ['-v'], ['mcp', 'list'], ['doctor']],
    },
    source: 'claude --help',
    effortFlags: ['--effort'],
    valueFlags: [
      '--session-id',
      '--output-format',
      '--max-turns',
      '--permission-mode',
      '--settings',
      '--append-system-prompt',
      '--system-prompt',
    ],
    mcp: json('.claude.json'),
    hooks: {
      adapter: 'claude-code',
      path: '.claude/settings.json',
      format: 'nested',
      events: [
        'PreToolUse',
        'UserPromptSubmit',
        'PostModelSwitch',
        'Stop',
        'SessionStart',
        'PreCompact',
        'PostToolUse',
        'PostToolUseFailure',
        'SubagentStart',
        'SubagentStop',
        'SessionEnd',
      ],
    },
  }),
  codex: profile('codex', ['exec'], positional, {
    ...verified,
    fullAccessFlags: ['--dangerously-bypass-approvals-and-sandbox'],
    readOnlyFlags: ['--sandbox', 'read-only'],
    notes: 'Full-access flag documented by codex exec --help.',
    tap: { mode: 'stream', flags: ['--json'] },
    liveCapabilities: {
      activity: 'partial',
      dynamicTitle: 'none',
      todos: 'partial',
      subAgents: 'partial',
    },
    probes: {
      help: ['--help'],
      version: ['--version'],
      models: { args: ['debug', 'models'], parser: 'json' },
      readOnly: [
        ['-h'],
        ['-V'],
        ['exec', '--help'],
        ['debug', 'models'],
        ['mcp', 'list'],
        ['features', 'list'],
        ['doctor'],
      ],
    },
    source: 'codex exec --help',
    configEffortFlags: ['-c', '--config'],
    valueFlags: [
      '--sandbox',
      '-s',
      '--profile',
      '-p',
      '--cd',
      '-C',
      '--output-last-message',
      '-o',
      '--output-schema',
      '--color',
      '--image',
      '-i',
    ],
    mcp: {
      paths: ['.codex/config.toml'],
      format: 'toml',
      key: 'mcp_servers',
      entry: 'stdio',
    },
  }),
  opencode: profile('opencode', ['run'], positional, {
    ...verified,
    fullAccessFlags: ['--auto'],
    notes:
      'opencode run --help documents --auto for permissions without an explicit denial and provider/model#variant for effort.',
    tap: { mode: 'hooks', flags: [] },
    liveCapabilities: {
      activity: 'supported',
      dynamicTitle: 'none',
      todos: 'supported',
      subAgents: 'partial',
    },
    probes: {
      help: ['--help'],
      version: ['--version'],
      models: { args: ['models'], parser: 'lines' },
      readOnly: [['-h'], ['-v'], ['models'], ['mcp', 'list']],
    },
    source: 'opencode run --help',
    valueFlags: [
      '--variant',
      '--agent',
      '--format',
      '--file',
      '-f',
      '--title',
      '--session',
      '-s',
      '--server',
    ],
    mcp: {
      // opencode v2 reads and writes one file; `opencode mcp add --global` targets it.
      paths: ['.config/opencode/opencode.json'],
      format: 'jsonc',
      key: 'mcp',
      keyPath: ['mcp', 'servers'],
      entry: 'opencode',
    },
    hooks: {
      adapter: 'opencode',
      path: '.config/opencode/plugins/eight76.js',
      format: 'plugin',
      events: [
        'session.created',
        'session.deleted',
        'session.idle',
        'session.compacted',
        'todo.updated',
        'chat.message',
        'tool.execute.after',
      ],
    },
  }),
  cline: profile('cline', [], positional, {
    ...verified,
    fullAccessFlags: ['--auto-approve', 'true'],
    notes: 'cline --help documents --auto-approve with a boolean value.',
    liveCapabilities: {
      activity: 'unverified',
      dynamicTitle: 'none',
      todos: 'none',
      subAgents: 'none',
    },
    probes: {
      help: ['--help'],
      version: ['--version'],
      readOnly: [['-h'], ['-V'], ['version']],
    },
    source: 'cline --help',
    effortFlags: ['--thinking'],
    valueFlags: [
      '--cwd',
      '-c',
      '--timeout',
      '-t',
      '--provider',
      '-P',
      '--system',
      '-s',
      '--config',
      '--data-dir',
      '--hooks-dir',
      '--auto-approve',
    ],
    mcp: json('.cline/data/settings/cline_mcp_settings.json'),
  }),
  agy: profile(
    'agy',
    [],
    flag('--print', '-p', '--prompt', '--prompt-interactive', '-i'),
    {
      ...verified,
      tap: { mode: 'stream', flags: ['--output-format', 'stream-json'] },
      probes: {
        help: ['--help'],
        version: ['--version'],
        models: { args: ['models'], parser: 'lines' },
        readOnly: [['-h'], ['models'], ['agent'], ['agents'], ['mcp', 'list']],
      },
      source: 'agy --help; https://antigravity.google/docs/mcp.md',
      fullAccessFlags: ['--dangerously-skip-permissions'],
      notes: 'Full-access flag verified with agy --help.',
      effortFlags: ['--effort'],
      effortInModelId: true,
      modelFlags: ['--model'],
      mcp: json('.gemini/config/mcp_config.json'),
      hooks: {
        adapter: 'agy',
        path: '.gemini/config/hooks.json',
        format: 'flat',
        events: [
          'SessionStart',
          'PreInvocation',
          'PreToolUse',
          'PostToolUse',
          'Stop',
        ],
      },
    }
  ),
  'command-code': profile(
    'command-code',
    ['-p'],
    { kind: 'positional', inlineFlags: ['--print', '-p'] },
    {
      ...verified,
      probes: {
        help: ['--help'],
        version: ['--version'],
        models: { args: ['--list-models'], parser: 'lines' },
        readOnly: [['-h'], ['-v'], ['--list-models'], ['status']],
      },
      source: 'command-code --help; https://commandcode.ai/docs',
      fullAccessFlags: ['--yolo'],
      effortFlags: ['--effort'],
      mcp: json('.commandcode/mcp.json'),
      valueFlags: [
        '--max-turns',
        '--output-format',
        '--permission-mode',
        '--config',
        '--session',
        '--name',
      ],
      notes:
        'Full-access flag verified with command-code --help. Bundled MCP loader verified; hook format not yet integrated.',
    }
  ),
  muse: profile('muse', ['exec'], positional, {
    ...verified,
    probes: {
      help: ['--help'],
      version: ['--version'],
      readOnly: [
        ['-h'],
        ['-V'],
        ['config', 'status'],
        ['skills', 'list'],
        ['usage'],
      ],
    },
    source: 'muse exec --help',
    fullAccessFlags: ['--yolo'],
    modelFlags: ['--model'],
    effortFlags: ['--reasoning-effort', '--effort'],
    valueFlags: [
      '--config',
      '-c',
      '--workspace',
      '--session-id',
      '--max-model-steps',
      '--provider',
      '--preset',
      '--approval-mode',
      '--base-url',
    ],
    mcp: {
      ...json('.config/muse/settings.json')!,
      rootDefaults: { schema_version: 1 },
      forbiddenKeys: ['mcp_servers'],
    },
    notes:
      'Full-access flag verified with muse exec --help. Bundled migrate documentation verified; hook format not yet integrated. New settings require schema_version: 1.',
  }),
  cursor: profile('cursor', ['-p'], positional, {
    binaries: ['cursor-agent', 'agent'],
    liveCapabilities: {
      activity: 'none',
      dynamicTitle: 'none',
      todos: 'unverified',
      subAgents: 'partial',
    },
    source: 'https://cursor.com/docs/cli/headless',
    valueFlags: ['--output-format', '--mode'],
    mcp: json('.cursor/mcp.json'),
    hooks: {
      adapter: 'cursor',
      path: '.cursor/hooks.json',
      format: 'flat',
      events: [
        'sessionStart',
        'preCompact',
        'postToolUse',
        'subagentStart',
        'subagentStop',
        'sessionEnd',
      ],
    },
  }),
  copilot: profile('copilot', [], flag('-p', '--prompt'), {
    source:
      'https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference',
    effortFlags: ['--reasoning-effort'],
    mcp: json('.copilot/mcp-config.json'),
  }),
  amp: profile('amp', [], flag('-x', '--execute'), {
    source:
      'https://ampcode.com/docs/cli/execute-mode; https://ampcode.com/docs/customize/mcp',
    modelFlags: [],
    mcp: json('.config/amp/settings.json', 'amp.mcpServers'),
  }),
  goose: profile('goose', ['run'], flag('-t', '--text'), {
    source: 'https://block.github.io/goose',
    modelFlags: [],
    notes:
      'CLI not installed; YAML extension configuration requires a bespoke setup encoder.',
  }),
  aider: profile('aider', [], flag('--message', '-m'), {
    source: 'https://aider.chat/docs/config/options.html',
    modelFlags: ['--model'],
    effortFlags: ['--reasoning-effort'],
    notes: 'CLI not installed. No native MCP or lifecycle hook integration.',
  }),
  qwen: profile('qwen', [], flag('--prompt', '-p'), {
    source:
      'https://qwenlm.github.io/qwen-code-docs/en/users/features/headless/',
    mcp: json('.qwen/settings.json'),
  }),
  kimi: profile('kimi', ['--print'], flag('--prompt', '-p'), {
    source:
      'https://www.kimi.com/code/docs/en/kimi-code-cli/reference/kimi-command.html',
    mcp: json('.kimi-code/mcp.json'),
  }),
  kiro: profile('kiro', ['chat', '--no-interactive'], positional, {
    binaries: ['kiro-cli'],
    source: 'https://kiro.dev/docs/cli/reference/cli-commands/',
    mcp: json('.kiro/settings/mcp.json'),
    effortFlags: ['--effort'],
    valueFlags: ['--agent', '--output-format', '--resume-id'],
  }),
  droid: profile('droid', ['exec'], positional, {
    source: 'https://docs.factory.com/droid-cli/cli-reference',
    effortFlags: ['--reasoning-effort'],
    mcp: json('.factory/mcp.json'),
    valueFlags: [
      '--auto',
      '--session-id',
      '-s',
      '--output-format',
      '-o',
      '--cwd',
      '--settings',
    ],
  }),
  grok: profile('grok', [], flag('-p', '--single'), {
    source: 'https://docs.x.ai/build/cli/reference',
    fullAccessFlags: ['--always-approve'],
    notes:
      'Full-access flag verified with grok --help. Model list from `grok models` (https://docs.x.ai/build/cli/reference).',
    effortFlags: ['--effort'],
    probes: {
      help: ['--help'],
      version: ['--version'],
      readOnly: [['-h'], ['-V'], ['models']],
      models: { args: ['models'], parser: 'bullets' },
    },
    mcp: {
      paths: ['.grok/config.toml'],
      format: 'toml',
      key: 'mcp_servers',
      entry: 'stdio',
      serverName: 'projects876',
    },
  }),
  hermes: profile('hermes', ['chat', '-q'], positional, {
    binaries: ['hermes-agent', 'hermes'],
    source: 'hermes mcp --help',
    modelFlags: ['--model', '-m'],
    mcp: {
      // Hermes reads `mcp_servers` from $HERMES_HOME/config.yaml (default ~/.hermes).
      paths: ['.hermes/config.yaml'],
      format: 'yaml',
      key: 'mcp_servers',
      entry: 'stdio',
    },
    notes:
      'MCP format taken from Hermes documentation; the installed binary was not runnable when added.',
  }),
  q: profile('q', ['chat', '--no-interactive'], positional, {
    source:
      'https://docs.aws.amazon.com/amazonq/latest/qdeveloper-ug/command-line.html',
    mcp: json('.aws/amazonq/mcp.json'),
  }),
  kilo: profile('kilo', ['run'], positional, {
    source: 'https://kilo.ai/docs/code-with-ai/platforms/cli',
    effortFlags: ['--variant'],
    mcp: {
      paths: ['.config/kilo/kilo.json', '.config/kilo/kilo.jsonc'],
      format: 'jsonc',
      key: 'mcp',
      entry: 'opencode',
    },
    valueFlags: ['--agent', '--format', '--session', '-s'],
  }),
  warp: profile('warp', ['agent', 'run'], flag('--prompt'), {
    binaries: ['oz', 'warp-cli'],
    source: 'https://docs.warp.dev/agents/cli/oz-cli/',
  }),
  openhands: profile('openhands', ['--headless'], flag('--task', '-t'), {
    source: 'https://docs.openhands.dev/openhands/usage/cli/command-reference',
    modelFlags: [],
  }),
} satisfies Record<string, HarnessLaunchProfile>

export type LaunchHarnessId = keyof typeof HARNESS_LAUNCH_PROFILES

export const CATALOG_LAUNCH_IDS: Readonly<Record<string, LaunchHarnessId>> = {
  'claude-code': 'claude',
  'codex-cli': 'codex',
  opencode: 'opencode',
  cline: 'cline',
  antigravity: 'agy',
  'command-code': 'command-code',
  'muse-code': 'muse',
  cursor: 'cursor',
  'github-copilot': 'copilot',
  amp: 'amp',
  goose: 'goose',
  aider: 'aider',
  'qwen-code': 'qwen',
  'kimi-code': 'kimi',
  'hermes-agent': 'hermes',
  kiro: 'kiro',
  'factory-droid': 'droid',
  'grok-build': 'grok',
  'amazon-q-developer': 'q',
  'kilo-code': 'kilo',
  'warp-agent': 'warp',
  openhands: 'openhands',
}
