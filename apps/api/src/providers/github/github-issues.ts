import { importPKCS8, SignJWT } from 'jose'
import { z } from 'zod'
import type { ExternalIssue } from '@876/projects/external-work-items'
import type { ProjectsErrorCode } from '../../http/errors.js'
import type {
  AuthorizedExternalRepository,
  ExternalIssueProvider,
  PullRequestChangedFile,
} from '../../types/external-issue-provider.js'

export class GitHubProviderError extends Error {
  constructor(
    readonly code: ProjectsErrorCode,
    readonly resultUnknown = false,
    /** Unix seconds when a rate limit lifts, when GitHub said so. */
    readonly resetAt: number | null = null
  ) {
    super(code)
  }
}

const repositorySchema = z.object({
  id: z.number().int().positive(),
  full_name: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
  default_branch: z.string(),
})
const typeSchema = z.object({
  id: z.number().int().positive(),
  node_id: z.string(),
  name: z.string(),
})
const issueSchema = z.object({
  id: z.number().int().positive(),
  number: z.number().int().positive(),
  node_id: z.string(),
  title: z.string(),
  body: z.string().nullable(),
  state: z.enum(['open', 'closed']),
  html_url: z.url({ protocol: /^https$/, hostname: /^github\.com$/ }),
  updated_at: z.iso.datetime(),
  labels: z.array(z.object({ name: z.string() })),
  type: typeSchema.nullable().optional(),
  pull_request: z.unknown().optional(),
  assignee: z
    .object({ id: z.number().int().positive(), login: z.string() })
    .nullable()
    .optional(),
  assignees: z
    .array(z.object({ id: z.number().int().positive(), login: z.string() }))
    .optional(),
  milestone: z
    .object({
      id: z.number().int(),
      number: z.number().int(),
      title: z.string(),
    })
    .nullable()
    .optional(),
  parent: z
    .object({
      id: z.number().int().optional(),
      number: z.number().int(),
    })
    .nullable()
    .optional(),
})
const rawCommentSchema = z.object({
  id: z.number().int().positive(),
  body: z.string().nullable().optional(),
  user: z
    .object({ id: z.number().int().positive(), login: z.string() })
    .nullable()
    .optional(),
  created_at: z.string(),
})
const tokenSchema = z.object({
  token: z.string(),
  permissions: z.record(z.string(), z.string()),
})

export async function request(
  path: string,
  token: string,
  method = 'GET',
  body?: unknown,
  signal?: AbortSignal
): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(`https://api.github.com${path}`, {
      method,
      redirect: 'error',
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(15000)])
        : AbortSignal.timeout(15000),
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2026-03-10',
        'content-type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  } catch {
    throw new GitHubProviderError(
      'projects/github-unavailable',
      method !== 'GET'
    )
  }
  if (!response.ok) {
    const retryAfter = Number(response.headers.get('retry-after'))
    const rateReset = Number(response.headers.get('x-ratelimit-reset'))
    const resetAt =
      Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.floor(Date.now() / 1000) + retryAfter
        : Number.isFinite(rateReset) && rateReset > 0
          ? rateReset
          : null
    if (response.status === 403) {
      const detail = z
        .object({ message: z.string() })
        .safeParse(await response.json().catch(() => null))
      if (
        detail.success &&
        /secondary rate limit|rate limit exceeded/i.test(detail.data.message)
      )
        throw new GitHubProviderError(
          'projects/github-rate-limited',
          false,
          resetAt
        )
    }
    if (
      response.status === 429 ||
      response.headers.get('x-ratelimit-remaining') === '0' ||
      (response.status === 403 && response.headers.has('retry-after'))
    )
      throw new GitHubProviderError(
        'projects/github-rate-limited',
        false,
        resetAt
      )
    if (response.status === 401 || response.status === 403)
      throw new GitHubProviderError('projects/github-permission-required')
    if (response.status === 404)
      throw new GitHubProviderError('projects/github-issue-not-found')
    if (response.status === 422)
      throw new GitHubProviderError('projects/github-validation-failed')
    throw new GitHubProviderError(
      'projects/github-unavailable',
      method !== 'GET'
    )
  }
  try {
    return await response.json()
  } catch {
    throw new GitHubProviderError(
      'projects/github-invalid-response',
      method !== 'GET'
    )
  }
}

