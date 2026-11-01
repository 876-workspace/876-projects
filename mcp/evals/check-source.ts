import { readFileSync } from 'node:fs'
import { compilePlanSource, validateRichDoc } from '@876/projects/richdoc'
import { validateExhibits } from '@876/projects/exhibits'

const path = process.argv[2]
if (!path)
  throw new Error(
    'Usage: tsx -C projects-source mcp/evals/check-source.ts <source.md>'
  )
const result = compilePlanSource(readFileSync(path, 'utf8'))
const validation = validateRichDoc(result.doc)
const issues = [
  ...result.issues,
  ...(validation.success
    ? validateExhibits(validation.doc)
    : validation.issues),
]
console.log(JSON.stringify({ valid: issues.length === 0, issues }, null, 2))
if (issues.length) process.exitCode = 1
