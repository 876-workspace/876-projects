import {
  formalIssueDocumentSchema,
  renderFormalIssueDocument,
} from '@876/projects/formal-issue'
import type {
  GitHubLinkInput,
  GitHubUpdateInput,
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
  associations,
  connectedProvider,
  hashBody,
} from './external-work-items.context.js'
export { hashBody } from './external-work-items.context.js'
export { preview, publish } from './github-publication.service.js'
export {
  getConfig,
  saveConfig,
  connectRepository,
  registerInstallation,
} from './github-configuration.service.js'
export function list(organizationId: string, issueRef: string) {
  return result(async () => {
    const resolved = await resolve(organizationId, issueRef)
    if (isProjectsError(resolved)) return resolved
    const { tenantId, issue } = resolved
    return (await repository.list(tenantId, issue.id)).map(serializeLink)
  })
}

export function link(
  organizationId: string,
  issueRef: string,
  input: GitHubLinkInput
) {
  return result(async () => {
    const resolved = await resolve(organizationId, issueRef)
    if (isProjectsError(resolved)) return resolved
    const { tenantId, issue } = resolved
    const config = serializeConfig(
      issue.projectId,
      await repository.getConfig(tenantId, issue.projectId)
    )
    if (config.publicationPolicy === 'disabled')
      return getError('projects/github-publication-disabled')
    const projectRepositories = await associations(
      organizationId,
      issue.projectId
    )
    if (isProjectsError(projectRepositories)) return projectRepositories
    if (
      !projectRepositories.some(
        (association) => association.repositoryId === input.repositoryId
      )
    )
      return getError('projects/github-repository-unauthorized')
    const provider = await connectedProvider(
      tenantId,
      input.repositoryId,
      'read'
    )
    if (isProjectsError(provider)) return provider
    const remote = await provider.getIssue(input.githubIssueNumber)
    const attached = await repository.attach({
      tenantId,
      workItemId: issue.id,
      repositoryId: input.repositoryId,
      remote,
      origin: 'linked-existing',
      actorUserId: input.actorUserId,
    })
    return isProjectsError(attached) ? attached : serializeLink(attached)
  })
}
async function resolveLink(
  organizationId: string,
  issueRef: string,
  id: string
) {
  const resolved = await resolve(organizationId, issueRef)
  if (isProjectsError(resolved)) return resolved
  const { tenantId, issue } = resolved
  const row = await repository.get(tenantId, issue.id, id)
  if (!row) return getError('projects/external-work-item-not-found')
  const repositoryId = row.repositoryId
  const externalNumber = row.externalNumber
  if (
    row.provider !== 'github' ||
    row.kind !== 'issue' ||
    !repositoryId ||
    externalNumber === null
  )
    return getError('projects/github-validation-failed')
  return { tenantId, issue, row: { ...row, repositoryId, externalNumber } }
}
export function get(organizationId: string, issueRef: string, id: string) {
  return result(async () => {
    const resolved = await resolveLink(organizationId, issueRef, id)
    if (isProjectsError(resolved)) return resolved
    const { tenantId, issue, row } = resolved
    const provider = await connectedProvider(tenantId, row.repositoryId, 'read')
    if (isProjectsError(provider)) return provider
    const remote = await provider.getIssue(row.externalNumber)
    if (remote.externalId !== row.externalId)
      return getError('projects/github-publication-conflict')
    const remoteBodyHash = hashBody(remote.body)
    const previous = row.formalDocument
      ? formalIssueDocumentSchema.parse(row.formalDocument)
      : null
    return {
      workItem: {
        id: issue.id,
        identifier: issue.identifier,
        title: issue.title,
        status: issue.status,
      },
      link: serializeLink(row),
      externalIssue: remote,
      remoteBodyHash,
      syncStatus: !row.renderedBodyHash
        ? ('linked-existing' as const)
        : remoteBodyHash === row.renderedBodyHash &&
            (!previous || previous.title === remote.title)
          ? ('current' as const)
          : ('remote-edited' as const),
    }
  })
}
export function refresh(
  organizationId: string,
  issueRef: string,
  id: string,
  actorUserId?: string
) {
  return result(async () => {
    const resolved = await resolveLink(organizationId, issueRef, id)
    if (isProjectsError(resolved)) return resolved
    const { tenantId, issue, row } = resolved
    try {
      const provider = await connectedProvider(
        tenantId,
        row.repositoryId,
        'read'
      )
      if (isProjectsError(provider)) return provider
      const remote = await provider.getIssue(row.externalNumber)
      const updated = await repository.updateSnapshot(
        tenantId,
        issue.id,
        id,
        remote,
        actorUserId
      )
      return isProjectsError(updated) ? updated : serializeLink(updated)
    } catch (error) {
      if (
        error instanceof GitHubProviderError &&
        [
          'projects/github-issue-not-found',
          'projects/github-permission-required',
        ].includes(error.code)
      )
        await repository.markUnavailable(tenantId, id)
      throw error
    }
  })
}
export function update(
  organizationId: string,
  issueRef: string,
  id: string,
  input: GitHubUpdateInput
) {
  return result(async () => {
    const document = formalIssueDocumentSchema.parse(input.document)
    const resolved = await resolveLink(organizationId, issueRef, id)
    if (isProjectsError(resolved)) return resolved
    const { tenantId, issue, row } = resolved
    if (
      document.securitySensitive ||
      issue.labels.some((label) =>
        ['security-sensitive', 'private-incident'].includes(label.name)
      )
    )
      return getError('projects/github-sensitive-content')
    const config = serializeConfig(
      issue.projectId,
      await repository.getConfig(tenantId, issue.projectId)
    )
    if (config.publicationPolicy === 'disabled')
      return getError('projects/github-publication-disabled')
    const provider = await connectedProvider(tenantId, row.repositoryId)
    if (isProjectsError(provider)) return provider
    const remote = await provider.getIssue(row.externalNumber)
    if (
      remote.externalId !== row.externalId ||
      hashBody(remote.body) !== input.expectedRemoteBodyHash
    )
      return getError('projects/github-publication-conflict')
    const previous = row.formalDocument
      ? formalIssueDocumentSchema.parse(row.formalDocument)
      : null
    if (
      (!row.renderedBodyHash ||
        row.renderedBodyHash !== hashBody(remote.body) ||
        (previous && previous.title !== remote.title)) &&
      !input.overwriteRemoteChanges
    )
      return getError('projects/github-publication-conflict')
    const body = renderFormalIssueDocument(
      document,
      row.publicationToken ?? undefined
    )
    const updated = await provider.updateIssue(remote.number, {
      title: document.title,
      body,
    })
    const linked = await repository.updateSnapshot(
      tenantId,
      issue.id,
      id,
      updated,
      input.actorUserId,
      { document, hash: hashBody(body) }
    )
    if (isProjectsError(linked)) return linked
    let finalLink = linked
    const githubType =
      document.type === 'bug'
        ? 'Bug'
        : document.type === 'task'
          ? 'Task'
          : 'Feature'
    const warnings: string[] = []
    if (
      provider.repository.issueTypes.some((type) => type.name === githubType)
    ) {
      try {
        const decorated = await provider.updateIssue(remote.number, {
          type: githubType,
        })
        const decoratedLink = await repository.updateSnapshot(
          tenantId,
          issue.id,
          id,
          decorated,
          input.actorUserId
        )
        if (isProjectsError(decoratedLink)) return decoratedLink
        finalLink = decoratedLink
        if (decorated.type !== githubType)
          warnings.push(
            'Content updated; GitHub did not apply the requested native issue type.'
          )
      } catch (error) {
        if (!(error instanceof GitHubProviderError)) throw error
        warnings.push(
          `Content updated; native type was not applied (${error.code}).`
        )
      }
    } else warnings.push('Content updated; native issue type is unavailable.')
    return { link: serializeLink(finalLink), warnings }
  })
}
export function unlink(
  organizationId: string,
  issueRef: string,
  id: string,
  actorUserId?: string
) {
  return result(async () => {
    const resolved = await resolveLink(organizationId, issueRef, id)
    if (isProjectsError(resolved)) return resolved
    const { tenantId, issue } = resolved
    const removed = await repository.unlink(tenantId, issue.id, id, actorUserId)
    if (isProjectsError(removed)) return removed
    return {
      object: 'external-work-item-link' as const,
      id,
      deleted: true as const,
    }
  })
}