async function appToken() {
  const appId = process.env.PROJECTS_GITHUB_APP_ID
  const privateKey = process.env.PROJECTS_GITHUB_APP_PRIVATE_KEY
  if (!appId || !privateKey)
    throw new GitHubProviderError('projects/github-not-configured')
  const key = await importPKCS8(
    privateKey.replace(/\\n/g, '\n'),
    'RS256'
  ).catch(() => {
    throw new GitHubProviderError('projects/github-not-configured')
  })
  return new SignJWT({})
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer(appId)
    .setIssuedAt(Math.floor(Date.now() / 1000) - 60)
    .setExpirationTime(Math.floor(Date.now() / 1000) + 540)
    .sign(key)
}

export async function inspectGitHubInstallation(installationId: string) {
  const raw = await request(
    `/app/installations/${encodeURIComponent(installationId)}`,
    await appToken()
  )
  const parsed = z
    .object({
      id: z.number().int().positive().positive(),
      account: z.object({
        id: z.number().int().positive().positive(),
        login: z.string(),
      }),
    })
    .safeParse(raw)
  if (!parsed.success || String(parsed.data.id) !== installationId)
    throw new GitHubProviderError('projects/github-invalid-response')
  return {
    accountId: String(parsed.data.account.id),
    accountLogin: parsed.data.account.login,
  }
}

export async function installationToken(
  installationId: string,
  repositoryId: string
) {
  const jwt = await appToken()
  const raw = await request(
    `/app/installations/${encodeURIComponent(installationId)}/access_tokens`,
    jwt,
    'POST',
    {
      repository_ids: [Number(repositoryId)],
    }
  )
  const parsed = tokenSchema.safeParse(raw)
  if (!parsed.success)
    throw new GitHubProviderError('projects/github-invalid-response')
  return parsed.data
}

function normalizeIssue(
  raw: unknown,
  repository: AuthorizedExternalRepository
): ExternalIssue {
  const parsed = issueSchema.safeParse(raw)
  if (!parsed.success)
    throw new GitHubProviderError('projects/github-invalid-response')
  const issue = parsed.data
  if (issue.pull_request !== undefined)
    throw new GitHubProviderError('projects/github-validation-failed')
  return {
    provider: 'github',
    externalId: String(issue.id),
    number: issue.number,
    nodeId: issue.node_id,
    repositoryId: repository.id,
    repository: repository.name,
    title: issue.title,
    body: issue.body ?? '',
    state: issue.state,
    type: issue.type?.name ?? null,
    typeId: issue.type?.node_id ?? null,
    url: issue.html_url,
    updatedAt: Math.floor(Date.parse(issue.updated_at) / 1000),
    labels: issue.labels.map((label) => label.name),
    assignee: issue.assignee
      ? { id: String(issue.assignee.id), login: issue.assignee.login }
      : null,
    assignees: issue.assignees?.map((a) => ({
      id: String(a.id),
      login: a.login,
    })),
    milestone: issue.milestone
      ? {
          id: String(issue.milestone.id),
          number: issue.milestone.number,
          title: issue.milestone.title,
        }
      : null,
    parent: issue.parent
      ? {
          id:
            issue.parent.id !== undefined ? String(issue.parent.id) : undefined,
          number: issue.parent.number,
        }
      : null,
  }
}

const pullRequestFileSchema = z
  .object({
    filename: z.string().min(1),
    status: z.string().min(1),
    previous_filename: z.string().min(1).optional(),
    changes: z.number().int().nonnegative().optional(),
  })
  .superRefine((file, context) => {
    if (file.status === 'renamed' && file.changes === undefined)
      context.addIssue({
        code: 'custom',
        message: 'A renamed file must include its change count.',
      })
    if (file.status === 'renamed' && file.previous_filename === undefined)
      context.addIssue({
        code: 'custom',
        message: 'A renamed file must include its previous path.',
      })
  })

// Documented ceiling for List pull request files (verified against
// https://docs.github.com/en/rest/pulls/pulls 2026-10-17): responses
// include a maximum of 3000 files, paginated at up to 100 per page, and
// require "Pull requests" read permission. Anything beyond the ceiling
// fails closed instead of silently truncating the change set.
const MAX_PULL_REQUEST_FILES = 3000
const PULL_REQUEST_FILES_PER_PAGE = 100

