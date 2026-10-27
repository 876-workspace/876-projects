import { describe, expect, it } from 'vitest'
import { delegationDenial, runHook } from './integration/hook-run.js'
import { mergeHooks } from './integration/hook-config.js'
import { harnessIdentity, workerPrompt } from './launch.js'

describe('tracked delegation', () => {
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
  ])('denies %s', (command) => {
    expect(
      delegationDenial({ tool_name: 'Bash', tool_input: { command } })
    ).toContain('eight76 agent run')
  })
  it('allows probes and tracked commands but detects a separate raw command', () => {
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
      expect(delegationDenial(payload(command))).toBeNull()
    expect(
      delegationDenial(payload('timeout 60 codex exec task'))
    ).not.toBeNull()
    expect(
      delegationDenial(payload('echo "$(codex exec task)"'))
    ).not.toBeNull()
    expect(delegationDenial(payload('codex --version'))).toBeNull()
    expect(delegationDenial(payload('codex exec --help'))).toBeNull()
    expect(
      delegationDenial(payload('eight76 agent run codex -- codex exec task'))
    ).toBeNull()
    expect(
      delegationDenial(
        payload('eight76 agent run codex -- codex exec task; agy task')
      )
    ).not.toBeNull()
    expect(
      delegationDenial({
        tool_name: 'Read',
        tool_input: { command: 'agy task' },
      })
    ).toBeNull()
  })

  it('treats quoted arguments and heredoc bodies as data, while checking expansions and later commands', () => {
    const deny = (command: string) =>
      delegationDenial({ tool_name: 'Bash', tool_input: { command } })
    for (const command of [
      "gh pr create --body-file - <<'EOF'\ncommand-code --list-models\nEOF",
      'gh pr create --body "command-code --list-models; codex exec task"',
      "git commit -m 'command-code --list-models'",
      "echo 'agy task; codex exec task'",
      "printf '%s\\n' 'command-code --list-models'",
      'cat <<EOF\ncommand-code --list-models\nEOF',
      "cat <<-'EOF'\n\tagy task\n\tEOF",
    ])
      expect(deny(command)).toBeNull()
    expect(deny('cat <<EOF\n$(codex exec task)\nEOF')).not.toBeNull()
    expect(deny("cat <<'EOF'\n$(codex exec task)\nEOF")).toBeNull()
    expect(deny("cat <<'EOF'\nagy task\nEOF\ncodex exec task")).not.toBeNull()
  })
  it('returns Claude denial without relying on Projects access and installs the hook', async () => {
    const output = await runHook(
      'claude-code',
      'PreToolUse',
      JSON.stringify({
        tool_name: 'Bash',
        tool_input: { command: 'codex exec task' },
      }),
      { homeDir: '/unused', env: {}, api: null }
    )
    expect(JSON.parse(output).hookSpecificOutput.permissionDecision).toBe(
      'deny'
    )
    expect(mergeHooks('claude-code', {}, ['eight76']).PreToolUse).toEqual([
      {
        matcher: 'Bash',
        hooks: [
          {
            type: 'command',
            command: 'eight76 hook claude-code PreToolUse',
            timeout: 10,
          },
        ],
      },
    ])
  })
  it('prepends the protocol to the task', () => {
    const prompt = workerPrompt('PROJ-42', 'Do the work')
    expect(prompt).toContain('issue_get PROJ-42 with comments')
    expect(prompt).toContain('session_update')
    expect(prompt).toContain('exactly one task in_progress at a time')
    expect(prompt).toContain('issue_comment')
    expect(prompt).toContain('execution_report_submit')
    expect(prompt).toContain('session_end')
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
