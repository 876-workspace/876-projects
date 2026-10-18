import { join } from 'node:path'
import { ESLint } from 'eslint'
import { describe, expect, it } from 'vitest'

const root = join(import.meta.dirname, '..', '..', '..')
const lint = new ESLint({
  cwd: root,
  overrideConfigFile: join(root, 'eslint.config.mjs'),
})

describe('Plans and Docs lint boundaries', () => {
  it.each([
    ['plans', 'docs'],
    ['docs', 'plans'],
  ])(
    'rejects imports from %s to %s',
    async (owner, forbidden) => {
      const [result] = await lint.lintText(
        `import * as other from '../${forbidden}/index.js'\nexport { other }`,
        {
          filePath: join(root, 'src', 'modules', owner, 'boundary-probe.ts'),
        }
      )
      expect(
        result!.messages.some(
          (message) => message.ruleId === 'no-restricted-imports'
        )
      ).toBe(true)
    },
    30000
  )
  it('rejects direct Docs queries outside its owning module', async () => {
    const [result] = await lint.lintText('prisma.docsPage.findMany({})', {
      filePath: join(root, 'src', 'modules', 'plans', 'boundary-probe.ts'),
    })
    expect(
      result!.messages.some(
        (message) => message.ruleId === 'no-restricted-syntax'
      )
    ).toBe(true)
  })
})
