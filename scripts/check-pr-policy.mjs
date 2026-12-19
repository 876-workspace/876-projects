import { readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

export function checkPrPolicy(pr, files) {
  const errors = []
  const warnings = []
  const conventional =
    /^(feat|fix|docs|style|refactor|perf|test|chore|revert|build|ci)\([a-z0-9-]+\)!?: .+$/
  if (!conventional.test(pr.title))
    errors.push('PR title must use Conventional Commit format.')
  if (
    /\b[A-Z][A-Z0-9]{1,15}-\d+\b/.test(
      `${pr.title}\n${pr.body}\n${pr.head.ref}`
    )
  )
    errors.push('Keep internal Projects identifiers out of PR metadata.')
  for (const heading of ['Summary', 'Verification']) {
    if (
      !(pr.body ?? '')
        .split('\n')
        .some((line) => line.replace(/^#+\s*/, '').trim() === heading)
    )
      errors.push(`PR body requires: ${heading}`)
  }
  const domains = new Set(
    files.map(({ filename }) => filename.split('/').slice(0, 2).join('/'))
  )
  const multiPhase =
    files.length > 40 && domains.size >= 3 && pr.additions + pr.deletions > 2000
  const integrationApproved =
    pr.labels.some(({ name }) => name === 'integration-pr') &&
    (pr.head.ref.startsWith('feature/') || pr.head.ref === 'develop')
  if (pr.base.ref === 'main' && multiPhase && !integrationApproved)
    errors.push(
      'This appears to be multi-phase feature work. Use a feature integration branch and phase PRs. Final integration PRs require the maintainer-controlled integration-pr label.'
    )
  if (
    files.some(({ filename }) => filename === 'pnpm-lock.yaml') &&
    !files.some(({ filename }) => filename.endsWith('package.json'))
  )
    warnings.push(
      'Lockfile changes have no manifest changes; inspect for environment-induced churn.'
    )
  return {
    valid: errors.length === 0,
    titleValid: conventional.test(pr.title),
    bodyComplete: !errors.some((error) =>
      error.startsWith('PR body requires:')
    ),
    internalIdsAbsent: !errors.includes(
      'Keep internal Projects identifiers out of PR metadata.'
    ),
    baseValid: !errors.some((error) => error.startsWith('This appears')),
    lockfileNoiseSuspected: warnings.length > 0,
    base: pr.base.ref,
    integrationBranchRequired: multiPhase,
    integrationApproved,
    errors,
    warnings,
    reviewRequirements:
      'Latest-head configured AI review is required; repository checks apply unless explicitly waived by the user.',
  }
}

async function main() {
  let input
  if (process.argv[2] === '--input')
    input = JSON.parse(await readFile(process.argv[3], 'utf8'))
  else {
    const event = JSON.parse(
      await readFile(process.env.GITHUB_EVENT_PATH, 'utf8')
    )
    const repository = process.env.GITHUB_REPOSITORY
    const number = event.pull_request.number
    const gh = (path) =>
      JSON.parse(
        execFileSync('gh', ['api', path], {
          encoding: 'utf8',
          // A page of 100 files carries every patch, which passes the 1 MB
          // default for large generated changes.
          maxBuffer: 256 * 1024 * 1024,
        })
      )
    const pr = gh(`repos/${repository}/pulls/${number}`)
    const files = []
    for (let page = 1; ; page++) {
      const batch = gh(
        `repos/${repository}/pulls/${number}/files?per_page=100&page=${page}`
      )
      files.push(...batch)
      if (batch.length < 100) break
    }
    input = { pr, files }
  }
  const result = checkPrPolicy(input.pr, input.files)
  console.log(JSON.stringify(result, null, 2))
  if (!result.valid) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main()
