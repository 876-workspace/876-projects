import { readFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const templatesDir = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'templates',
  'guard'
)

type HookEntry = {
  matcher?: string
  hooks: Array<{ type: string; command: string; timeout?: number }>
}

async function load(name: string): Promise<Record<string, HookEntry[]>> {
  const raw = await readFile(join(templatesDir, name), 'utf8')
  return (JSON.parse(raw) as { hooks: Record<string, HookEntry[]> }).hooks
}

describe('guard hook templates', () => {
  it.each([
    ['claude-code/settings.json', 'claude-code'],
    ['codex/hooks.json', 'codex'],
    ['muse-code/hooks.json', 'muse-code'],
  ])('%s installs a match-all blocking guard', async (file, harness) => {
    const hooks = await load(file)
    const preTool = hooks['PreToolUse']
    expect(preTool).toHaveLength(1)
    // No matcher: the guard decides in the broker, never in matchers.
    expect(preTool[0]?.matcher).toBeUndefined()
    const guard = preTool[0]?.hooks[0]
    expect(guard?.type).toBe('command')
    expect(guard?.command).toBe(`876-guard pretooluse ${harness}`)
    // Hook timeout must exceed the 20 s hold window plus broker margin.
    expect(guard?.timeout ?? 0).toBeGreaterThanOrEqual(30)
    const sessionStart = hooks['SessionStart']?.[0]?.hooks[0]
    expect(sessionStart?.command).toBe(`876-guard session-start ${harness}`)
  })

  it.each([
    ['claude-code/settings.json', 'claude-code', 'TodoWrite|TaskUpdate'],
    ['codex/hooks.json', 'codex', 'update_plan'],
    ['muse-code/hooks.json', 'muse-code', 'write_todos'],
  ])('%s routes native todos to the mirror', async (file, harness, matcher) => {
    const hooks = await load(file)
    const postTool = hooks['PostToolUse']
    expect(postTool).toHaveLength(1)
    expect(postTool[0]?.matcher).toBe(matcher)
    expect(postTool[0]?.hooks[0]?.command).toBe(
      `876-guard mirror-todos ${harness}`
    )
  })

  it('mirrors Claude TaskCreated and TaskCompleted deltas', async () => {
    const hooks = await load('claude-code/settings.json')
    for (const event of ['TaskCreated', 'TaskCompleted']) {
      expect(hooks[event]?.[0]?.hooks[0]?.command).toBe(
        '876-guard mirror-todos claude-code'
      )
    }
  })

  it('bundles byte-identical templates for installers', async () => {
    const { GUARD_HOOK_TEMPLATES } = await import('./guard-templates')
    for (const [file, harness] of [
      ['claude-code/settings.json', 'claude-code'],
      ['codex/hooks.json', 'codex'],
      ['muse-code/hooks.json', 'muse-code'],
    ] as const) {
      const raw = await readFile(join(templatesDir, file), 'utf8')
      expect(GUARD_HOOK_TEMPLATES[harness]).toEqual(JSON.parse(raw))
    }
  })

  it('sets the native fail-closed switch where one exists', async () => {
    const raw = await readFile(
      join(templatesDir, 'claude-code/settings.json'),
      'utf8'
    )
    expect(raw).toContain('"onFailure": "block"')
  })
})
