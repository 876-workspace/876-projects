import { cache } from 'react'
import type { DocsPageDetail } from '@876/projects/contracts'
import { DOCS_UNIT_ENTITY_SHAPE } from '@876/projects/docs-templates'
import { DOCS_KIND_LABELS } from '@876/projects/docs-vocabulary'
import { softwareKindLabel } from '@876/projects/software-vocabulary'

import { projects } from '@/lib/clients/projects'
import { docsStoredFields, isDocsPageHidden } from './docs-page-view.js'
import { docsKeyByEntity } from './docs-tree.js'
import { isDocsUnitKind, unitMetaFromPage } from './docs-units.js'

export type DocsFeatureReference = {
  title: string
  pageKey: string | null
  kindLabel: string | null
  summary: string | null
  rule: string | null
  status: 'specified' | 'observed' | 'undefined' | null
}

export type DocsFeatureReferences = Map<string, DocsFeatureReference>
export type DocsFeatureLinkField = 'businessRules' | 'dependsOn'

export function docsFeatureKeys(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter(
        (key): key is string => typeof key === 'string' && key.trim() !== ''
      )
    : []
}

/** Published reader references, shared by the two independently streamed blocks. */
export const loadDocsFeatureReferences = cache(
  async (
    orgId: string,
    projectId: string,
    detail: DocsPageDetail
  ): Promise<DocsFeatureReferences> => {
    const { fields, kind } = docsStoredFields(
      detail,
      unitMetaFromPage(detail.page)
    )
    const references: DocsFeatureReferences = new Map()
    if (kind !== 'feature') return references
    const rules = new Set(docsFeatureKeys(fields.businessRules))
    const dependencies = new Set(docsFeatureKeys(fields.dependsOn))
    const keys = [...new Set([...rules, ...dependencies])]
    if (keys.length === 0) return references
    const result = await projects.docs.pages(orgId, projectId)
    if (result.error) throw new Error(result.error.message)
    const pages = result.data.filter(
      (page) => page.unitStatus !== 'stub' && page.lifecycle !== 'archived'
    )
    const byEntity = docsKeyByEntity(pages)
    const resolve = async (key: string) => {
      let page = pages.find((page) => page.unitKey === key || page.key === key)
      const entityRef = dependencies.has(key)
        ? page
          ? page.entityId
          : key
        : null
      const entityResult = entityRef
        ? await projects.software.retrieve(orgId, projectId, entityRef)
        : null
      if (
        entityResult?.error &&
        entityResult.error.code !== 'projects/software-entity-not-found'
      )
        throw new Error(entityResult.error.message)
      const entity = entityResult?.data ?? null
      if (!page && entity) {
        const pageKey = byEntity.get(entity.id)
        page = pages.find((candidate) => candidate.key === pageKey)
      }
      if (rules.has(key) && page?.unitKind !== 'business-rule') return
      if (!page && !entity) return
      const storedKind = page?.unitKind
      const unitKind = isDocsUnitKind(storedKind) ? storedKind : null
      const shape = unitKind ? DOCS_UNIT_ENTITY_SHAPE[unitKind] : null
      const reference: DocsFeatureReference = {
        title: entity?.name ?? page!.title,
        pageKey: page?.key ?? null,
        kindLabel: entity
          ? softwareKindLabel(entity.kind)
          : shape && 'creates' in shape
            ? softwareKindLabel(shape.creates.kind)
            : unitKind
              ? DOCS_KIND_LABELS[unitKind]
              : null,
        summary: page?.summary ?? entity?.summary ?? null,
        rule: null,
        status: null,
      }
      if (rules.has(key)) {
        const ruleResult = await projects.docs.pageByKey(
          orgId,
          projectId,
          page!.key
        )
        if (ruleResult.error) {
          if (ruleResult.error.code === 'projects/docs-page-not-found') return
          throw new Error(ruleResult.error.message)
        }
        const ruleDetail = ruleResult.data
        const ruleUnit = unitMetaFromPage(ruleDetail.page)
        if (isDocsPageHidden(ruleDetail, ruleUnit)) return
        const ruleFields = docsStoredFields(ruleDetail, ruleUnit).fields
        reference.title = ruleDetail.page.title
        reference.rule =
          typeof ruleFields.rule === 'string' ? ruleFields.rule : null
        reference.status =
          ruleFields.status === 'specified' ||
          ruleFields.status === 'observed' ||
          ruleFields.status === 'undefined'
            ? ruleFields.status
            : null
      }
      references.set(key, reference)
    }
    for (let index = 0; index < keys.length; index += 8)
      await Promise.all(keys.slice(index, index + 8).map(resolve))
    return references
  }
)