function normalizePullRequestFile(raw: unknown): PullRequestChangedFile {
  const parsed = pullRequestFileSchema.safeParse(raw)
  if (!parsed.success)
    throw new GitHubProviderError('projects/github-invalid-response')
  const file = parsed.data
  // Normalize once at the provider boundary; unknown GitHub statuses map
  // to modified so impact resolution reviews the path instead of hiding it.
  if (file.status === 'added') return { path: file.filename, status: 'added' }
  if (file.status === 'removed')
    return { path: file.filename, status: 'deleted' }
  if (file.status === 'renamed')
    return {
      path: file.filename,
      ...(file.previous_filename ? { oldPath: file.previous_filename } : {}),
      status: file.changes && file.changes > 0 ? 'renamed-edited' : 'renamed',
    }
  return { path: file.filename, status: 'modified' }
}

async function listPullRequestFiles(
  token: string,
  root: string,
  pullRequestNumber: number,
  signal?: AbortSignal
): Promise<PullRequestChangedFile[]> {
  if (!Number.isSafeInteger(pullRequestNumber) || pullRequestNumber <= 0)
    throw new GitHubProviderError('projects/github-validation-failed')
  const files: PullRequestChangedFile[] = []
  for (let page = 1; ; page++) {
    const raw = await request(
      `${root}/pulls/${pullRequestNumber}/files?per_page=${PULL_REQUEST_FILES_PER_PAGE}&page=${page}`,
      token,
      'GET',
      undefined,
      signal
    )
    const parsed = z.array(pullRequestFileSchema).safeParse(raw)
    if (!parsed.success)
      throw new GitHubProviderError('projects/github-invalid-response')
    for (const entry of parsed.data) {
      if (files.length >= MAX_PULL_REQUEST_FILES)
        throw new GitHubProviderError('projects/github-invalid-response')
      files.push(normalizePullRequestFile(entry))
    }
    if (parsed.data.length < PULL_REQUEST_FILES_PER_PAGE) break
  }
  // The endpoint caps responses at the documented ceiling without marking
  // truncation, so reaching the ceiling is itself overflow: fail closed
  // rather than reconciling Docs over a silently truncated change set.
  if (files.length >= MAX_PULL_REQUEST_FILES)
    throw new GitHubProviderError('projects/github-invalid-response')
  return files
}

/** One bounded observation; a moving head is retried rather than cached as truth. */
export async function observeGitHubPullRequest(
  connection: {
    installationId: string
    githubRepositoryId: string
    fullName: string
  },
  number: number,
  signal: AbortSignal
) {
  if (!Number.isSafeInteger(number) || number <= 0)
    throw new GitHubProviderError('projects/github-validation-failed')
  const credential = await installationToken(
    connection.installationId,
    connection.githubRepositoryId
  )
  const remote = repositorySchema.parse(
    await request(
      `/repositories/${encodeURIComponent(connection.githubRepositoryId)}`,
      credential.token,
      'GET',
      undefined,
      signal
    )
  )
  if (
    String(remote.id) !== connection.githubRepositoryId ||
    remote.full_name !== connection.fullName
  )
    throw new GitHubProviderError('projects/github-repository-unauthorized')
  const root = `/repos/${remote.full_name.split('/').map(encodeURIComponent).join('/')}`
  const schema = z.object({
    head: z.object({
      sha: z.string().regex(/^[a-f0-9]{40,64}$/),
      ref: z.string().trim().min(1).max(255),
    }),
    base: z.object({
      sha: z.string().regex(/^[a-f0-9]{40,64}$/),
      ref: z.string().trim().min(1).max(255),
    }),
  })
  const before = schema.parse(
    await request(
      `${root}/pulls/${number}`,
      credential.token,
      'GET',
      undefined,
      signal
    )
  )
  const paths = await listPullRequestFiles(
    credential.token,
    root,
    number,
    signal
  )
  const after = schema.parse(
    await request(
      `${root}/pulls/${number}`,
      credential.token,
      'GET',
      undefined,
      signal
    )
  )
  if (
    before.head.sha !== after.head.sha ||
    before.head.ref !== after.head.ref ||
    before.base.sha !== after.base.sha ||
    before.base.ref !== after.base.ref
  )
    throw new GitHubProviderError('projects/github-unavailable')
  return {
    headRevision: after.head.sha,
    headBranch: after.head.ref,
    baseRevision: after.base.sha,
    baseBranch: after.base.ref,
    paths,
  }
}

