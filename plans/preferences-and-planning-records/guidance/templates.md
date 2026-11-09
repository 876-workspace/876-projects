# Templates and information contracts (D08)

Phase 03 installs everything in this file. Phase 03b copies the TypeScript block below **verbatim** into `sdk/src/guidance/contracts.ts`, and Phase 03a seeds one guidance artifact per template from that data (body rendered by `renderTemplateBody`, defined in brief 03a). Every heading, synonym and purpose string is agent-facing text: do not change it.

Template slugs: `templates/<key>` (for example `templates/brief`). Kind `template`. Organization scope seeds like the existing preferences. Enforcement `recommended`.

```ts
// BEGIN TEMPLATE DATA (installed verbatim from plans/preferences-and-planning-records/guidance/templates.md)
export type ContractSectionUse =
  'required' | 'conditional' | 'recommended' | 'optional' | 'disabled'

export type ContractSection = {
  key: string
  heading: string
  synonyms: readonly string[]
  use: ContractSectionUse
  when?: string
  purpose: string
}

export type DocumentTemplate = {
  key: string
  name: string
  summary: string
  sections: readonly ContractSection[]
}

export const DOCUMENT_TEMPLATES = [
  {
    key: 'plan',
    name: 'Plan',
    summary:
      'A Plan lets someone with none of your context carry out the delivery: what exists today with evidence, what changes and why, every decision, the phases in order, and how to resume.',
    sections: [
      {
        key: 'summary',
        heading: 'Summary',
        synonyms: ['Overview', 'Objective'],
        use: 'required',
        purpose: 'What the delivery achieves and for whom, in a few sentences.',
      },
      {
        key: 'evidence',
        heading: 'Current evidence',
        synonyms: ['Evidence', 'Current state', 'What exists'],
        use: 'required',
        purpose:
          'What the code and records do today, with file paths, and what is missing.',
      },
      {
        key: 'architecture',
        heading: 'Target architecture',
        synonyms: ['Architecture', 'Design'],
        use: 'conditional',
        when: 'components, data flow or ownership change',
        purpose:
          'The components after the change, what each owns and what each never does.',
      },
      {
        key: 'contracts',
        heading: 'Contracts and data model',
        synonyms: ['Contracts', 'Data model', 'API', 'Schema'],
        use: 'conditional',
        when: 'interfaces, endpoints, tools or schema change',
        purpose:
          'Exact names, inputs, outputs, error codes, tables and columns.',
      },
      {
        key: 'decisions',
        heading: 'Decisions',
        synonyms: ['Decision index'],
        use: 'required',
        purpose:
          'Index of every Decision with a one-line summary; each Decision is its own record.',
      },
      {
        key: 'phases',
        heading: 'Phases',
        synonyms: ['Implementation phases', 'Steps', 'Milestones'],
        use: 'required',
        purpose:
          'Each phase with its brief, what it does, size, worker, dependencies and what may run in parallel.',
      },
      {
        key: 'failure',
        heading: 'Failure handling',
        synonyms: ['Failure modes', 'Error handling'],
        use: 'conditional',
        when: 'the change runs processes, calls services or migrates data',
        purpose: 'How each failure is detected and handled.',
      },
      {
        key: 'editions',
        heading: 'Editions',
        synonyms: ['Community and Cloud'],
        use: 'conditional',
        when: 'the change affects which edition gets what',
        purpose:
          'What is shared, Community-only or Cloud-only, and how it is gated.',
      },
      {
        key: 'out-of-scope',
        heading: 'Out of scope',
        synonyms: ['Exclusions', 'Non-goals'],
        use: 'required',
        purpose: 'What this delivery deliberately does not do.',
      },
      {
        key: 'risks',
        heading: 'Risks and open questions',
        synonyms: ['Risks', 'Open questions'],
        use: 'recommended',
        purpose:
          'Each risk with its mitigation; each open question with who answers it.',
      },
      {
        key: 'release-gate',
        heading: 'Release gate',
        synonyms: ['Definition of done', 'Acceptance'],
        use: 'conditional',
        when: 'the delivery ships to users',
        purpose: 'The checks that must pass before release.',
      },
      {
        key: 'resume',
        heading: 'Resume guide',
        synonyms: ['How to resume', 'Handoff'],
        use: 'required',
        purpose: 'How a new session finds the current state and continues.',
      },
    ],
  },
  {
    key: 'runbook',
    name: 'Runbook',
    summary:
      'A runbook says who runs which Brief on which model, in what order, what may run in parallel, how each worker is launched and how its result is reviewed.',
    sections: [
      {
        key: 'workers',
        heading: 'Workers and models',
        synonyms: ['Workers', 'Routing'],
        use: 'required',
        purpose:
          'Each worker, its harness, account, model and effort, and what kind of Brief it takes.',
      },
      {
        key: 'order',
        heading: 'Order and parallel work',
        synonyms: ['Order', 'Waves', 'Sequence'],
        use: 'required',
        purpose:
          'The order of Briefs, and which may run at the same time and where.',
      },
      {
        key: 'launch',
        heading: 'Launch',
        synonyms: ['Launch prompts', 'How to launch'],
        use: 'required',
        purpose: 'The exact command and prompt for each kind of worker.',
      },
      {
        key: 'review',
        heading: 'Review',
        synonyms: ['Review protocol', 'Acceptance'],
        use: 'required',
        purpose: 'How each report is reviewed, fixed, accepted and committed.',
      },
      {
        key: 'status',
        heading: 'Status',
        synonyms: ['Progress', 'Tracking'],
        use: 'required',
        purpose:
          'One row per attempt: Brief, worker, start, end, verdict, commit.',
      },
      {
        key: 'records',
        heading: 'Records',
        synonyms: ['876 records', 'Ids'],
        use: 'optional',
        purpose: 'Ids of the records stored in 876 Projects.',
      },
    ],
  },
  {
    key: 'shared-rules',
    name: 'Shared rules',
    summary:
      'Shared rules are what every worker reads before its Brief: where to work, what never to do, host limits, how to test, how to verify and how to report.',
    sections: [
      {
        key: 'where',
        heading: 'Where you work',
        synonyms: ['Workspace', 'Branch'],
        use: 'required',
        purpose:
          'Repository, branch, and what the worker must never do with git.',
      },
      {
        key: 'read-order',
        heading: 'Read order',
        synonyms: ['What to read'],
        use: 'required',
        purpose: 'Exactly what to read before starting, and what not to read.',
      },
      {
        key: 'hard-rules',
        heading: 'Hard rules',
        synonyms: ['Rules', 'Constraints'],
        use: 'required',
        purpose: 'Rules that hold for every Brief in the run.',
      },
      {
        key: 'host-limits',
        heading: 'Host limits',
        synonyms: ['Machine limits', 'Resources'],
        use: 'conditional',
        when: 'the machine has memory or tooling limits',
        purpose: 'Commands that must not run, and the safe alternatives.',
      },
      {
        key: 'tests',
        heading: 'Tests',
        synonyms: ['Testing'],
        use: 'recommended',
        purpose: 'How to run tests for each package.',
      },
      {
        key: 'verification',
        heading: 'Verification you must record',
        synonyms: ['Verification', 'Checks'],
        use: 'required',
        purpose:
          'Each check as command, result, and observed, not run or could not run here.',
      },
      {
        key: 'report',
        heading: 'Report',
        synonyms: ['Report template', 'Reporting'],
        use: 'required',
        purpose: 'Where the report goes and its exact template.',
      },
    ],
  },
  {
    key: 'brief',
    name: 'Brief',
    summary:
      'A Brief is one worker assignment. It states the objective, the files the worker owns, the binding decisions and contracts, the steps, how to prove each step done and where to report.',
    sections: [
      {
        key: 'goal',
        heading: 'Goal',
        synonyms: ['Objective', 'Outcome'],
        use: 'required',
        purpose:
          'One sentence: the end state this Brief produces and how its completion is proven.',
      },
      {
        key: 'context',
        heading: 'Context',
        synonyms: ['Background', 'What exists', 'Relevant code and contracts'],
        use: 'conditional',
        when: 'existing code must be reused or preserved',
        purpose:
          'The existing code, with paths and function names, that the worker builds on.',
      },
      {
        key: 'decisions',
        heading: 'Decisions that apply',
        synonyms: ['Decisions', 'Architecture decisions'],
        use: 'conditional',
        when: 'any Decision binds this work',
        purpose:
          'Each binding Decision by id, with its binding sentence quoted.',
      },
      {
        key: 'scope',
        heading: 'Scope',
        synonyms: ['Files you own', 'Your paths', 'Boundaries'],
        use: 'required',
        purpose:
          'Files the worker owns, and what is explicitly not in this Brief.',
      },
      {
        key: 'contracts',
        heading: 'Contracts',
        synonyms: ['Interfaces', 'API contracts', 'Types'],
        use: 'conditional',
        when: 'interfaces, endpoints, tools or types change',
        purpose: 'Exact names, inputs, outputs and error codes.',
      },
      {
        key: 'data',
        heading: 'Data and migrations',
        synonyms: ['Data model', 'Migration', 'Schema'],
        use: 'conditional',
        when: 'schema or persistence changes',
        purpose: 'Exact schema changes, the migration and its safety.',
      },
      {
        key: 'security',
        heading: 'Security boundaries',
        synonyms: ['Security', 'Permissions'],
        use: 'conditional',
        when: 'authentication, permissions or sensitive data are affected',
        purpose: 'Who may do what, and what must never leak.',
      },
      {
        key: 'ui',
        heading: 'UI references',
        synonyms: ['Design', 'UI'],
        use: 'conditional',
        when: 'visual design is part of the assignment',
        purpose: 'Screens, components and states to build.',
      },
      {
        key: 'agent-text',
        heading: 'Agent-facing text',
        synonyms: ['Guidance text', 'Texts to install'],
        use: 'conditional',
        when: 'the work installs text an AI agent reads',
        purpose:
          'The exact text to install, or where to copy it from verbatim.',
      },
      {
        key: 'mandatory-wording',
        heading: 'Mandatory wording',
        synonyms: [],
        use: 'conditional',
        when: 'the target harness has a mandatory wording block',
        purpose: 'Text the worker prompt must contain, from harness guidance.',
      },
      {
        key: 'steps',
        heading: 'Steps',
        synonyms: ['Implementation', 'Parts', 'Plan'],
        use: 'recommended',
        purpose: 'The work in order; use sub-headings for parts.',
      },
      {
        key: 'done-when',
        heading: 'Done when',
        synonyms: ['Acceptance', 'Acceptance criteria', 'Completion'],
        use: 'required',
        purpose: 'Checkable conditions that prove the Brief complete.',
      },
      {
        key: 'verification',
        heading: 'Verification',
        synonyms: ['Tests to run', 'Checks', 'Verify'],
        use: 'required',
        purpose: 'The commands to run and what each must show.',
      },
      {
        key: 'report',
        heading: 'Report',
        synonyms: ['Report path', 'Reporting'],
        use: 'required',
        purpose: 'Where and how the worker reports.',
      },
    ],
  },
  {
    key: 'brief-small',
    name: 'Small Brief',
    summary:
      'A small Brief is for a less capable model. Every step names its file and function, gives exact code shapes and text, has no open choice, and ends with a command that proves it done.',
    sections: [
      {
        key: 'goal',
        heading: 'Goal',
        synonyms: ['Objective', 'Outcome'],
        use: 'required',
        purpose:
          'One sentence: the end state this Brief produces and how its completion is proven.',
      },
      {
        key: 'parent',
        heading: 'Parent',
        synonyms: ['Parent brief', 'Parent sections'],
        use: 'required',
        purpose:
          'The parent Brief and the exact sections of it this Brief implements.',
      },
      {
        key: 'context',
        heading: 'Context',
        synonyms: ['Background', 'What exists'],
        use: 'required',
        purpose:
          'Every existing function, type and file the worker touches or calls, with paths.',
      },
      {
        key: 'decisions',
        heading: 'Decisions that apply',
        synonyms: ['Decisions'],
        use: 'conditional',
        when: 'any Decision binds this work',
        purpose:
          'Each binding Decision by id, with its binding sentence quoted.',
      },
      {
        key: 'scope',
        heading: 'Scope',
        synonyms: ['Files you own', 'Your paths'],
        use: 'required',
        purpose:
          'Every file the worker may change; everything else is out of scope.',
      },
      {
        key: 'steps',
        heading: 'Steps',
        synonyms: ['Implementation'],
        use: 'required',
        purpose:
          'Numbered steps; each names the file, the function, the exact change and the check that proves it.',
      },
      {
        key: 'agent-text',
        heading: 'Agent-facing text',
        synonyms: ['Texts to install'],
        use: 'conditional',
        when: 'the work installs text an AI agent reads',
        purpose: 'The exact text, or the exact place to copy it from.',
      },
      {
        key: 'tests',
        heading: 'Tests to write',
        synonyms: ['Tests'],
        use: 'required',
        purpose: 'Each test file and each case it must contain.',
      },
      {
        key: 'done-when',
        heading: 'Done when',
        synonyms: ['Acceptance'],
        use: 'required',
        purpose: 'Checkable conditions, each with its command.',
      },
      {
        key: 'not-in-this-brief',
        heading: 'Not in this Brief',
        synonyms: ['Out of scope'],
        use: 'required',
        purpose:
          'Work that belongs to other Briefs, so the worker does not start it.',
      },
      {
        key: 'report',
        heading: 'Report',
        synonyms: ['Report path'],
        use: 'required',
        purpose: 'Where and how the worker reports.',
      },
    ],
  },
  {
    key: 'decision',
    name: 'Decision',
    summary:
      'A Decision records one choice: why it was needed, what was chosen, why, what was rejected and what follows from it. Cite it instead of repeating it.',
    sections: [
      {
        key: 'status',
        heading: 'Status',
        synonyms: [],
        use: 'required',
        purpose:
          'Proposed, accepted, rejected or superseded, with who decided and when.',
      },
      {
        key: 'context',
        heading: 'Context',
        synonyms: ['Problem', 'Background'],
        use: 'required',
        purpose:
          'The problem, evidence and constraints that made a choice necessary.',
      },
      {
        key: 'decision',
        heading: 'Decision',
        synonyms: [],
        use: 'required',
        purpose: 'What was chosen, stated so it can be checked.',
      },
      {
        key: 'rationale',
        heading: 'Rationale',
        synonyms: ['Why'],
        use: 'required',
        purpose: 'Why this option over the others.',
      },
      {
        key: 'alternatives',
        heading: 'Alternatives considered',
        synonyms: ['Alternatives', 'Options'],
        use: 'recommended',
        purpose: 'Each rejected option and why it was rejected.',
      },
      {
        key: 'consequences',
        heading: 'Consequences',
        synonyms: ['Implications', 'Tradeoffs'],
        use: 'recommended',
        purpose:
          'What changes because of this choice, including costs and limits.',
      },
      {
        key: 'verification',
        heading: 'Verification',
        synonyms: ['Compliance'],
        use: 'optional',
        purpose: 'How to check that the work follows this Decision.',
      },
      {
        key: 'related',
        heading: 'Related resources',
        synonyms: ['References', 'Links'],
        use: 'optional',
        purpose: 'Plans, Briefs, Issues, docs and code this Decision governs.',
      },
    ],
  },
  {
    key: 'report-implementation',
    name: 'Implementation report',
    summary:
      'An implementation report says what was done, what changed, what was verified and how, and what is left. Use headings that fit the work; the information must be there.',
    sections: [
      {
        key: 'outcome',
        heading: 'Outcome',
        synonyms: ['Summary', 'Status', 'Result'],
        use: 'required',
        purpose:
          'Complete, partial or blocked, and what now works, in plain words.',
      },
      {
        key: 'work',
        heading: 'Work performed',
        synonyms: ['What was done', 'Work'],
        use: 'required',
        purpose: 'What the worker actually did.',
      },
      {
        key: 'changes',
        heading: 'Changes',
        synonyms: ['Changed paths', 'Files by group', 'Files', 'Deliverables'],
        use: 'required',
        purpose: 'Each changed path and what changed, or "none".',
      },
      {
        key: 'contracts',
        heading: 'Contracts added or changed',
        synonyms: ['Contracts', 'API changes'],
        use: 'conditional',
        when: 'interfaces, endpoints, tools, types or schema changed',
        purpose: 'Exact names of every added or changed contract.',
      },
      {
        key: 'decisions',
        heading: 'Decisions taken and deviations',
        synonyms: ['Decisions', 'Deviations', 'Limits and scope decisions'],
        use: 'conditional',
        when: 'the worker chose something the Brief left open or deviated from it',
        purpose: 'Each choice or deviation with its reason.',
      },
      {
        key: 'verification',
        heading: 'Verification',
        synonyms: [
          'Checks',
          'Verify',
          'Exact lint command',
          'Other verification commands',
          'Tests',
        ],
        use: 'required',
        purpose:
          'Each check as command, result, and observed, not run or could not run here.',
      },
      {
        key: 'out-of-scope',
        heading: 'Out-of-scope edits',
        synonyms: ['Out of scope'],
        use: 'conditional',
        when: 'files outside the Brief scope changed',
        purpose: 'Each path outside scope and why.',
      },
      {
        key: 'not-done',
        heading: 'Not done',
        synonyms: ['Remaining work', 'Undone', 'Blockers', 'Left'],
        use: 'required',
        purpose: 'Precise remaining work with files and functions, or "none".',
      },
      {
        key: 'handoff',
        heading: 'Notes for the orchestrator',
        synonyms: [
          'Orchestrator handoff',
          'Further orchestrator',
          'Orchestrator test handoff',
          'Notes for later phases',
        ],
        use: 'conditional',
        when: 'the orchestrator or a later Brief must act',
        purpose:
          'What the orchestrator or the next worker needs to know or do.',
      },
    ],
  },
  {
    key: 'report-research',
    name: 'Research report',
    summary:
      'A research report gives findings with their sources, how certain each is, and what to do next.',
    sections: [
      {
        key: 'outcome',
        heading: 'Outcome',
        synonyms: ['Summary', 'Answer'],
        use: 'required',
        purpose: 'The answer to the research question in a few sentences.',
      },
      {
        key: 'findings',
        heading: 'Findings',
        synonyms: ['Results'],
        use: 'required',
        purpose: 'Each finding with its evidence.',
      },
      {
        key: 'sources',
        heading: 'Sources',
        synonyms: ['References'],
        use: 'required',
        purpose:
          'Each source with what it supports and whether it was verified.',
      },
      {
        key: 'uncertainty',
        heading: 'Uncertainty',
        synonyms: ['Unverified', 'Limits'],
        use: 'required',
        purpose: 'What is unverified or uncertain, and why.',
      },
      {
        key: 'recommendation',
        heading: 'Recommendation',
        synonyms: ['Next steps'],
        use: 'recommended',
        purpose: 'What to do with the findings.',
      },
    ],
  },
  {
    key: 'report-design',
    name: 'Design report',
    summary:
      'A design report proposes a design with the alternatives and tradeoffs that led to it.',
    sections: [
      {
        key: 'outcome',
        heading: 'Outcome',
        synonyms: ['Summary'],
        use: 'required',
        purpose: 'The proposed design in a few sentences.',
      },
      {
        key: 'design',
        heading: 'Design',
        synonyms: ['Proposal'],
        use: 'required',
        purpose: 'Components, contracts and data, precise enough to brief.',
      },
      {
        key: 'alternatives',
        heading: 'Alternatives',
        synonyms: ['Options'],
        use: 'required',
        purpose: 'Each alternative considered and why it lost.',
      },
      {
        key: 'tradeoffs',
        heading: 'Tradeoffs',
        synonyms: ['Risks'],
        use: 'recommended',
        purpose: 'Costs and risks of the proposal.',
      },
      {
        key: 'decisions',
        heading: 'Proposed decisions',
        synonyms: ['Decisions'],
        use: 'recommended',
        purpose: 'Decisions to record if the design is accepted.',
      },
    ],
  },
  {
    key: 'report-plan',
    name: 'Planning report',
    summary:
      'A planning report delivers a plan: objective, steps, dependencies and how completion is verified.',
    sections: [
      {
        key: 'outcome',
        heading: 'Outcome',
        synonyms: ['Summary', 'Objective'],
        use: 'required',
        purpose: 'What the plan achieves.',
      },
      {
        key: 'steps',
        heading: 'Steps',
        synonyms: ['Phases'],
        use: 'required',
        purpose: 'The steps in order with their size.',
      },
      {
        key: 'dependencies',
        heading: 'Dependencies',
        synonyms: ['Order'],
        use: 'required',
        purpose: 'What depends on what.',
      },
      {
        key: 'verification',
        heading: 'Verification',
        synonyms: ['Acceptance'],
        use: 'required',
        purpose: 'How completion is checked.',
      },
    ],
  },
  {
    key: 'report-review',
    name: 'Review report',
    summary:
      'A review report lists findings by severity, each with its evidence and the fix, and says what was fixed and verified.',
    sections: [
      {
        key: 'outcome',
        heading: 'Outcome',
        synonyms: ['Verdict', 'Summary'],
        use: 'required',
        purpose: 'Accepted, accepted with fixes, or needs rework.',
      },
      {
        key: 'findings',
        heading: 'Findings',
        synonyms: ['Issues', 'Defects'],
        use: 'required',
        purpose:
          'Each finding with severity, evidence (file and line) and the fix.',
      },
      {
        key: 'fixes',
        heading: 'Fixes applied',
        synonyms: ['Fixes'],
        use: 'conditional',
        when: 'the reviewer changed code',
        purpose: 'Each fix with its path.',
      },
      {
        key: 'verification',
        heading: 'Verification',
        synonyms: ['Checks', 'Verify'],
        use: 'conditional',
        when: 'the reviewer ran checks',
        purpose:
          'Each check as command, result, and observed, not run or could not run here.',
      },
    ],
  },
  {
    key: 'report-verification',
    name: 'Verification report',
    summary:
      'A verification report lists each check that was run, its evidence and the overall result.',
    sections: [
      {
        key: 'outcome',
        heading: 'Outcome',
        synonyms: ['Result', 'Summary'],
        use: 'required',
        purpose: 'Passed, failed or partial.',
      },
      {
        key: 'checks',
        heading: 'Checks',
        synonyms: ['Verification', 'Verify'],
        use: 'required',
        purpose:
          'Each check as command, result, and observed, not run or could not run here.',
      },
      {
        key: 'evidence',
        heading: 'Evidence',
        synonyms: ['Output'],
        use: 'recommended',
        purpose: 'Relevant output excerpts, with secrets removed.',
      },
      {
        key: 'not-done',
        heading: 'Not verified',
        synonyms: ['Gaps', 'Unverified'],
        use: 'required',
        purpose: 'What could not be verified and why.',
      },
    ],
  },
  {
    key: 'report-orchestration',
    name: 'Orchestration report',
    summary:
      'An orchestration report summarizes a delegated delivery: what each worker did, what was accepted, what was fixed, what was verified and what remains.',
    sections: [
      {
        key: 'outcome',
        heading: 'Outcome',
        synonyms: ['Summary'],
        use: 'required',
        purpose: 'What the delivery achieved.',
      },
      {
        key: 'workers',
        heading: 'Workers',
        synonyms: ['Delegations', 'Attempts'],
        use: 'required',
        purpose: 'Each Brief with its worker, model, verdict and fixes.',
      },
      {
        key: 'verification',
        heading: 'Verification',
        synonyms: ['Checks'],
        use: 'required',
        purpose:
          'Each check as command, result, and observed, not run or could not run here.',
      },
      {
        key: 'decisions',
        heading: 'Decisions',
        synonyms: [],
        use: 'conditional',
        when: 'Decisions were made or changed',
        purpose: 'Decisions recorded during the delivery.',
      },
      {
        key: 'not-done',
        heading: 'Not done',
        synonyms: ['Remaining work', 'Follow-ups'],
        use: 'required',
        purpose: 'What remains, as Issues where possible.',
      },
    ],
  },
] as const satisfies readonly DocumentTemplate[]

/** Report template per Brief kind; `other` uses the implementation report. */
export const REPORT_TEMPLATE_BY_BRIEF_KIND = {
  research: 'report-research',
  design: 'report-design',
  plan: 'report-plan',
  implementation: 'report-implementation',
  review: 'report-review',
  verification: 'report-verification',
  other: 'report-implementation',
} as const
// END TEMPLATE DATA
```

