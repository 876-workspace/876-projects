#!/usr/bin/env tsx
/**
 * M19 shadow-corpus evaluation runner.
 *
 *   pnpm --filter @876/projects-api docs:evaluate-shadow -- --org <org> --project <ref> [--out report.json] [--corpus synthetic|real]
 *   pnpm --filter @876/projects-api docs:evaluate-shadow -- --validate-only
 *
 * Seeds a namespaced entity/binding graph, replays the labeled corpus
 * through the resolver in dry-run mode, and prints recall/false-positive
 * metrics. --validate-only checks both corpora for well-formedness
 * without a database. Full replays seed the target database: never point
 * them at a shared database, use a disposable loopback database.
 * Exit code is 1 when any case fails.
 */
import { writeFileSync } from 'node:fs'

import { validateShadowCorpus } from '../src/modules/docs/docs.shadow-corpus.js'
import { validateRealPRCorpus } from '../src/modules/docs/docs.shadow-corpus.real.js'

function flag(name: string): string | null {
  const index = process.argv.indexOf(name)
  if (index === -1) return null
  return process.argv[index + 1] ?? null
}

async function main(): Promise<number> {
  if (process.argv.includes('--validate-only')) {
    const synthetic = validateShadowCorpus()
    const real = validateRealPRCorpus()
    console.log(
      JSON.stringify(
        {
          synthetic: { cases: synthetic.cases, errors: synthetic.errors },
          real: { cases: real.cases, errors: real.errors },
        },
        null,
        2
      )
    )
    return synthetic.errors.length + real.errors.length === 0 ? 0 : 1
  }
  const org = flag('--org') ?? process.env.PROJECTS_EVAL_ORG ?? null
  const project = flag('--project') ?? process.env.PROJECTS_EVAL_PROJECT ?? null
  if (!org || !project) {
    console.error(
      'Usage: evaluate-docs-resolver --org <org> --project <ref> [--out report.json] [--corpus synthetic|real]'
    )
    return 2
  }
  const which = flag('--corpus') ?? 'synthetic'
  if (which !== 'synthetic' && which !== 'real') {
    console.error('Unknown --corpus: expected synthetic or real')
    return 2
  }
  const { runRealPRCorpus, runShadowCorpus } =
    await import('../src/modules/docs/docs.evaluation.js')
  const report =
    which === 'real'
      ? await runRealPRCorpus(org, project)
      : await runShadowCorpus(org, project)
  const out = flag('--out')
  if (out) writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`)
  console.log(
    [
      `cases=${report.cases} passed=${report.passed} failed=${report.failed}`,
      `recall=${report.recall.toFixed(3)}`,
      `falsePositiveRate=${report.falsePositiveRate.toFixed(3)}`,
      `unmappedRate=${report.unmappedRate.toFixed(3)}`,
      `tiers=${JSON.stringify(report.obligationsByTier)}`,
    ].join(' ')
  )
  for (const result of report.results.filter((r) => !r.pass)) {
    console.log(`FAIL ${result.id}: ${result.detail}`)
  }
  return report.failed === 0 ? 0 : 1
}

main()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  })
