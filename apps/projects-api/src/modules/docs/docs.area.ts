import {
  docsAreaContextSchema,
  type DocsAreaInput,
} from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import * as tenants from '../tenants/index.js'
import * as projects from '../projects/index.js'
import { searchSoftwareEntities } from '../software/index.js'
import * as repository from './docs.reads.repository.js'
import { retrieveDetail } from './docs.reads.js'

export async function readDocsArea(
  organizationId: string,
  projectRef: string,
  input: DocsAreaInput
) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const terms = [
    ...new Set(input.topic.toLowerCase().match(/[a-z][a-z0-9-]{2,}/g) ?? []),
  ]
    .filter(
      (word) =>
        ![
          'the',
          'and',
          'for',
          'with',
          'from',
          'change',
          'update',
          'this',
          'that',
          'how',
          'does',
          'work',
          'used',
        ].includes(word)
    )
    .slice(0, 8)
  if (!terms.length) terms.push(input.topic.toLowerCase())
  const entities = await searchSoftwareEntities(organizationId, project.id, {
    q: input.topic,
    limit: 50,
  })
  if (entities.error) return entities
  const scoped = await Promise.all(
    input.scopeHints
      .slice(0, 4)
      .map((path) =>
        searchSoftwareEntities(organizationId, project.id, { path, limit: 20 })
      )
  )
  const matchedEntities = [
    ...new Map(
      [
        ...entities.data.data,
        ...scoped.flatMap((result) => result.data?.data ?? []),
      ].map((item) => [item.id, item])
    ).values(),
  ].slice(0, 50)
  const ids = await repository.relevantPageIds(
    tenant.id,
    project.id,
    terms,
    matchedEntities.map((item) => item.id)
  )
  const pages = await Promise.all(
    ids.map((row) => retrieveDetail(organizationId, project.id, row.id))
  )
  const warnings: string[] = []
  let bytes = 0
  const bounded = []
  for (const result of pages) {
    if (result.error) {
      warnings.push(result.error.message)
      continue
    }
    bytes += Buffer.byteLength(JSON.stringify(result.data))
    if (bytes > 48000) {
      warnings.push(
        'More documentation exists; retrieve additional pages only when needed.'
      )
      break
    }
    bounded.push(result.data)
  }
  return {
    data: docsAreaContextSchema.parse({
      object: 'projects.docs-area-context',
      topic: input.topic,
      entities: matchedEntities,
      pages: bounded,
      warnings,
    }),
    error: null,
  }
}
