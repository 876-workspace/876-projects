import {
  FORMAL_ISSUE_SCHEMA_VERSION,
  formalIssueDocumentSchema,
  githubTypeMappingsSchema,
  publicationTokenSchema,
  type FormalCriterion,
  type FormalIssueDraftContent,
  type PublicationSuitability,
  type PublicationRecommendation,
  type FormalIssueDocument,
  type GitHubIssueType,
  type GitHubTypeMappings,
} from './types/formal-issue'

export * from './types/formal-issue'

// Callers supply reviewed formal content; internal descriptions and Delivery
// records are deliberately not inputs to this projection.
export function buildFormalIssueDraft(
  issue: { title: string },
  content: FormalIssueDraftContent,
  titleOverride?: string
): FormalIssueDocument {
  return formalIssueDocumentSchema.parse({
    ...content,
    title: titleOverride ?? issue.title,
  })
}

export function recommendGitHubPublication(
  suitability: PublicationSuitability
): PublicationRecommendation {
  if (suitability.implementationDetailOnly) {
    return {
      recommendation: 'keep-internal',
      reasons: ['Work only describes an implementation detail'],
    }
  }
  const criteria = [
    [
      suitability.durableObjective,
      'Durable problem, capability or substantial technical objective',
    ],
    [
      suitability.repositoryDiscoverable,
      'Work belongs in repository issue discovery',
    ],
    [
      suitability.independentOfRun,
      'Work stands independently of an implementation run',
    ],
    [
      suitability.usefulExternalDiscussion,
      'Discussion is useful outside the current session',
    ],
  ] as const
  const reasons = criteria
    .filter(([matches]) => matches)
    .map(([, reason]) => reason)
  return {
    recommendation: criteria.every(([matches]) => matches)
      ? 'publish'
      : 'needs-review',
    reasons,
  }
}

export function resolveGitHubIssueType(
  internalTypeKey: string,
  mappings: GitHubTypeMappings,
  override?: GitHubIssueType
): GitHubIssueType | null {
  const configured = githubTypeMappingsSchema.parse(mappings)
  return (
    override ??
    (Object.hasOwn(configured, internalTypeKey)
      ? configured[internalTypeKey]
      : null)
  )
}

export function selectFormalAcceptanceCriteria(
  criteria: readonly FormalCriterion[]
): string[] {
  return criteria
    .filter((criterion) => criterion.kind !== 'verification')
    .map((criterion) => criterion.text)
}

function section(heading: string, body: string | undefined): string {
  return body ? `## ${heading}\n\n${body}` : ''
}

function list(
  items: readonly string[],
  style: 'bullet' | 'check' | 'number' = 'bullet'
): string {
  return items
    .map((item, index) => {
      const prefix =
        style === 'check'
          ? '- [ ] '
          : style === 'number'
            ? `${index + 1}. `
            : '- '
      return prefix + item.replace(/\n/g, `\n${' '.repeat(prefix.length)}`)
    })
    .join('\n')
}

export function renderFormalIssueDocument(
  input: FormalIssueDocument,
  publicationToken?: string
): string {
  const document = formalIssueDocumentSchema.parse(input)
  if (document.securitySensitive) {
    throw new Error(
      'Security-sensitive work cannot use normal GitHub publication'
    )
  }
  let sections: string[]
  switch (document.type) {
    case 'feature':
      sections = [
        section('Summary', document.summary),
        section('Problem', document.problem),
        section('Desired behavior', document.desiredBehavior),
        section('Requirements', list(document.requirements)),
        section('Scope', list(document.scope)),
        section('Out of scope', list(document.outOfScope)),
        section(
          'Acceptance criteria',
          list(document.acceptanceCriteria, 'check')
        ),
        section('Additional context', document.additionalContext),
      ]
      break
    case 'bug':
      sections = [
        section('Summary', document.summary),
        section('Affected area', document.affectedArea),
        section('Current behavior', document.currentBehavior),
        section('Expected behavior', document.expectedBehavior),
        section(
          'Steps to reproduce',
          list(document.reproductionSteps, 'number')
        ),
        section('Impact', document.impact),
        section(
          'Acceptance criteria',
          list(document.acceptanceCriteria, 'check')
        ),
        section('Additional context', document.additionalContext),
      ]
      break
    case 'task':
      sections = [
        section('Objective', document.objective),
        section('Context', document.context),
        section('Scope', list(document.scope)),
        section(
          'Completion criteria',
          list(document.completionCriteria, 'check')
        ),
        section('References', list(document.references)),
      ]
      break
  }
  if (publicationToken) {
    const token = publicationTokenSchema.parse(publicationToken)
    sections.push(
      `<!-- 876-projects-publication: ${token}; schema=${FORMAL_ISSUE_SCHEMA_VERSION} -->`
    )
  }
  return sections.filter(Boolean).join('\n\n')
}
