import { join } from 'node:path'
import { ESLint } from 'eslint'
import { describe, expect, it } from 'vitest'

const root = join(import.meta.dirname, '..', '..', '..', '..')
const lint = new ESLint({
  cwd: root,
  overrideConfigFile: join(root, 'src/server/eslint.config.mjs'),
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
          filePath: join(root, 'src', 'server', 'modules', owner, 'boundary-probe.ts'),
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
      filePath: join(root, 'src', 'server', 'modules', 'plans', 'boundary-probe.ts'),
    })
    expect(
      result!.messages.some(
        (message) => message.ruleId === 'no-restricted-syntax'
      )
    ).toBe(true)
  })
  it.each([
    ['plans', 'docs'],
    ['docs', 'plans'],
  ])(
    'rejects dynamic imports from %s to %s',
    async (owner, forbidden) => {
      const [result] = await lint.lintText(
        `export const load = async () => import('../${forbidden}/index.js')`,
        {
          filePath: join(root, 'src', 'server', 'modules', owner, 'boundary-probe.ts'),
        }
      )
      expect(
        result!.messages.some(
          (message) => message.ruleId === 'no-restricted-syntax'
        )
      ).toBe(true)
    },
    30000
  )
  it.each([
    ['plans', 'docs', 'docsPage'],
    ['docs', 'plans', 'planRevision'],
  ])(
    'rejects destructuring %s delegates from the shared client in %s',
    async (owner, forbidden, property) => {
      const [result] = await lint.lintText(`const { ${property} } = prisma`, {
        filePath: join(root, 'src', 'server', 'modules', owner, 'boundary-probe.ts'),
      })
      expect(
        result!.messages.some(
          (message) => message.ruleId === 'no-restricted-syntax'
        )
      ).toBe(true)
    },
    30000
  )
})
