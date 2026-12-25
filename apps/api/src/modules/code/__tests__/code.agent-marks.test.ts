import { describe, expect, it } from 'vitest'
import { commitAgentMark, readBodyFacts } from '../code.agent-marks.js'

describe('agent marks', () => {
  it.each([
    ['Generated with [Claude Duet](https://example.com)', 'claude-duet'],
    ['Co-Authored-By: Codex Cloud <bot@example.com>', 'codex-cloud'],
    ['[Codex Task](https://chatgpt.com/codex/tasks/task_e_1)', 'codex-cloud'],
    ['Agent: grok-bot', 'grok-bot'],
  ])('reads %s', (line, agent) => {
    expect(readBodyFacts(`Summary\n\n${line}`).mark).toEqual({
      agent,
      evidence: line,
    })
  })

  it.each([
    'We could hand this to Claude Duet.',
    'Co-Authored-By: Claude Sonnet <noreply@example.com>',
    'Generated with [Claude Code](https://example.com)',
    'See https://chatgpt.com/codex/tasks/task_e_1 for the earlier try.',
    '```\nGenerated with Claude Duet\n```',
    '> Generated with Claude Duet',
  ])('names no agent for %s', (body) => {
    expect(readBodyFacts(body).mark).toBeNull()
  })

  it('reads a commit trailer, never the subject or the message text', () => {
    expect(commitAgentMark('Agent: grok-bot')).toBeNull()
    expect(
      commitAgentMark('fix: x\n\nAgent: grok-bot\n\nAnd more about it.')
    ).toBeNull()
    expect(commitAgentMark('fix: x\n\nAgent: grok-bot')?.agent).toBe('grok-bot')
  })

  it('takes Issue keys from an Issues line only', () => {
    expect(
      readBodyFacts('Like APP-1.\n\n**Issues:** app-2, APP-3\n`Issues: APP-4`')
        .issueKeys
    ).toEqual(['APP-2', 'APP-3'])
  })
})