## Recovery reports

Recovery reports keep their fixed daemon format (agent-delegation plan §12). Their contract keeps the existing description `RECOVERY_REPORT_CONTRACT_DESCRIPTION`, template key `recovery`, and these sections, all `required`, in this order. Install as a `RECOVERY_REPORT_SECTIONS` constant in `contracts.ts`, after the template data:

```ts
export const RECOVERY_REPORT_SECTIONS = [
  {
    key: 'exit',
    heading: 'Exit',
    synonyms: [],
    use: 'required',
    purpose: 'Exit cause, exit code or signal, duration and end reason.',
  },
  {
    key: 'changes',
    heading: 'Changes',
    synonyms: [],
    use: 'required',
    purpose: 'Changed paths against the baseline.',
  },
  {
    key: 'scope',
    heading: 'Scope',
    synonyms: [],
    use: 'required',
    purpose: 'Changed paths inside and outside the Brief scope.',
  },
  {
    key: 'last-activity',
    heading: 'Last activity',
    synonyms: [],
    use: 'required',
    purpose: 'The last recorded activity and its time.',
  },
  {
    key: 'checks',
    heading: 'Checks',
    synonyms: [],
    use: 'required',
    purpose: 'States that 876 observed no checks.',
  },
  {
    key: 'next-action',
    heading: 'Next action',
    synonyms: [],
    use: 'required',
    purpose: 'What to do next.',
  },
] as const satisfies readonly ContractSection[]
```

## Rendered template body

`renderTemplateBody(template)` produces exactly this Markdown (agent-facing; brief 03a implements it):

```
# {name}

{summary}

Sections, in order. Use headings that fit the work; the information must be there.

{one line per section whose use is not "disabled": "- **{heading}** ({useLabel}): {purpose}"}
```

`{useLabel}` is `required`, `recommended`, `optional`, or `when {when}` for `conditional`. Lines are joined with `\n`, and blocks with a blank line.

## Completeness finding texts

The evaluator (brief 03b) emits these strings **exactly**. `{heading}` is the section's `heading` and `{when}` is its `when`.

| Finding code             | Text                                                                                   |
| ------------------------ | -------------------------------------------------------------------------------------- |
| `missing-required`       | `Missing: {heading}.`                                                                  |
| `verification-unmarked`  | `Verification lists a check without "observed", "not run" or "could not run here".`    |
| `verification-empty`     | `Verification lists no checks. Name each check you ran, or say none were run and why.` |
| `unknown-heading` (none) | (no finding: unknown headings are allowed)                                             |

The MCP prints findings after a successful `execution_report_submit` as described in `runtime-text.md` §3.
