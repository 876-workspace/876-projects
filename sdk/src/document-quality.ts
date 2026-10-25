/** Repair transport-escaped paragraphs while preserving Markdown code and JSON. */
export function normalizeDocumentNewlines(body: string): string {
  if (!body.includes('\\n')) return body
  let fence: { marker: string; length: number } | null = null
  for (const line of body.split('\n')) {
    const delimiter = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
    if (!delimiter) continue
    const marker = delimiter[1]!
    if (!fence) fence = { marker: marker[0]!, length: marker.length }
    else if (
      marker[0] === fence.marker &&
      marker.length >= fence.length &&
      !delimiter[2]!.trim()
    )
      fence = null
  }
  // Markdown treats an unclosed fence as code through the end of the document.
  if (fence) return body
  const trimmed = body.trim()
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      JSON.parse(trimmed)
      return body
    } catch {
      // A Markdown list is not necessarily serialized JSON.
    }
  }
  return body.replace(
    /(`{3,}|~{3,})[^\n]*\n[\s\S]*?\n\1[^\n]*|(`+)[\s\S]*?\2|\\n/g,
    (match) => (match === '\\n' ? '\n' : match)
  )
}

export function formatDocumentCount(
  count: number,
  singular: string,
  plural = `${singular}s`
): string {
  return `${count} ${new Intl.PluralRules().select(count) === 'one' ? singular : plural}`
}

export function documentKindLabel(kind: string | null): string {
  const labels: Record<string, string> = {
    'issue-plan': 'Implementation plan',
    implementation: 'Implementation plan',
    implementation_plan: 'Implementation plan',
    plan: 'Project plan',
    project_plan: 'Project plan',
    technical_brief: 'Technical brief',
  }
  return (
    labels[kind ?? ''] ??
    (kind
      ? kind
          .replaceAll('_', ' ')
          .replaceAll('-', ' ')
          .replace(/^./, (letter) => letter.toUpperCase())
      : 'Document')
  )
}

export const PROJECTS_WRITING_GUIDANCE = `Describe the work, not the conversation. Conversational boundaries such as plan only, do not implement, review only, do not commit or deploy govern the current action; do not persist authorization narration or absence of execution in plans, issues or comments. Recording tools must not start Runs. Store lasting progression conditions as checks, informational by default. Use existing dependency edges and phase membership, not raw ID inventories. Use structured reviews and Decisions for pending assessments and provisional choices. Supersede replacement plans; do not leave equivalent current plans. Keep titles stable and free of workflow, revision, date and issue-key prefixes. Preserve issue descriptions when attaching plans. Activity records mutations automatically; comment only for collaboration, decisions, questions or review feedback. Declare harness/provider/model honestly and distinguish draftedBy from submission identity. Never infer legacy attribution, approval or required enforcement.`

export function documentWritingWarnings(input: {
  title?: string
  body?: string
  comment?: boolean
}): string[] {
  const warnings: string[] = []
  if (
    input.title &&
    /\b(draft|final|approved|revised|v\d+)\b|\b\d{4}-\d{2}-\d{2}\b|\b[A-Z]+-\d+\b/i.test(
      input.title
    )
  )
    warnings.push(
      'Use a stable title; store lifecycle, revision and entity identity as metadata.'
    )
  if (
    input.body &&
    /\b(user (?:has not |has |had |)?authorized|no (?:run|implementation|deployment|commit)(?: or implementation)?(?: execution)? (?:has been |has |was |is )?(?:started|requested)|planning only|not authorized implementation)\b/i.test(
      input.body
    )
  )
    warnings.push(
      'Keep conversational execution boundaries out of durable prose; represent work state structurally.'
    )
  if (
    input.body &&
    /\b(?:draft|plan|document) (?:is |has been )?now (?:recorded|saved|created)\b/i.test(
      input.body
    )
  )
    warnings.push(
      'Mutation confirmations belong in automatic Activity, not Discussion.'
    )
  if (
    input.body &&
    /\bno implementation until\b|\b(?:remaining|remainder of the) .{0,40}review (?:is still pending|can change|is pending)\b/i.test(
      input.body
    )
  )
    warnings.push(
      'Represent pending reviews and progression conditions as structured reviews/checks; enforcement is informational unless explicitly required by a human.'
    )
  if (
    input.comment &&
    input.body &&
    input.body.length > 1500 &&
    /^#{1,6} /m.test(input.body)
  )
    warnings.push(
      'This long comment looks like a document. Consider an artifact revision and keep Discussion focused on collaboration.'
    )
  return warnings
}
