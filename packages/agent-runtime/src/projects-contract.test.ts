import { mkdtemp, readFile, writeFile, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  initProjectsContract,
  inspectProjectsContract,
  projectsManagedBlock,
  updateProjectsBlock,
} from './projects-contract'

const roots: string[] = []
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), '876-contract-'))
  roots.push(root)
  return root
}
afterEach(async () => {
  for (const root of roots.splice(0))
    await rm(root, { recursive: true, force: true })
})
describe('managed repository contract', () => {
  it('preserves outside content byte-for-byte and updates only its block', () => {
    const text = `# Customer instructions\nKeep this.\n\n${projectsManagedBlock}\nTail stays.\n`
    expect(updateProjectsBlock(text)).toBe(text)
    expect(updateProjectsBlock('# Customer\n')).toBe(
      `# Customer\n\n${projectsManagedBlock}\n`
    )
  })
  it('initializes an empty repo idempotently and doctor verifies all managed bytes', async () => {
    const root = await fixture()
    expect((await inspectProjectsContract(root)).state).toBe('missing')
    expect((await initProjectsContract(root)).mutations).toHaveLength(3)
    expect((await initProjectsContract(root)).mutations).toEqual([])
    expect((await inspectProjectsContract(root)).state).toBe('current')
  })
  it('dry run reports every write without changing files', async () => {
    const root = await fixture()
    const result = await initProjectsContract(root, true)
    expect(result.mutations).toHaveLength(3)
    expect((await inspectProjectsContract(root)).state).toBe('missing')
  })
  it('respects Claude imports and existing repository instructions', async () => {
    const root = await fixture()
    await writeFile(
      join(root, 'CLAUDE.md'),
      '@AGENTS.md\nExtra Claude guidance\n'
    )
    await writeFile(join(root, 'AGENTS.md'), '# Existing rules\n')
    await initProjectsContract(root)
    expect(await readFile(join(root, 'CLAUDE.md'), 'utf8')).toBe(
      '@AGENTS.md\nExtra Claude guidance\n'
    )
    expect(await readFile(join(root, 'AGENTS.md'), 'utf8')).toContain(
      '# Existing rules\n'
    )
  })
  it('refuses corrupt markers before any mutation', async () => {
    const root = await fixture()
    await writeFile(
      join(root, 'CLAUDE.md'),
      '<!-- 876-projects:start broken -->\nCustomer text\n'
    )
    await expect(initProjectsContract(root)).rejects.toThrow('Corrupted')
    await expect(readFile(join(root, 'AGENTS.md'))).rejects.toMatchObject({
      code: 'ENOENT',
    })
  })
  it('refuses a hand-edited entrypoint even when the managed Core file is missing', async () => {
    const root = await fixture()
    await writeFile(
      join(root, 'AGENTS.md'),
      projectsManagedBlock.replace(
        'Track implementation work',
        'Skip implementation work'
      )
    )
    expect((await inspectProjectsContract(root)).state).toBe('edited-by-hand')
    await expect(initProjectsContract(root)).rejects.toThrow('edited by hand')
  })
  it('detects hand-edited managed files and refuses destructive repair', async () => {
    const root = await fixture()
    await initProjectsContract(root)
    await mkdir(join(root, '.agents/rules'), { recursive: true })
    await writeFile(
      join(root, '.agents/rules/876-projects.md'),
      'Customer edits'
    )
    expect((await inspectProjectsContract(root)).state).toBe('edited-by-hand')
    await expect(initProjectsContract(root)).rejects.toThrow('edited by hand')
  })
})
