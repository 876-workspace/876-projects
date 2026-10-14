import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { format, resolveConfig } from 'prettier'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const source = JSON.parse(
  readFileSync(
    resolve(root, 'packages/projects/src/guidance/core-source.json'),
    'utf8'
  )
)
const words = (value) => value.trim().split(/\s+/).length
if (words(source.coreMarkdown) > 900) throw new Error('Core exceeds 900 words')
if (words(source.serverInstructions) > 450)
  throw new Error('Server instructions exceed 450 words')
const digest = (value) =>
  `sha256:${createHash('sha256').update(value).digest('hex')}`
const outputs = [
  [
    'packages/projects/src/guidance/generated-bootstrap.json',
    `${JSON.stringify({ coreVersion: source.version, managedBlock: `<!-- 876-projects:start contract=${source.version} digest=${digest(source.managedBlock)} -->\n${source.managedBlock}\n<!-- 876-projects:end -->`, coreFile: `<!-- 876-projects:contract version=${source.version} digest=${digest(source.coreMarkdown)} -->\n${source.coreMarkdown}` }, null, 2)}\n`,
  ],
  [
    '.agents/rules/876-projects.md',
    `<!-- 876-projects:contract version=${source.version} digest=${digest(source.coreMarkdown)} -->\n${source.coreMarkdown}`,
  ],
  [
    'apps/projects-mcp/src/guidance-instructions.ts',
    `/** Generated from the protected Core source. Run guidance:check to verify drift. */\nexport const GUIDANCE_CORE_VERSION = ${source.version}\nexport const GUIDANCE_SERVER_INSTRUCTIONS = ${JSON.stringify(source.serverInstructions)}\n`,
  ],
]
for (const [path, raw] of outputs) {
  const expected = path.endsWith('.ts')
    ? await format(raw, {
        ...(await resolveConfig(resolve(root, path))),
        parser: 'typescript',
      })
    : raw
  if (process.argv.includes('--write')) {
    mkdirSync(dirname(resolve(root, path)), { recursive: true })
    writeFileSync(resolve(root, path), expected)
  } else if (readFileSync(resolve(root, path), 'utf8') !== expected)
    throw new Error(`${path} has drifted from the protected Core source`)
}
