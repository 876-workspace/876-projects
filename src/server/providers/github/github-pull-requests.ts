import { z } from 'zod'
import {
  GitHubProviderError,
  installationToken,
  request,
} from './github-issues.js'

/**
 * GitHub pull request transport and payload shapes. Webhook payloads and REST
 * responses share these schemas, so both paths normalize to the same data.
 * Review and comment text is never part of the normalized output.
 */

const timestamp = z.iso
  .datetime({ offset: true })
  .transform((value) => Math.floor(Date.parse(value) / 1000))
const sha = z.string().regex(/^[a-f0-9]{40,64}$/)
const branch = z.string().trim().min(1).max(255)
const count = z.number().int().nonnegative().max(2_000_000_000)

const accountSchema = z
  .object({
    login: z.string().min(1).max(100),
    id: z.number().int().positive().optional(),
    type: z.string().max(40).optional(),
  })
  .transform((account) => ({
    login: account.login,
    githubUserId: account.id === undefined ? null : String(account.id),
    bot: account.type === 'Bot' || account.login.endsWith('[bot]'),
  }))
export type GitHubAccount = z.output<typeof accountSchema>

const MERGEABLE_STATES = [
  'clean',
  'blocked',
  'unstable',
  'dirty',
  'behind',
  'draft',
] as const
/** Unknown or absent values return null so a known value is never overwritten. */
function normalizeMergeableState(value: string | null | undefined) {
  return (MERGEABLE_STATES as readonly string[]).includes(value ?? '')
    ? (value as (typeof MERGEABLE_STATES)[number])
    : null
}

export const githubPullRequestSchema = z
  .object({
    number: z.number().int().positive().refine(Number.isSafeInteger),
    html_url: z.url(),
    title: z.string().max(2000).optional(),
    body: z.string().nullable().optional(),
    state: z.enum(['open', 'closed']),
    draft: z.boolean().optional(),
    merged: z.boolean().optional(),
    merged_at: timestamp.nullable().optional(),
    closed_at: timestamp.nullable().optional(),
    created_at: timestamp.optional(),
    updated_at: timestamp,
    merge_commit_sha: sha.nullable().optional(),
    user: accountSchema.nullable().optional(),
    head: z.object({ sha, ref: branch }),
    base: z.object({ sha, ref: branch }),
    additions: count.optional(),
    deletions: count.optional(),
    changed_files: count.optional(),
    requested_reviewers: z.array(accountSchema).max(100).optional(),
    requested_teams: z
      .array(z.object({ slug: z.string().min(1).max(100) }))
      .max(100)
      .optional(),
    mergeable: z.boolean().nullable().optional(),
    mergeable_state: z.string().max(40).nullable().optional(),
    labels: z.array(z.object({ name: z.string().max(100) })).max(100).optional(),
  })
  .transform(({ body, ...pr }) => ({
    snapshot: {
      number: pr.number,
      url: pr.html_url,
      title: pr.title?.slice(0, 300),
      // A PR closed with the `externally-merged` label was merged elsewhere.
      state:
        pr.merged === true ||
        pr.merged_at ||
        (pr.state === 'closed' &&
          (pr.labels ?? []).some((label) => label.name === 'externally-merged'))
          ? ('merged' as const)
          : pr.state,
      draft: pr.draft ?? false,
      authorLogin: pr.user?.login ?? null,
      authorIsBot: pr.user?.bot ?? false,
      authorGithubUserId: pr.user?.githubUserId ?? null,
      baseBranch: pr.base.ref,
      headBranch: pr.head.ref,
      headSha: pr.head.sha,
      baseSha: pr.base.sha,
      mergeCommitSha: pr.merge_commit_sha ?? null,
      additions: pr.additions ?? null,
      deletions: pr.deletions ?? null,
      changedFiles: pr.changed_files ?? null,
      requestedReviewers: pr.requested_reviewers ?? [],
      requestedTeams: (pr.requested_teams ?? []).map((team) => team.slug),
      mergeable: pr.mergeable ?? null,
      mergeableState: normalizeMergeableState(pr.mergeable_state),
      updatedAt: pr.updated_at,
      openedAt: pr.created_at ?? null,
      closedAt: pr.closed_at ?? null,
      mergedAt: pr.merged_at ?? null,
    },
    /** Transient: callers extract identifiers immediately and never persist it. */
    bodyForMentionExtraction: body ?? null,
  }))
export type GitHubPullRequest = z.output<typeof githubPullRequestSchema>
export type PullRequestSnapshotData = GitHubPullRequest['snapshot']

export const REVIEW_STATES = [
  'APPROVED',
  'CHANGES_REQUESTED',
  'COMMENTED',
  'DISMISSED',
] as const
export type ReviewState = (typeof REVIEW_STATES)[number]

