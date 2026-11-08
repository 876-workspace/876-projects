import { describe, expect, it } from 'vitest'
import { detectDelegateLaunch, runHook } from './integration/hook-run.js'
import { mergeHooks } from './integration/hook-config.js'
import { harnessIdentity, workerPrompt } from './launch.js'

describe('delegate launch detection', () => {
  it.each([
    'codex exec task',
    'opencode run task',
    'command-code -p task',
    'cline task',
    'agy task',
    'env X=1 codex exec task',
    'nohup codex exec task',
    'bash -c "codex exec task"',
    "sh -c 'codex exec task'",
    '(cd x && codex exec task)',
    'echo $(codex exec task)',
    '/usr/local/bin/codex exec task',
  ])('detects %s', (command) => {
    expect(
      detectDelegateLaunch({ tool_name: 'Bash', tool_input: { command } })
    ).not.toBeNull()
  })
  it.each([
    ['codex exec task', 'codex'],
    ['nohup codex exec task', 'codex'],
    ['nohup claude -p task', 'claude'],
    ['agy task', 'agy'],
    ['opencode run task', 'opencode'],
    ['/usr/local/bin/codex exec task', 'codex'],
    ['bash -c "codex exec task"', 'codex'],
    ['echo $(cursor-agent -p task)', 'cursor'],
  ])('names the harness and command of %s', (command, harness) => {
    const found = detectDelegateLaunch({
      tool_name: 'Bash',
      tool_input: { command },
    })
    expect(found?.harness).toBe(harness)
    expect(found?.command).toMatch(/^\S*[\w-]+ /)
    expect(found?.command).toContain('task')
  })
  it('ignores probes and tracked commands but detects a separate raw command', () => {
    const payload = (command: string) => ({
      tool_name: 'Bash',
      tool_input: { command },
    })
    for (const command of [
      'grep -rn "codex exec" docs',
      "echo 'run codex exec later'",
      'git commit -m "document opencode run and agy usage"',
      "t 'codex exec -m x' # quoted argument to another command",
      'pgrep -f "bin/codex exec"',
      'timeout 60 eight76 agent run codex --issue PROJ-1 -- codex exec task',
    ])
      expect(detectDelegateLaunch(payload(command))).toBeNull()
    expect(
      detectDelegateLaunch(payload('timeout 60 codex exec task'))
    ).not.toBeNull()
    expect(
      detectDelegateLaunch(payload('echo "$(codex exec task)"'))
    ).not.toBeNull()
    expect(detectDelegateLaunch(payload('codex --version'))).toBeNull()
    expect(detectDelegateLaunch(payload('codex exec --help'))).toBeNull()
    expect(
      detectDelegateLaunch(
        payload('eight76 agent run codex -- codex exec task')
      )
    ).toBeNull()
    expect(
      detectDelegateLaunch(
        payload('eight76 agent run codex -- codex exec task; agy task')
      )
    ).not.toBeNull()
    expect(
      detectDelegateLaunch({
        tool_name: 'Read',
        tool_input: { command: 'agy task' },
      })
    ).toBeNull()
  })

  it('ignores redirections and lets read-only subcommands take arguments', () => {
    const detect = (command: string) =>
      detectDelegateLaunch({ tool_name: 'Bash', tool_input: { command } })
    for (const command of [
      'opencode models 2>&1 | grep -i glm',
      'opencode --version 2>&1 | head -2',
      'opencode models >/dev/null',
      'opencode models > /tmp/out',
      'opencode models </dev/null',
      'opencode models &>/dev/null',
      'opencode models anthropic',
      'codex --version 2>/dev/null',
      'claude mcp list 2>&1',
    ])
      expect(detect(command)).toBeNull()
    for (const command of [
      'opencode run task 2>&1 | tee out',
      'opencode run task >/dev/null',
      'codex exec task 2>&1',
      'claude -p task 2>&1 | head',
      'opencode models 2>&1; opencode run task',
      'opencode models | opencode run task',
      'echo $(opencode run task 2>&1)',
      'opencode bogus 2>&1',
      'opencode --version task',
    ])
      expect(detect(command)).not.toBeNull()
    expect(
      detect('eight76 agent run opencode -- opencode run task 2>&1')
    ).toBeNull()
  })

  it('treats quoted arguments and heredoc bodies as data, while checking expansions and later commands', () => {
    const detect = (command: string) =>
      detectDelegateLaunch({ tool_name: 'Bash', tool_input: { command } })
    for (const command of [
      "gh pr create --body-file - <<'EOF'\ncommand-code --list-models\nEOF",
      'gh pr create --body "command-code --list-models; codex exec task"',
      "git commit -m 'command-code --list-models'",
      "echo 'agy task; codex exec task'",
      "printf '%s\\n' 'command-code --list-models'",
      'cat <<EOF\ncommand-code --list-models\nEOF',
      "cat <<-'EOF'\n\tagy task\n\tEOF",
    ])
      expect(detect(command)).toBeNull()
    expect(detect('cat <<EOF\n$(codex exec task)\nEOF')).not.toBeNull()
    expect(detect("cat <<'EOF'\n$(codex exec task)\nEOF")).toBeNull()
    expect(detect("cat <<'EOF'\nagy task\nEOF\ncodex exec task")).not.toBeNull()
  })
  it.each([
    'codex exec task',
    'nohup claude -p task',
    'agy task',
    'eight76 agent run codex -- codex exec task',
    'ls',
  ])('never decides a Claude PreToolUse Bash call: %s', async (command) => {
    const output = await runHook(
      'claude-code',
      'PreToolUse',
      JSON.stringify({ tool_name: 'Bash', tool_input: { command } }),
      { homeDir: '/unused', env: {}, api: null }
    )
    expect(output).toBe('')
  })
  it('keeps the PreToolUse Bash matcher installed', () => {
    const entry = (matcher: string) => ({
      matcher,
      hooks: [
        {
          type: 'command',
          command: 'eight76 hook claude-code PreToolUse',
          timeout: 10,
        },
      ],
    })
    // Bash records launch intents; Agent|Task records the sub-agent launch.
    expect(mergeHooks('claude-code', {}, ['eight76']).PreToolUse).toEqual([
      entry('Bash'),
      entry('Agent|Task'),
    ])
  })
  it('points workers to server instructions and the assigned issue', () => {
    const prompt = workerPrompt('PROJ-42', 'Do the work')
    expect(prompt).toContain('876 Projects MCP server')
    expect(prompt).toContain('PROJECTS_EXECUTION_ID')
    expect(prompt).toContain('issue PROJ-42 with comments')
    expect(prompt.endsWith('Do the work')).toBe(true)
  })
  it.each([
    [
      ['codex', 'exec', '-m', 'model-a', '-c', 'model_reasoning_effort=high'],
      'model-a',
      'high',
    ],
    [['opencode', 'run', '--model=model-b#max'], 'model-b', 'max'],
    [['cline', '-m', 'model-c', '--thinking=xhigh'], 'model-c', 'xhigh'],
    [
      ['command-code', '--model', 'model-d', '--effort', 'max'],
      'model-d',
      'max',
    ],
  ])('records command identity', (command, model, effort) => {
    expect(harnessIdentity(command)).toEqual({
      rawModelIdentifier: model,
      rawReasoningEffort: effort,
    })
  })
})
