import {
  DOCS_MESSAGES,
  DOCS_GENERIC_NO_IMPACT,
  DOCS_NO_IMPACT_MIN_LENGTH,
  DOCS_RULES,
  DOCS_STATE_RULES,
  docsSegmentStem,
  isDocsExemptPath,
  type DocsRequirementTier,
  type DocsRule,
} from './docs-rules.js'
import {
  docsDepthRank,
  docsUnitKey,
  type DocsContainerProfile,
  type DocsDepth,
  type DocsProjectProfile,
  type DocsUnitKind,
} from './docs-templates.js'

export interface DocsRequirement {
  /** Stable: `${rule}:${suggestedUnitKey}`. */
  id: string
  rule: string
  tier: DocsRequirementTier
  kind: DocsUnitKind
  label: string
  /** Rule text, served verbatim. */
  requires: string
  paths: string[]
  container: string
  suggestedUnitKey: string
  entityKey: string | null
}

export interface DocsExistingPage {
  unitKey?: string | null
  unitKind?: string | null
  kind?: string | null
  unitStatus?: string | null
  status?: string | null
  container?: string | null
  /** Key of the Software entity the page documents. */
  entityKey?: string | null
}

export interface ResolveDocsRequirementsInput {
  paths: readonly string[]
  depth?: DocsDepth
  profile?: Pick<DocsProjectProfile, 'containers'> | null
  /** Software-map owner entity key per path. */
  owners?: Readonly<Record<string, string | null | undefined>>
  /** Container paths that already have an overview page. When omitted, no overview requirement is raised. */
  documentedContainers?: readonly string[]
  /** Container paths that have at least one sdk-resource page. */
  sdkResourceContainers?: readonly string[]
  /** Container paths that already have a quickstart page. */
  quickstartContainers?: readonly string[]
  /** Existing pages used to check container state rules such as packageQuickstart. */
  pages?: readonly DocsExistingPage[]
  /** The Run delivers a feature Issue. */
  featureIssue?: boolean
}

const norm = (path: string) => path.replace(/\\/g, '/').replace(/^\.\//, '')

export function docsContainerOf(
  path: string,
  profile?: Pick<DocsProjectProfile, 'containers'> | null
): DocsContainerProfile | null {
  let best: DocsContainerProfile | null = null
  for (const c of profile?.containers ?? []) {
    const cp = c.path.replace(/\/$/, '')
    if (cp === '.' || cp === '') {
      best ??= c
      continue
    }
    if (
      (path === cp || path.startsWith(cp + '/')) &&
      (!best || best.path === '.' || cp.length > best.path.length)
    )
      best = c
  }
  return best
}

const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1)
const stem = (file: string) =>
  file.replace(/^\./, '').replace(/\.[^.]+$/, '') || file

function relativeTo(path: string, container: string) {
  return container === '.' ? path : path.slice(container.length + 1)
}

