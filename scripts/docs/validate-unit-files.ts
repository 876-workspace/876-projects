/**
 * pnpm tsx -C react-server -C projects-source scripts/docs/validate-unit-files.ts [dir]
 *
 * Parses every `.json` file under the unit folder (default
 * `plans/documentation-publications/docs-units/`) with
 * `docsWriteUnitsInputSchema`, then runs the same Markdoc validation and
 * write-time checks `docs.write` runs on each unit. Schema failures, Markdoc
 * errors, check errors and duplicate batch ids or unit keys fail the run;
 * check warnings are counted. Exits 1 on any failure.
 */
import { readdir, readFile } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'

import {
  DOCS_TEMPLATES,
  docsWriteUnitsInputSchema,
} from '@876/projects/contracts'

import {
  lintDocsUnit,
  validateDocsUnitMarkdoc,
} from '../../apps/api/src/modules/docs/docs.content-contracts.js'

async function files(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true })
  const nested = await Promise.all(
    entries.map((entry) => {
      const path = join(directory, entry.name)
      if (entry.isDirectory()) return files(path)
      return Promise.resolve(entry.name.endsWith('.json') ? [path] : [])
    })
  )
  return nested.flat().sort()
}

export async function validateUnitFiles(root: string) {
  const failures: string[] = []
  const warnings = new Map<string, number>()
  const units = new Map<string, number>()
  const batchIds = new Map<string, string>()
  const unitKeys = new Map<string, string>()
  const paths = await files(root)
  for (const path of paths) {
    const name = relative(root, path)
    let parsed: unknown
    try {
      parsed = JSON.parse(await readFile(path, 'utf8'))
    } catch (error) {
      failures.push(`${name}: not JSON (${(error as Error).message})`)
      continue
    }
    const result = docsWriteUnitsInputSchema.safeParse(parsed)
    if (!result.success) {
      for (const issue of result.error.issues.slice(0, 5))
        failures.push(`${name}: ${issue.path.join('.')}: ${issue.message}`)
      continue
    }
    const batch = result.data
    if (batch.executionId)
      failures.push(`${name}: executionId must be left out`)
    const seen = batchIds.get(batch.batchId)
    if (seen)
      failures.push(`${name}: batchId ${batch.batchId} also used in ${seen}`)
    batchIds.set(batch.batchId, name)
    const prefix = name.split('/')[0]!
    for (const unit of batch.units) {
      units.set(unit.kind, (units.get(unit.kind) ?? 0) + 1)
      const scoped = `${prefix}:${unit.unitKey}`
      const other = unitKeys.get(scoped)
      if (other) failures.push(`${name}: unit ${unit.unitKey} also in ${other}`)
      unitKeys.set(scoped, name)
      for (const error of validateDocsUnitMarkdoc(unit))
        failures.push(`${name}: ${unit.unitKey}: Markdoc: ${error.message}`)
      for (const finding of lintDocsUnit(
        unit,
        DOCS_TEMPLATES[unit.kind],
        'standard'
      )) {
        if (finding.severity === 'error')
          failures.push(
            `${name}: ${unit.unitKey}: ${finding.ruleId} ${finding.message}`
          )
        else
          warnings.set(finding.ruleId, (warnings.get(finding.ruleId) ?? 0) + 1)
      }
    }
  }
  return { files: paths.length, units, warnings, failures }
}

async function main() {
  const root = resolve(
    process.argv[2] ?? 'plans/documentation-publications/docs-units'
  )
  const result = await validateUnitFiles(root)
  for (const failure of result.failures.slice(0, 200))
    process.stdout.write(`FAIL ${failure}\n`)
  if (result.failures.length > 200)
    process.stdout.write(
      `… and ${result.failures.length - 200} more failures\n`
    )
  const total = [...result.units.values()].reduce(
    (sum, value) => sum + value,
    0
  )
  process.stdout.write(
    `${result.files} files, ${total} units (${[...result.units.entries()].map(([kind, n]) => `${kind} ${n}`).join(', ')}); ` +
      `${result.failures.length} failures; warnings: ${[...result.warnings.entries()].map(([id, n]) => `${id} ${n}`).join(', ') || 'none'}.\n`
  )
  if (result.failures.length) process.exitCode = 1
}

if (process.argv[1] && /validate-unit-files\.[cm]?[jt]s$/.test(process.argv[1]))
  main().catch((error: unknown) => {
    process.stderr.write(
      `${error instanceof Error ? error.message : String(error)}\n`
    )
    process.exitCode = 1
  })