export async function createGitHubIssueProvider(connection: {
  installationId: string
  githubRepositoryId: string
}): Promise<ExternalIssueProvider> {
  const credential = await installationToken(
    connection.installationId,
    connection.githubRepositoryId
  )
  const rawRepository = repositorySchema.safeParse(
    await request(
      `/repositories/${encodeURIComponent(connection.githubRepositoryId)}`,
      credential.token
    )
  )
  if (!rawRepository.success)
    throw new GitHubProviderError('projects/github-invalid-response')
  const remote = rawRepository.data
  if (String(remote.id) !== connection.githubRepositoryId)
    throw new GitHubProviderError('projects/github-repository-unauthorized')
  const root = `/repos/${remote.full_name.split('/').map(encodeURIComponent).join('/')}`
  const issuesPermission = credential.permissions.issues
  let issueTypes: { id: string; name: string }[] = []
  let typesReadable = true
  try {
    const parsed = z
      .array(typeSchema)
      .safeParse(await request(`${root}/issue-types`, credential.token))
    if (!parsed.success)
      throw new GitHubProviderError('projects/github-invalid-response')
    issueTypes = parsed.data.map((type) => ({
      id: type.node_id,
      name: type.name,
    }))
  } catch (error) {
    if (
      !(error instanceof GitHubProviderError) ||
      ![
        'projects/github-permission-required',
        'projects/github-issue-not-found',
      ].includes(error.code)
    )
      throw error
    typesReadable = false
  }
  const repository: AuthorizedExternalRepository = {
    id: String(remote.id),
    name: remote.full_name,
    defaultBranch: remote.default_branch,
    issueTypes,
    capabilities: {
      issues: {
        read: issuesPermission === 'read' || issuesPermission === 'write',
        write: issuesPermission === 'write',
      },
      issueTypes: {
        read: typesReadable,
        write:
          typesReadable &&
          issuesPermission === 'write' &&
          issueTypes.length > 0,
      },
      issueFields: { read: false, write: false },
    },
  }
  const read = async (path: string) =>
    normalizeIssue(await request(path, credential.token), repository)
  return {
    repository,
    getIssue: (number) => read(`${root}/issues/${number}`),
    listPullRequestFiles: (pullRequestNumber) =>
      listPullRequestFiles(credential.token, root, pullRequestNumber),
    async searchIssues(title) {
      // Search open and closed issues; similarity is a candidate, never identity.
      const terms = title
        .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
        .trim()
        .split(/\s+/)
        .slice(0, 8)
        .join(' ')
      const q = `repo:${remote.full_name} is:issue in:title ${terms}`
      const parsed = z
        .object({ items: z.array(issueSchema) })
        .safeParse(
          await request(
            `/search/issues?q=${encodeURIComponent(q)}&per_page=20`,
            credential.token
          )
        )
      if (!parsed.success)
        throw new GitHubProviderError('projects/github-invalid-response')
      return parsed.data.items
        .filter((item) => item.pull_request === undefined)
        .map((item) => normalizeIssue(item, repository))
    },
    async recoverPublication(token, since) {
      // Repository listing avoids relying on eventually indexed GitHub search.
      const marker = `876-projects-publication: ${token};`
      for (let page = 1; page <= 100; page++) {
        const raw = await request(
          `${root}/issues?state=all&since=${encodeURIComponent(new Date((since - 120) * 1000).toISOString())}&per_page=100&page=${page}`,
          credential.token
        )
        const parsed = z.array(issueSchema).safeParse(raw)
        if (!parsed.success)
          throw new GitHubProviderError('projects/github-invalid-response')
        const matches = parsed.data.filter(
          (item) =>
            item.pull_request === undefined && item.body?.includes(marker)
        )
        if (matches.length > 1)
          throw new GitHubProviderError('projects/github-publication-conflict')
        if (matches[0]) return normalizeIssue(matches[0], repository)
        if (parsed.data.length < 100) return null
      }
      throw new GitHubProviderError('projects/github-publication-pending')
    },
    async createIssue(title, body) {
      if (!repository.capabilities.issues.write)
        throw new GitHubProviderError('projects/github-permission-required')
      const raw = await request(`${root}/issues`, credential.token, 'POST', {
        title,
        body,
      })
      try {
        return normalizeIssue(raw, repository)
      } catch {
        throw new GitHubProviderError('projects/github-invalid-response', true)
      }
    },
    async updateIssue(number, input) {
      if (!repository.capabilities.issues.write)
        throw new GitHubProviderError('projects/github-permission-required')
      return normalizeIssue(
        await request(
          `${root}/issues/${number}`,
          credential.token,
          'PATCH',
          input
        ),
        repository
      )
    },
    async listIssues(options) {
      const page = options?.page ?? 1
      const perPage = options?.perPage ?? 30
      const state = options?.state ?? 'all'
      const sinceParam = options?.since
        ? `&since=${encodeURIComponent(new Date(options.since * 1000).toISOString())}`
        : ''
      const raw = await request(
        `${root}/issues?state=${state}&page=${page}&per_page=${perPage}${sinceParam}`,
        credential.token
      )
      const parsed = z.array(issueSchema).safeParse(raw)
      if (!parsed.success)
        throw new GitHubProviderError('projects/github-invalid-response')
      const issues = parsed.data
        .filter((item) => item.pull_request === undefined)
        .map((item) => normalizeIssue(item, repository))
      const hasMore = parsed.data.length >= perPage
      return {
        issues,
        hasMore,
        nextPage: hasMore ? page + 1 : undefined,
      }
    },
    async getIssueComment(commentId) {
      const raw = await request(
        `${root}/issues/comments/${commentId}`,
        credential.token
      )
      const parsed = rawCommentSchema.safeParse(raw)
      if (!parsed.success)
        throw new GitHubProviderError('projects/github-invalid-response')
      return {
        id: String(parsed.data.id),
        body: parsed.data.body ?? '',
        authorLogin: parsed.data.user?.login,
        authorGithubUserId: parsed.data.user
          ? String(parsed.data.user.id)
          : undefined,
        createdAt: Math.floor(Date.parse(parsed.data.created_at) / 1000),
      }
    },
    async listIssueComments(issueNumber, options) {
      const page = options?.page ?? 1
      const perPage = options?.perPage ?? 100
      const raw = await request(
        `${root}/issues/${issueNumber}/comments?page=${page}&per_page=${perPage}`,
        credential.token
      )
      const parsed = z.array(rawCommentSchema).safeParse(raw)
      if (!parsed.success)
        throw new GitHubProviderError('projects/github-invalid-response')
      return parsed.data.map((c) => ({
        id: String(c.id),
        body: c.body ?? '',
        authorLogin: c.user?.login,
        authorGithubUserId: c.user ? String(c.user.id) : undefined,
        createdAt: Math.floor(Date.parse(c.created_at) / 1000),
      }))
    },
    async createIssueComment(issueNumber, body) {
      if (!repository.capabilities.issues.write)
        throw new GitHubProviderError('projects/github-permission-required')
      const raw = await request(
        `${root}/issues/${issueNumber}/comments`,
        credential.token,
        'POST',
        { body }
      )
      const parsed = rawCommentSchema.safeParse(raw)
      if (!parsed.success)
        throw new GitHubProviderError('projects/github-invalid-response', true)
      return {
        id: String(parsed.data.id),
        body: parsed.data.body ?? '',
        authorLogin: parsed.data.user?.login,
        authorGithubUserId: parsed.data.user
          ? String(parsed.data.user.id)
          : undefined,
        createdAt: Math.floor(Date.parse(parsed.data.created_at) / 1000),
      }
    },
    async updateIssueComment(commentId, body) {
      if (!repository.capabilities.issues.write)
        throw new GitHubProviderError('projects/github-permission-required')
      const raw = await request(
        `${root}/issues/comments/${commentId}`,
        credential.token,
        'PATCH',
        { body }
      )
      const parsed = rawCommentSchema.safeParse(raw)
      if (!parsed.success)
        throw new GitHubProviderError('projects/github-invalid-response', true)
      return {
        id: String(parsed.data.id),
        body: parsed.data.body ?? '',
        authorLogin: parsed.data.user?.login,
        authorGithubUserId: parsed.data.user
          ? String(parsed.data.user.id)
          : undefined,
        createdAt: Math.floor(Date.parse(parsed.data.created_at) / 1000),
      }
    },
    async deleteIssueComment(commentId) {
      if (!repository.capabilities.issues.write)
        throw new GitHubProviderError('projects/github-permission-required')
      await request(
        `${root}/issues/comments/${commentId}`,
        credential.token,
        'DELETE'
      )
    },
  }
}