/** Capability-shaped default name when no software-map owner exists. */
function defaultName(rule: DocsRule, path: string, container: string): string {
  const rel = relativeTo(path, container)
  const parts = rel.split('/')
  const file = parts[parts.length - 1]
  const parent = parts.length > 1 ? parts[parts.length - 2] : ''
  if (rule.id === 'module') {
    const dir = parts.slice(0, -1).join('/')
    return dir || (container === '.' ? 'root' : baseName(container))
  }
  if (rule.id === 'http-route') {
    const name = stem(file).replace(
      /[.-](?:routes?|controllers?|handlers?)$/,
      ''
    )
    return (!name || /^(?:routes?|index|controllers?|handlers?)$/.test(name)) &&
      parent
      ? parent
      : name || 'root'
  }
  if (rule.id === 'data-model') {
    const migration = rel.match(/(?:^|\/)migrations\/([^/]+)\//)
    if (migration) return migration[1].replace(/^\d+_/, '') || migration[1]
    return stem(file)
  }
  if (rule.id === 'ui-surface') {
    const name = stem(file)
    return /^(?:page|index)$/.test(name) && parent ? parent : name || 'root'
  }
  if (rule.risk) {
    // Name the page after the folder or file that made it risky, so the
    // files of one area owe one page (D11): auth.routes.ts and
    // auth.service.ts both owe the "auth" page.
    const named = parts
      .map(docsSegmentStem)
      .find((segment) => rule.risk!.segment.test(segment))
    if (named) return named
  }
  return stem(file)
}

const TIER_STRENGTH: Record<DocsRequirementTier, number> = {
  contract: 2,
  behaviour: 1,
  informational: 0,
}

function pageMatchesContainerKind(
  page: DocsExistingPage,
  containerPath: string,
  kind: DocsUnitKind
): boolean {
  const status = page.unitStatus ?? page.status
  if (status === 'stub') return false
  const pageKind = page.unitKind ?? page.kind
  if (pageKind && pageKind !== kind) return false
  if (page.container) {
    return (
      (page.container.replace(/\/$/, '') || '.') === containerPath &&
      (pageKind === kind || Boolean(page.unitKey?.startsWith(`${kind}:`)))
    )
  }
  if (page.unitKey) {
    return page.unitKey.startsWith(`${kind}:${containerPath}/`)
  }
  return pageKind === kind && containerPath === '.'
}

/**
 * Every rule that applies to a path at `depth` (D11). Risk rules apply at every
 * depth. A rule without paths is a fallback: it applies only when no path rule
 * matched, and not when a path rule matched but sits above the chosen depth,
 * so a deeper rule never lets the generic fallback through.
 */
function rulesFor(
  path: string,
  containerType: string | undefined,
  depth: DocsDepth
): DocsRule[] {
  const rank = docsDepthRank(depth)
  const matched: DocsRule[] = []
  let skippedHigherDepth = false
  for (const rule of DOCS_RULES) {
    if (
      rule.containerTypes &&
      (!containerType ||
        !(rule.containerTypes as readonly string[]).includes(containerType))
    )
      continue
    if (!rule.paths) {
      if (
        !matched.length &&
        !skippedHigherDepth &&
        docsDepthRank(rule.minDepth) <= rank
      )
        matched.push(rule)
      continue
    }
    if (!rule.paths.some((p) => p.test(path))) continue
    if (!rule.risk && docsDepthRank(rule.minDepth) > rank) {
      skippedHigherDepth = true
      continue
    }
    matched.push(rule)
  }
  return matched
}

export function resolveDocsRequirements(
  input: ResolveDocsRequirementsInput
): DocsRequirement[] {
  const depth: DocsDepth = input.depth ?? 'standard'
  const rank = docsDepthRank(depth)
  // Keyed by the page a requirement points to, so one page is never owed
  // twice; the strongest tier wins (D11).
  const out = new Map<string, DocsRequirement>()
  const touched = new Map<string, Set<string>>()
  const add = (req: Omit<DocsRequirement, 'id' | 'paths'>, path?: string) => {
    const page = req.suggestedUnitKey
    const existing = out.get(page)
    if (!existing)
      out.set(page, { ...req, id: `${req.rule}:${page}`, paths: [] })
    else if (TIER_STRENGTH[req.tier] > TIER_STRENGTH[existing.tier])
      out.set(page, {
        ...req,
        id: `${req.rule}:${page}`,
        paths: existing.paths,
        entityKey: existing.entityKey ?? req.entityKey,
      })
    const target = out.get(page)!
    if (path && !target.paths.includes(path)) target.paths.push(path)
  }
  // The owning entity's existing page of a kind, which is updated rather
  // than a new page created (D11).
  const entityPage = (entityKey: string | null, kind: DocsUnitKind) =>
    entityKey
      ? (input.pages?.find(
          (page) =>
            page.entityKey === entityKey &&
            (page.unitKind ?? page.kind) === kind &&
            (page.unitStatus ?? page.status) !== 'stub' &&
            Boolean(page.unitKey)
        )?.unitKey ?? null)
      : null
  const ownerFor = (path: string) => input.owners?.[path] ?? null
  const owned = new Map<string, { container: string; paths: string[] }>()
  for (const raw of input.paths) {
    const path = norm(raw)
    if (isDocsExemptPath(path)) continue
    const container = docsContainerOf(path, input.profile)
    const containerPath = container?.path ?? '.'
    if (!touched.has(containerPath)) touched.set(containerPath, new Set())
    touched.get(containerPath)!.add(path)
    const entityKey = ownerFor(path)
    if (entityKey) {
      const entry = owned.get(entityKey) ?? {
        container: containerPath,
        paths: [],
      }
      entry.paths.push(path)
      owned.set(entityKey, entry)
    }
    for (const rule of rulesFor(path, container?.type, depth)) {
      const name = entityKey ?? defaultName(rule, path, containerPath)
      add(
        {
          rule: rule.id,
          tier: rule.tier,
          kind: rule.kind,
          label: rule.label,
          requires: rule.requires,
          container: containerPath,
          suggestedUnitKey:
            entityPage(entityKey, rule.kind) ??
            docsUnitKey(rule.kind, containerPath, name),
          entityKey,
        },
        path
      )
    }
  }
  if (
    input.documentedContainers &&
    docsDepthRank(DOCS_STATE_RULES.containerOverview.minDepth) <= rank
  ) {
    const documented = new Set(input.documentedContainers)
    const rule = DOCS_STATE_RULES.containerOverview
    for (const [containerPath, paths] of touched) {
      if (containerPath === '.' || documented.has(containerPath)) continue
      const name =
        input.profile?.containers.find((c) => c.path === containerPath)?.name ??
        baseName(containerPath)
      add(
        {
          rule: rule.id,
          tier: rule.tier,
          kind: rule.kind,
          label: rule.label,
          requires: rule.requires,
          container: containerPath,
          suggestedUnitKey: docsUnitKey(rule.kind, containerPath, name),
          entityKey: null,
        },
        [...paths][0]
      )
    }
  }
  if (
    input.featureIssue &&
    docsDepthRank(DOCS_STATE_RULES.featureIssue.minDepth) <= rank
  ) {
    const rule = DOCS_STATE_RULES.featureIssue
    const groups: {
      container: string
      name: string
      entity: string | null
      paths: string[]
    }[] = owned.size
      ? [...owned].map(([entity, v]) => ({
          container: v.container,
          name: entity,
          entity,
          paths: v.paths,
        }))
      : [...touched].map(([container, paths]) => ({
          container,
          name:
            container === '.'
              ? 'root'
              : (input.profile?.containers.find((c) => c.path === container)
                  ?.name ?? baseName(container)),
          entity: null,
          paths: [...paths],
        }))
    for (const g of groups) {
      const base = {
        rule: rule.id,
        tier: rule.tier,
        kind: rule.kind,
        label: rule.label,
        requires: rule.requires,
        container: g.container,
        suggestedUnitKey: docsUnitKey(rule.kind, g.container, g.name),
        entityKey: g.entity,
      }
      for (const p of g.paths) add(base, p)
    }
  }
  if (docsDepthRank(DOCS_STATE_RULES.packageQuickstart.minDepth) <= rank) {
    const rule = DOCS_STATE_RULES.packageQuickstart
    const candidateContainers =
      touched.size > 0
        ? [...touched.entries()].flatMap(([containerPath, paths]) => {
            const container = input.profile?.containers.find(
              (c) => (c.path.replace(/\/$/, '') || '.') === containerPath
            )
            return container?.type === 'library-sdk'
              ? [{ container, containerPath, firstPath: [...paths][0] }]
              : []
          })
        : (input.profile?.containers ?? [])
            .filter((c) => c.type === 'library-sdk')
            .map((container) => ({
              container,
              containerPath: container.path.replace(/\/$/, '') || '.',
              firstPath: undefined,
            }))
    for (const { container, containerPath, firstPath } of candidateContainers) {
      const hasSdkResource =
        Boolean(input.sdkResourceContainers?.includes(containerPath)) ||
        Boolean(
          input.pages?.some((p) =>
            pageMatchesContainerKind(p, containerPath, 'sdk-resource')
          )
        )
      const hasQuickstart =
        Boolean(input.quickstartContainers?.includes(containerPath)) ||
        Boolean(
          input.pages?.some((p) =>
            pageMatchesContainerKind(p, containerPath, 'quickstart')
          )
        )
      if (!hasSdkResource || hasQuickstart) continue
      const name =
        container.name ||
        (containerPath === '.' ? 'root' : baseName(containerPath))
      add(
        {
          rule: rule.id,
          tier: rule.tier,
          kind: rule.kind,
          label: rule.label,
          requires: rule.requires,
          container: containerPath,
          suggestedUnitKey: docsUnitKey(rule.kind, containerPath, name),
          entityKey: null,
        },
        firstPath
      )
    }
  }
  return [...out.values()]
}

/** null when acceptable, else the DOCS_MESSAGES key explaining the rejection. */
export function validateNoImpact(
  tier: DocsRequirementTier,
  reason: string
): 'noImpactRejectedContract' | 'noImpactRejectedReason' | null {
  if (tier === 'contract') return 'noImpactRejectedContract'
  const text = reason.trim()
  if (
    DOCS_GENERIC_NO_IMPACT.test(text) ||
    text.length < DOCS_NO_IMPACT_MIN_LENGTH
  )
    return 'noImpactRejectedReason'
  return null
}

export function docsNoImpactMessage(
  key: NonNullable<ReturnType<typeof validateNoImpact>>
): string {
  return DOCS_MESSAGES[key]
}