/** State, author and timestamp only; the review body is never read. */
export const githubReviewSchema = z
  .object({
    id: z.number().int().positive(),
    user: accountSchema.nullable(),
    state: z.string().transform((value) => value.toUpperCase()),
    submitted_at: timestamp.nullable().optional(),
  })
  .transform((review) => ({
    id: String(review.id),
    account: review.user,
    state: review.state,
    submittedAt: review.submitted_at ?? null,
  }))
export type GitHubReview = z.output<typeof githubReviewSchema>
export const isReviewState = (value: string): value is ReviewState =>
  (REVIEW_STATES as readonly string[]).includes(value)

function httpsUrl(value: string | null | undefined) {
  if (!value) return null
  try {
    return new URL(value).protocol === 'https:' ? value : null
  } catch {
    return null
  }
}

export type CheckState = 'PENDING' | 'PASSING' | 'FAILING' | 'CANCELLED'

export function checkStateOf(
  status: string,
  conclusion: string | null | undefined
): CheckState {
  if (status !== 'completed') return 'PENDING'
  if (conclusion === 'cancelled') return 'CANCELLED'
  if (
    conclusion === 'success' ||
    conclusion === 'neutral' ||
    conclusion === 'skipped'
  )
    return 'PASSING'
  return 'FAILING'
}

const pullRequestRefs = z
  .array(z.object({ number: z.number().int().positive() }))
  .max(20)
  .optional()

export const githubCheckRunSchema = z
  .object({
    id: z.number().int().positive(),
    name: z.string().min(1).max(500),
    head_sha: sha,
    status: z.string(),
    conclusion: z.string().nullable().optional(),
    started_at: timestamp.nullable().optional(),
    completed_at: timestamp.nullable().optional(),
    html_url: z.string().max(2000).nullable().optional(),
    pull_requests: pullRequestRefs,
  })
  .transform((run) => ({
    kind: 'check-run' as const,
    externalId: String(run.id),
    name: run.name.slice(0, 200),
    headSha: run.head_sha,
    state: checkStateOf(run.status, run.conclusion),
    url: httpsUrl(run.html_url),
    observedAt: run.completed_at ?? run.started_at ?? null,
    pullRequestNumbers: (run.pull_requests ?? []).map((pr) => pr.number),
  }))

export const githubCheckSuiteSchema = z
  .object({
    id: z.number().int().positive(),
    head_sha: sha,
    status: z.string().nullable(),
    conclusion: z.string().nullable().optional(),
    updated_at: timestamp.nullable().optional(),
    app: z
      .object({ name: z.string().max(200) })
      .nullable()
      .optional(),
    pull_requests: pullRequestRefs,
  })
  .transform((suite) => ({
    kind: 'check-suite' as const,
    externalId: String(suite.id),
    name: (suite.app?.name ?? 'Check suite').slice(0, 200),
    headSha: suite.head_sha,
    state: checkStateOf(suite.status ?? 'queued', suite.conclusion),
    url: null,
    observedAt: suite.updated_at ?? null,
    pullRequestNumbers: (suite.pull_requests ?? []).map((pr) => pr.number),
  }))
export type GitHubCheck =
  | z.output<typeof githubCheckRunSchema>
  | z.output<typeof githubCheckSuiteSchema>

const commitStatusSchema = z.object({
  statuses: z
    .array(
      z.object({
        id: z.number().int().positive(),
        context: z.string().min(1).max(500),
        state: z.string(),
        updated_at: timestamp.nullable().optional(),
        target_url: z.string().max(2000).nullable().optional(),
      })
    )
    .max(100),
})

const remoteRepositorySchema = z.object({
  id: z.number().int().positive(),
  full_name: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
  default_branch: z.string().max(255),
  private: z.boolean(),
  archived: z.boolean(),
})

export const MAX_CHANGED_FILES = 300
const FILES_PER_PAGE = 100

const changedFileSchema = z
  .object({
    filename: z.string().min(1).max(1000),
    status: z.string().min(1).max(40),
    additions: count,
    deletions: count,
    previous_filename: z.string().max(1000).optional(),
  })
  .transform((file) => ({
    filename: file.filename,
    status: file.status,
    additions: file.additions,
    deletions: file.deletions,
    previousFilename: file.previous_filename ?? null,
  }))

export type MergeMethod = 'merge' | 'squash' | 'rebase'

const MAX_REVIEW_PAGES = 5
const MAX_CHECK_PAGES = 3

export type GitHubCodeConnection = {
  installationId: string
  githubRepositoryId: string
}

/**
 * Read-only pull request transport for one connected repository. Rate limits
 * surface as `projects/github-rate-limited`; an uninstalled App surfaces as
 * `projects/github-integration-removed`.
 */
