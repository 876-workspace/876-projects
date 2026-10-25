import {
  formalIssueDocumentSchema,
  renderFormalIssueDocument,
  resolveGitHubIssueType,
  recommendGitHubPublication,
} from '@876/projects/formal-issue'
import type {
  ExternalIssue,
  GitHubPublicationInput,
  GitHubPublishInput,
} from '@876/projects/external-work-items'
import { getError, isProjectsError } from '../../http/errors.js'
import { GitHubProviderError } from '../../providers/github/github-issues.js'
import * as repository from './external-work-items.repository.js'
import {
  serializeConfig,
  serializeLink,
} from './external-work-items.serializers.js'
import {
  result,
  resolve,
  connectedProvider,
  selectRepository,
  hashBody,
} from './external-work-items.context.js'
async function prepare(
  organizationId: string,
  issueRef: string,
  input: GitHubPublicationInput
) {
  const resolved = await resolve(organizationId, issueRef)
  if (isProjectsError(resolved)) return resolved
  const { tenantId, issue } = resolved
  const config = serializeConfig(
    issue.projectId,
    await repository.getConfig(tenantId, issue.projectId)
  )
  if (config.publicationPolicy === 'disabled')
    return getError('projects/github-publication-disabled')
  const repositoryId = await selectRepository(
    organizationId,
    issue.projectId,
    config.primaryRepositoryId,
    input.repositoryId
  )
  if (isProjectsError(repositoryId)) return repositoryId
  if (
    input.securitySensitive ||
    issue.labels.some((label) =>
      ['security-sensitive', 'private-incident'].includes(label.name)
    )
  )
    return getError('projects/github-sensitive-content')
  const githubType = resolveGitHubIssueType(
    issue.typeKey,
    config.typeMappings,
    input.githubType
  )
  if (!githubType) return getError('projects/github-type-mapping-required')
  if (!input.document)
    return getError('projects/github-formal-document-required')
  const parsed = formalIssueDocumentSchema.safeParse(input.document)
  if (!parsed.success)
    return getError('projects/github-formal-document-required')
  const document = parsed.data
  if (document.securitySensitive)
    return getError('projects/github-sensitive-content')
  if (document.type !== githubType.toLowerCase())
    return getError('projects/github-type-mapping-required')
  const provider = await connectedProvider(tenantId, repositoryId)
  if (isProjectsError(provider)) return provider
  if (!provider.repository.capabilities.issues.read)
    return getError('projects/github-permission-required')
  const labels = [
    ...new Set(
      issue.labels.flatMap((label) =>
        Object.hasOwn(config.labelMappings, label.name)
          ? [config.labelMappings[label.name]]
          : []
      )
    ),
  ]
  const warnings: string[] = []
  if (!provider.repository.issueTypes.some((type) => type.name === githubType))
    warnings.push(
      'Native issue type is unavailable; core publication can proceed without it.'
    )
  const body = renderFormalIssueDocument(document)
  const duplicates = await provider.searchIssues(document.title)
  return {
    tenantId,
    issue,
    config,
    repositoryId,
    provider,
    document,
    githubType,
    body,
    labels,
    warnings,
    duplicates,
  }
}
export function preview(
  organizationId: string,
  issueRef: string,
  input: GitHubPublicationInput
) {
  return result(async () => {
    const p = await prepare(organizationId, issueRef, input)
    if (isProjectsError(p)) return p
    return {
      object: 'github-issue-preview' as const,
      publicationRecommendation: input.suitability
        ? recommendGitHubPublication(input.suitability)
        : {
            recommendation: 'needs-review' as const,
            reasons: [
              'Confirm independently meaningful repository work before publication.',
            ],
          },
      issueId: p.issue.id,
      repository: {
        id: p.repositoryId,
        name: p.provider.repository.name,
        defaultBranch: p.provider.repository.defaultBranch,
      },
      githubType: p.githubType,
      title: p.document.title,
      body: p.body,
      document: p.document,
      labels: p.labels,
      fields: [],
      potentialDuplicates: p.duplicates,
      warnings: p.warnings,
      policy: p.config.publicationPolicy,
      capabilities: p.provider.repository.capabilities,
    }
  })
}

