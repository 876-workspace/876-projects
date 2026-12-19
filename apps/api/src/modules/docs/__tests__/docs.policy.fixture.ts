import type { DocsEffectivePolicy } from '@876/projects/contracts'
import { docsGateForPolicy } from '@876/projects/contracts'

/** An effective documentation policy for tests: the built-in default unless overridden. */
export function effectiveDocsPolicy(
  overrides: Partial<Omit<DocsEffectivePolicy, 'gate'>> & {
    gate?: DocsEffectivePolicy['gate']
  } = {}
): DocsEffectivePolicy {
  const enforcement = overrides.enforcement ?? 'required'
  const scope = overrides.scope ?? 'contracts'
  return {
    object: 'projects.docs-effective-policy',
    projectId: 'project',
    profile: 'stripe',
    depth: 'standard',
    discovery: {
      adapters: {},
      sourceRoots: [],
      excludedPaths: [],
      openapiFiles: [],
      errorPrefixes: [],
      sdkOverrides: {},
    },
    agentRights: { draft: true, publish: false },
    publishing: { requireReview: false },
    defaultVisibility: 'internal',
    floor: {
      enforcement: 'advisory',
      scope: 'contracts',
      allowDisabled: false,
    },
    sources: {
      enforcement: 'built-in',
      scope: 'built-in',
      profile: 'built-in',
      depth: 'built-in',
      discovery: 'built-in',
      agentRights: 'built-in',
      publishing: 'built-in',
      defaultVisibility: 'built-in',
    },
    ...overrides,
    enforcement,
    scope,
    gate: overrides.gate ?? docsGateForPolicy({ enforcement, scope }),
  }
}