export async function createGitHubCodeProvider(
  connection: GitHubCodeConnection
) {
  let credential: Awaited<ReturnType<typeof installationToken>>
  try {
    credential = await installationToken(
      connection.installationId,
      connection.githubRepositoryId
    )
  } catch (error) {
    if (
      error instanceof GitHubProviderError &&
      error.code === 'projects/github-issue-not-found'
    )
      throw new GitHubProviderError('projects/github-integration-removed')
    throw error
  }
  const get = (path: string) => request(path, credential.token)
  const remote = remoteRepositorySchema.safeParse(
    await get(
      `/repositories/${encodeURIComponent(connection.githubRepositoryId)}`
    )
  )
  if (!remote.success)
    throw new GitHubProviderError('projects/github-invalid-response')
  if (String(remote.data.id) !== connection.githubRepositoryId)
    throw new GitHubProviderError('projects/github-repository-unauthorized')
  const root = `/repos/${remote.data.full_name
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`
  const repository = {
    fullName: remote.data.full_name,
    defaultBranch: remote.data.default_branch,
    isPrivate: remote.data.private,
    isArchived: remote.data.archived,
  }
  return {
    repository,
    /** Creates `name` from the head of `base`. An existing branch is a typed conflict. */
    async createBranch(name: string, base: string) {
      const baseRef = z
        .object({ object: z.object({ sha }) })
        .safeParse(
          await get(
            `${root}/git/ref/heads/${base.split('/').map(encodeURIComponent).join('/')}`
          )
        )
      if (!baseRef.success)
        throw new GitHubProviderError('projects/github-invalid-response')
      try {
        await request(`${root}/git/refs`, credential.token, 'POST', {
          ref: `refs/heads/${name}`,
          sha: baseRef.data.object.sha,
        })
      } catch (error) {
        if (
          error instanceof GitHubProviderError &&
          error.code === 'projects/github-validation-failed'
        )
          throw new GitHubProviderError('projects/github-branch-exists')
        throw error
      }
      return { sha: baseRef.data.object.sha }
    },
    /** Marker-bearing comments on a pull request, newest page only; bodies are matched, not stored. */
    async findCommentWithMarker(number: number, marker: string) {
      const parsed = z
        .array(z.object({ id: z.number().int().positive(), body: z.string().nullable() }))
        .safeParse(
          await get(`${root}/issues/${number}/comments?per_page=100&sort=created&direction=desc`)
        )
      if (!parsed.success)
        throw new GitHubProviderError('projects/github-invalid-response')
      const found = parsed.data.find((comment) => comment.body?.includes(marker))
      return found ? String(found.id) : null
    },
    async createComment(number: number, body: string) {
      const parsed = z
        .object({ id: z.number().int().positive() })
        .safeParse(
          await request(`${root}/issues/${number}/comments`, credential.token, 'POST', { body })
        )
      if (!parsed.success)
        throw new GitHubProviderError('projects/github-invalid-response', true)
      return String(parsed.data.id)
    },
    async closePullRequest(number: number) {
      await request(`${root}/pulls/${number}`, credential.token, 'PATCH', {
        state: 'closed',
      })
    },
    async getPullRequest(number: number) {
      if (!Number.isSafeInteger(number) || number <= 0)
        throw new GitHubProviderError('projects/github-validation-failed')
      let raw: unknown
      try {
        raw = await get(`${root}/pulls/${number}`)
      } catch (error) {
        if (
          error instanceof GitHubProviderError &&
          error.code === 'projects/github-issue-not-found'
        )
          throw new GitHubProviderError(
            'projects/github-pull-request-not-found'
          )
        throw error
      }
      const parsed = githubPullRequestSchema.safeParse(raw)
      if (!parsed.success)
        throw new GitHubProviderError('projects/github-invalid-response')
      return parsed.data
    },
    /** GitHub's current permission for a login; false when it cannot be confirmed. */
    async hasWriteAccess(login: string) {
      if (!/^[A-Za-z0-9-]{1,39}(\[bot\])?$/.test(login)) return false
      try {
        const parsed = z
          .object({ permission: z.string() })
          .safeParse(
            await get(
              `${root}/collaborators/${encodeURIComponent(login)}/permission`
            )
          )
        return (
          parsed.success &&
          ['admin', 'maintain', 'write'].includes(parsed.data.permission)
        )
      } catch (error) {
        if (
          error instanceof GitHubProviderError &&
          (error.code === 'projects/github-issue-not-found' ||
            error.code === 'projects/github-permission-required')
        )
          return false
        throw error
      }
    },
    /** Names and counts only, never patches. Capped at 300 files. */
    async listChangedFiles(number: number, totalHint: number | null) {
      const files: z.output<typeof changedFileSchema>[] = []
      let lastPageFull = false
      for (let page = 1; page * FILES_PER_PAGE <= MAX_CHANGED_FILES; page++) {
        const parsed = z
          .array(changedFileSchema)
          .safeParse(
            await get(
              `${root}/pulls/${number}/files?per_page=${FILES_PER_PAGE}&page=${page}`
            )
          )
        if (!parsed.success)
          throw new GitHubProviderError('projects/github-invalid-response')
        files.push(...parsed.data)
        lastPageFull = parsed.data.length === FILES_PER_PAGE
        if (!lastPageFull) break
      }
      return {
        files,
        truncated:
          lastPageFull &&
          files.length >= MAX_CHANGED_FILES &&
          (totalHint === null || totalHint > MAX_CHANGED_FILES),
      }
    },
    /**
     * Merges only if the head is still `sha` (GitHub rejects a moved head with
     * 409). 405 means GitHub considers the pull request not mergeable.
     */
    async merge(number: number, expectedSha: string, method: MergeMethod) {
      let response: Response
      try {
        response = await fetch(
          `https://api.github.com${root}/pulls/${number}/merge`,
          {
            method: 'PUT',
            redirect: 'error',
            signal: AbortSignal.timeout(20000),
            headers: {
              authorization: `Bearer ${credential.token}`,
              accept: 'application/vnd.github+json',
              'X-GitHub-Api-Version': '2026-03-10',
              'content-type': 'application/json',
            },
            body: JSON.stringify({ sha: expectedSha, merge_method: method }),
          }
        )
      } catch {
        throw new GitHubProviderError('projects/github-unavailable', true)
      }
      if (response.status === 409)
        throw new GitHubProviderError('projects/github-merge-head-changed')
      if (response.status === 405) {
        const detail = z
          .object({ message: z.string() })
          .safeParse(await response.json().catch(() => null))
        throw new GitHubProviderError(
          detail.success &&
            /(merge commits|squash|rebase|merge method).*not allowed/i.test(
              detail.data.message
            )
            ? 'projects/github-merge-method-not-allowed'
            : 'projects/github-merge-not-allowed'
        )
      }
      if (response.status === 401 || response.status === 403)
        throw new GitHubProviderError('projects/github-permission-required')
      if (response.status === 404)
        throw new GitHubProviderError('projects/github-pull-request-not-found')
      if (response.status === 422)
        throw new GitHubProviderError('projects/github-validation-failed')
      if (response.status === 429)
        throw new GitHubProviderError('projects/github-rate-limited')
      if (!response.ok)
        throw new GitHubProviderError('projects/github-unavailable', true)
      const parsed = z
        .object({ merged: z.boolean(), sha: sha.optional() })
        .safeParse(await response.json().catch(() => null))
      if (!parsed.success || !parsed.data.merged)
        throw new GitHubProviderError('projects/github-merge-not-allowed')
      return { mergeCommitSha: parsed.data.sha ?? null }
    },
    async listReviews(number: number) {
      const reviews: GitHubReview[] = []
      for (let page = 1; page <= MAX_REVIEW_PAGES; page++) {
        const parsed = z
          .array(githubReviewSchema)
          .safeParse(
            await get(
              `${root}/pulls/${number}/reviews?per_page=100&page=${page}`
            )
          )
        if (!parsed.success)
          throw new GitHubProviderError('projects/github-invalid-response')
        reviews.push(...parsed.data)
        if (parsed.data.length < 100) break
      }
      return reviews
    },
    /** Check runs plus legacy commit statuses for one commit. */
    async listChecks(headSha: string) {
      if (!sha.safeParse(headSha).success)
        throw new GitHubProviderError('projects/github-validation-failed')
      const checks: Exclude<GitHubCheck, { kind: 'check-suite' }>[] = []
      for (let page = 1; page <= MAX_CHECK_PAGES; page++) {
        const parsed = z
          .object({ check_runs: z.array(githubCheckRunSchema) })
          .safeParse(
            await get(
              `${root}/commits/${headSha}/check-runs?per_page=100&page=${page}`
            )
          )
        if (!parsed.success)
          throw new GitHubProviderError('projects/github-invalid-response')
        checks.push(...parsed.data.check_runs)
        if (parsed.data.check_runs.length < 100) break
      }
      const statuses = commitStatusSchema.safeParse(
        await get(`${root}/commits/${headSha}/status`)
      )
      if (!statuses.success)
        throw new GitHubProviderError('projects/github-invalid-response')
      return {
        checks,
        statuses: statuses.data.statuses.map((status) => ({
          kind: 'status' as const,
          externalId: String(status.id),
          name: status.context.slice(0, 200),
          url: httpsUrl(status.target_url),
          headSha,
          state:
            status.state === 'success'
              ? ('PASSING' as const)
              : status.state === 'pending'
                ? ('PENDING' as const)
                : ('FAILING' as const),
          observedAt: status.updated_at ?? null,
          pullRequestNumbers: [] as number[],
        })),
      }
    },
  }
}