export function publish(
  organizationId: string,
  issueRef: string,
  input: GitHubPublishInput
) {
  return result(async () => {
    const resolved = await resolve(organizationId, issueRef)
    if (isProjectsError(resolved)) return resolved
    const config = serializeConfig(
      resolved.issue.projectId,
      await repository.getConfig(resolved.tenantId, resolved.issue.projectId)
    )
    const selected = await selectRepository(
      organizationId,
      resolved.issue.projectId,
      config.primaryRepositoryId,
      input.repositoryId
    )
    if (isProjectsError(selected)) return selected
    const existing = await repository.list(resolved.tenantId, resolved.issue.id)
    const match = existing.find(
      (link) => link.provider === 'github' && link.repositoryId === selected
    )
    if (match)
      return { link: serializeLink(match), warnings: [], recovered: false }
    const p = await prepare(organizationId, issueRef, input)
    if (isProjectsError(p)) return p
    const reservation = await repository.reserve(
      p.tenantId,
      p.issue.id,
      p.repositoryId,
      p.document
    )
    const document = formalIssueDocumentSchema.parse(
      reservation.status === 'reserved'
        ? p.document
        : reservation.formalDocument
    )
    const body = renderFormalIssueDocument(document, reservation.token)
    let remote: ExternalIssue
    let recovered = false
    if (reservation.status !== 'reserved') {
      const found = reservation.remoteIssueNumber
        ? await p.provider.getIssue(reservation.remoteIssueNumber)
        : await p.provider.recoverPublication(
            reservation.token,
            Number(reservation.createdAt)
          )
      if (!found) return getError('projects/github-publication-pending')
      remote = found
      recovered = true
    } else {
      if (p.duplicates.length > 0 && !input.allowPossibleDuplicates)
        return getError('projects/github-possible-duplicates')
      if (!(await repository.claim(reservation.id, p.tenantId, document)))
        return getError('projects/github-publication-pending')
      try {
        remote = await p.provider.createIssue(document.title, body)
      } catch (error) {
        if (error instanceof GitHubProviderError && !error.resultUnknown)
          await repository.releaseRejected(reservation.id, p.tenantId)
        throw error
      }
      await repository.markRemote(reservation.id, p.tenantId, remote.number)
    }
    // Persist identity before optional decoration. Retrying never creates a new issue.
    const attached = await repository.attach({
      tenantId: p.tenantId,
      workItemId: p.issue.id,
      repositoryId: p.repositoryId,
      remote,
      origin: 'published-by-projects',
      actorUserId: input.actorUserId,
      publicationId: reservation.id,
      token: reservation.token,
      document,
      bodyHash: hashBody(body),
    })
    if (isProjectsError(attached)) return attached
    let row = attached
    const warnings = [...p.warnings]
    if (
      p.provider.repository.issueTypes.some(
        (type) => type.name === p.githubType
      ) ||
      p.labels.length > 0
    ) {
      try {
        remote = await p.provider.updateIssue(remote.number, {
          ...(!recovered &&
          p.provider.repository.issueTypes.some(
            (type) => type.name === p.githubType
          )
            ? {
                type:
                  document.type === 'bug'
                    ? 'Bug'
                    : document.type === 'task'
                      ? 'Task'
                      : 'Feature',
              }
            : {}),
          ...(p.labels.length
            ? { labels: [...new Set([...remote.labels, ...p.labels])] }
            : {}),
        })
        const updated = await repository.updateSnapshot(
          p.tenantId,
          p.issue.id,
          row.id,
          remote,
          input.actorUserId
        )
        if (isProjectsError(updated)) return updated
        row = updated
        if (!recovered && remote.type !== p.githubType)
          warnings.push(
            'Issue published; GitHub did not apply the requested native issue type.'
          )
      } catch (error) {
        if (!(error instanceof GitHubProviderError)) throw error
        warnings.push(
          `Issue published; optional metadata was not applied (${error.code}).`
        )
      }
    }
    return { link: serializeLink(row), warnings, recovered }
  })
}
