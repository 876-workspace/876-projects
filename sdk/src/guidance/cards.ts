/**
 * Scenario-driven guidance cards (§14.5).
 *
 * The static entrypoint contract stays small; the server/hook returns only the
 * cards relevant to the current facts. Cards are short, factual, and capped in
 * size (harness context limits: Claude Code ~10k chars per injected string,
 * Codex ~2.5k tokens). Enforcement lives in the guard deny, never in card
 * wording: cards orient, they do not command.
 *
 * Selection inputs are trusted facts only (admission/presence state, lifecycle
 * boundary, capability profile) — never free-form model claims.
 */

export type GuidanceCardId =
  | 'startup'
  | 'resume'
  | 'presence-loss'
  | 'todo-degraded'
  | 'delegation'
  | 'issue'
  | 'goal'
  | 'cycle'

export type GuidanceCard = {
  id: GuidanceCardId
  /** Single block of short factual lines. */
  text: string
}

/** Facts the MCP guidance hook already holds (snapshot + boundary). */
export type RuntimeCardFacts = {
  boundary: string
  presenceState: 'live' | 'recent' | 'offline' | 'unknown'
  /** Presence at the previous hook event, for edge-triggered loss cards. */
  previousPresenceState: 'live' | 'recent' | 'offline' | 'unknown' | null
  executionId: string | null
  harness: string
  /** Admission detail when the caller derived it; presence alone otherwise. */
  admissionState?: string
  admissionReason?: string
  enforcementLevel?: string
  guardProven?: boolean
}

export function startupCard(facts: RuntimeCardFacts): GuidanceCard {
  return {
    id: 'startup',
    text: [
      `Harness: ${facts.harness}`,
      `Execution: ${facts.executionId ?? 'unknown'}`,
      `Admission: ${facts.admissionState ?? 'pending'}`,
      `Enforcement: ${facts.enforcementLevel ?? 'unknown'}`,
      `Guard: ${facts.guardProven === true ? 'proven' : facts.guardProven === false ? 'unproven' : 'unknown'}`,
      'No generic repair instruction is needed while the broker is healing.',
    ].join('\n'),
  }
}

export function resumeCard(facts: RuntimeCardFacts): GuidanceCard {
  return {
    id: 'resume',
    text: [
      `Execution: ${facts.executionId ?? 'unknown'}`,
      `Admission: ${facts.admissionState ?? 'pending'} (re-verify after resume)`,
      'Lineage reused for this exact native session only.',
    ].join('\n'),
  }
}

export function presenceLossCard(facts: RuntimeCardFacts): GuidanceCard {
  return {
    id: 'presence-loss',
    text: [
      `Execution: ${facts.executionId ?? 'unknown'}`,
      `Admission: ${facts.admissionState ?? facts.presenceState}`,
      ...(facts.admissionReason ? [`Reason: ${facts.admissionReason}`] : []),
      'Runtime repair: in progress',
      'Managed repository mutations: held',
      'The guard denial is the enforcement mechanism. This card is orientation only.',
    ].join('\n'),
  }
}

export type TodoMirrorFacts = {
  nativeTool: string | null
  mirror: 'hook' | 'plugin-event' | 'file-watch' | 'fallback' | 'degraded'
  presenceAdmitted: boolean
}

export function todoDegradedCard(facts: TodoMirrorFacts): GuidanceCard {
  return {
    id: 'todo-degraded',
    text: [
      `Native todo: ${facts.nativeTool ?? 'none'}`,
      `Mirror: ${facts.mirror}`,
      'Projects fallback: active',
      `Presence admission: ${facts.presenceAdmitted ? 'admitted' : 'not admitted'}`,
      'Todo degradation is visible but does not become a presence outage.',
    ].join('\n'),
  }
}

export function delegationCard(): GuidanceCard {
  return {
    id: 'delegation',
    text: [
      'Parent presence, credentials and todo state are never inherited as proof.',
      'Plans hold delivery; RunSteps phases; Briefs worker scope.',
      'Launch and continuation: the guidance projects/workflows. Workers read projects_context.',
      'Orchestrator owns git and reviews diffs; workers report findings and comment only on questions for people.',
      'On access denial, request access and continue independent work.',
      'Brief, phase, Run, Issue, Plan and Goal statuses flow on their own.',
      'Submit the execution.report workflow (execution=session id, bodyMarkdown, status="final", result) before projects_session end.',
    ].join('\n'),
  }
}

export function issueCard(): GuidanceCard {
  return {
    id: 'issue',
    text: [
      'Issue = independently verifiable unit of work/result.',
      'Reuse an existing Issue when the assignment is the same.',
      'Do not create an Issue for ordinary conversation or for each tool call/file.',
      'Do not create an Issue for a host, quota or network failure, a blocked step or an unexplained check failure; report it on the Run.',
      'Agent work reports belong to the session Execution and Run via the execution.report workflow, never a new Issue.',
    ].join('\n'),
  }
}

export function goalCard(): GuidanceCard {
  return {
    id: 'goal',
    text: [
      'Goal = observable outcome spanning multiple Issues.',
      'A Goal completes on its own when every Issue is terminal and at least one is completed.',
      'Do not create one for plan headings, implementation phases, agent waves,',
      'chronological steps, or because several assignments happen in one session.',
    ].join('\n'),
  }
}

export function cycleCard(): GuidanceCard {
  return {
    id: 'cycle',
    text: [
      'Cycle = an actual timebox/scheduling construct.',
      'Do not create one merely because a Run has stages or because an AI is doing',
      'several rounds of implementation.',
    ].join('\n'),
  }
}

/**
 * Select runtime cards for a hook event. Startup/resume cards fire on their
 * lifecycle boundaries; the presence-loss card fires only on the transition
 * into a non-live presence (edge-triggered, not every tool event).
 */
export function selectRuntimeCards(facts: RuntimeCardFacts): GuidanceCard[] {
  const cards: GuidanceCard[] = []
  if (facts.boundary === 'startup') cards.push(startupCard(facts))
  if (facts.boundary === 'resume') cards.push(resumeCard(facts))
  if (facts.presenceState !== 'live' && facts.previousPresenceState === 'live')
    cards.push(presenceLossCard(facts))
  return cards
}
