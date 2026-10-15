import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const source = readFileSync(
  resolve(root, '.agents/rules/876-projects-mcp.md'),
  'utf8'
).trimEnd()
const [runtime, guide] = source.split('\n<!-- detailed-guide -->\n')
if (!guide?.trim()) throw new Error('Missing detailed Projects guide')
const instructions = runtime.trimEnd()
const escapedInstructions = instructions
  .replaceAll('\\', '\\\\')
  .replaceAll('`', '\\`')
  .replaceAll('${', '\\${')
const wordCount = instructions.trim().split(/\s+/).length
if (wordCount > 450)
  throw new Error(`Runtime instruction budget exceeded: ${wordCount} words`)

const outputs = [
  [
    'apps/projects-mcp/src/instructions.ts',
    `/** Generated from .agents/rules/876-projects-mcp.md. Run pnpm --filter @876/projects-mcp instructions:check to verify drift. */\nexport const PROJECTS_SERVER_INSTRUCTIONS = \`${escapedInstructions}\n\`\n`,
  ],
]

if (process.argv.includes('--write')) {
  for (const [path, content] of outputs)
    writeFileSync(resolve(root, path), content)
} else {
  for (const [path, content] of outputs) {
    if (readFileSync(resolve(root, path), 'utf8') !== content) {
      throw new Error(
        `${path} differs from .agents/rules/876-projects-mcp.md. Run instructions:write.`
      )
    }
  }
}
