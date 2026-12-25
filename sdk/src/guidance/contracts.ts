import { z } from 'zod'
import type { BriefKind } from '../brief-kind.js'

// BEGIN TEMPLATE DATA (installed verbatim from the preferences-and-planning-records guidance in 876 Projects)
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
          'Markdown table of every phase with its distinct workstream name, Issue, Brief, dependencies and parallel waves. Keep worker routing, host limits, retries and verbatim chat approvals in runbook.md.',
      },
      {
        key: 'documentation',
        heading: 'Documentation',
        synonyms: ['Docs', 'Documentation impact'],
        use: 'recommended',
        purpose:
          'Decide the pages before the code. List each page the work will add or change: | Page title | Kind | Menu label | Doc set | Group | New or update |. Also each undecided question it settles, by Decision.',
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
        heading: 'Verification',
        synonyms: ['Release gate', 'Definition of done', 'Acceptance', 'Checks'],
        use: 'conditional',
        when: 'the delivery ships to users',
        purpose:
          'The package checks and concrete end-to-end scenarios that prove the implementation before release.',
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
      'A Brief is one detailed, code-level worker assignment: objective, owned files, verified current code, exact target design and behaviour tables, patterns to copy, ordered steps, tests, constraints and verification.',
    sections: [
      {
        key: 'goal',
        heading: 'Objective',
        synonyms: ['Goal', 'Outcome'],
        use: 'required',
        purpose:
          'One or two sentences: the end state this Brief produces and how its completion is proven.',
      },
      {
        key: 'scope',
        heading: 'Scope',
        synonyms: ['Touches', 'Files you own', 'Your paths', 'Boundaries'],
        use: 'required',
        purpose:
          'Files the worker owns and rules to read first; keep shared-tree git instructions in 00-shared-rules.md.',
      },
      {
        key: 'context',
        heading: 'Current code',
        synonyms: [
          'Context',
          'Background',
          'What exists',
          'Relevant code and contracts',
        ],
        use: 'conditional',
        when: 'existing code must be reused, modified or preserved',
        purpose:
          'Verified file:line facts about the existing code and contracts the worker builds on.',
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
        key: 'contracts',
        heading: 'Target design',
        synonyms: [
          'Target',
          'Target shape',
          'Contracts',
          'Interfaces',
          'API contracts',
          'Types',
          'Requirements',
        ],
        use: 'required',
        purpose:
          'Code-level specification: exact fields, types, signatures, routes, SDK names, error codes, permission keys and behaviour tables (state transitions, debits/credits, defaults). Include code skeletons for small/free models and for posting, balances, migrations or backfills; never paste whole implementations.',
      },
      {
        key: 'data',
        heading: 'Data and migrations',
        synonyms: ['Data model', 'Migration', 'Schema'],
        use: 'conditional',
        when: 'schema or persistence changes',
        purpose: 'Exact schema changes, migration order, backfill and safety rules.',
      },
      {
        key: 'patterns',
        heading: 'Patterns to copy',
        synonyms: ['Patterns', 'Precedents', 'Conventions'],
        use: 'recommended',
        purpose:
          'File:line pointers to existing modules, helpers or tests whose conventions this change should match.',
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
        purpose: 'Screens, components, responsive breakpoints and states to build.',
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
        synonyms: ['Implementation steps', 'Implementation', 'Parts', 'Plan'],
        use: 'recommended',
        purpose: 'Ordered implementation steps, including deletions.',
      },
      {
        key: 'tests',
        heading: 'Tests to write',
        synonyms: ['Tests', 'Test cases'],
        use: 'recommended',
        purpose:
          'Named test files and test cases with fixtures and expected values.',
      },
      {
        key: 'constraints',
        heading: 'Constraints',
        synonyms: ['Do not', 'Out of scope', 'Not in this Brief'],
        use: 'recommended',
        purpose:
          'What the worker must not touch or change, so it stays inside scope.',
      },
      {
        key: 'done-when',
        heading: 'Acceptance criteria',
        synonyms: ['Done when', 'Acceptance', 'Completion'],
        use: 'required',
        purpose: 'Checkable conditions that prove the Brief complete.',
      },
      {
        key: 'docs',
        heading: 'Pages you write',
        synonyms: ['Docs you must publish', 'Docs to publish', 'Documentation'],
        use: 'recommended',
        purpose:
          "The rows of the Plan's Documentation table this worker owns: | Page title | Kind | Menu label | Doc set | Group | New or update |. The worker writes those pages after its code works, then runs the docs.check workflow. Also the Decisions that govern its code.",
      },
      {
        key: 'verification',
        heading: 'Verification',
        synonyms: ['Tests to run', 'Checks', 'Verify'],
        use: 'required',
        purpose:
          'Exact commands to run and what each must show; separate checks the worker runs from heavy checks reserved for the orchestrator.',
      },
      {
        key: 'report',
        heading: 'Report',
        synonyms: ['Report path', 'Reporting', 'Deliverables'],
        use: 'required',
        purpose: 'Where and how the worker reports.',
      },
    ],
  },
  {
    key: 'brief-small',
    name: 'Small Brief',
    summary:
      'A small Brief is for a less capable or small-context model. Every step names its file and function, includes a code skeleton and exact shapes, leaves no open choice, and ends with a proving command.',
    sections: [
      {
        key: 'goal',
        heading: 'Objective',
        synonyms: ['Goal', 'Outcome'],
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
        heading: 'Current code',
        synonyms: ['Context', 'Background', 'What exists'],
        use: 'required',
        purpose:
          'Every existing function, type and file the worker touches or calls, with file:line paths.',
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
        synonyms: ['Touches', 'Files you own', 'Your paths'],
        use: 'required',
        purpose:
          'Every file the worker may change; everything else is out of scope.',
      },
      {
        key: 'steps',
        heading: 'Steps',
        synonyms: ['Implementation', 'Target design'],
        use: 'required',
        purpose:
          'Numbered steps; each names the file, the function, a code skeleton or exact shape, and the check that proves it.',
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
        purpose: 'Each test file, case name, fixture and expected value.',
      },
      {
        key: 'done-when',
        heading: 'Acceptance criteria',
        synonyms: ['Done when', 'Acceptance'],
        use: 'required',
        purpose: 'Checkable conditions, each with its command.',
      },
      {
        key: 'docs',
        heading: 'Pages you write',
        synonyms: ['Docs you must publish', 'Docs to publish', 'Documentation'],
        use: 'recommended',
        purpose:
          "The rows of the Plan's Documentation table this worker owns: | Page title | Kind | Menu label | Doc set | Group | New or update |. The worker writes those pages after its code works, then runs the docs.check workflow. Also the Decisions that govern its code.",
      },
      {
        key: 'not-in-this-brief',
        heading: 'Constraints',
        synonyms: ['Not in this Brief', 'Out of scope', 'Do not'],
        use: 'required',
        purpose:
          'Work that belongs to other Briefs, so the worker does not start it.',
      },
      {
        key: 'report',
        heading: 'Report',
        synonyms: ['Report path', 'Deliverables'],
        use: 'required',
        purpose: 'Where and how the worker reports.',
      },
    ],
  },
  {
    key: 'brief-documentation',
    name: 'Documentation Brief',
    summary:
      'A documentation Brief asks one worker to document one Software Entity and what is under it, without changing code.',
    sections: [
      {
        key: 'goal',
        heading: 'Goal',
        synonyms: [],
        use: 'required',
        purpose: 'One sentence: the entity to document and the depth to reach.',
      },
      {
        key: 'entity',
        heading: 'Entity',
        synonyms: [],
        use: 'required',
        purpose:
          'The Software Entity by key, and the keys of the entities under it that are in scope.',
      },
      {
        key: 'scope',
        heading: 'Scope',
        synonyms: [],
        use: 'required',
        purpose:
          'The source paths the worker may read, and a statement that no code is changed.',
      },
      {
        key: 'pages',
        heading: 'Pages to publish',
        synonyms: [],
        use: 'required',
        purpose: 'The page list from projects_read resource docs_gap: kind, unit key and state.',
      },
      {
        key: 'known',
        heading: 'What is already known',
        synonyms: [],
        use: 'conditional',
        when: 'any exist',
        purpose:
          'Decisions that govern this entity and facts the worker must not rediscover.',
      },
      {
        key: 'verification',
        heading: 'Verification',
        synonyms: [],
        use: 'required',
        purpose:
          'projects_read resource docs_gap for the entity lists nothing, or only questions for a person.',
      },
      {
        key: 'report',
        heading: 'Report',
        synonyms: [],
        use: 'required',
        purpose: 'Where the report goes and its template.',
      },
    ],
  },
  {
    key: 'decision',
    name: 'Decision',
    summary:
      'A Decision records one hard-to-reverse choice as a title and one short paragraph of one to three sentences (context, choice and reason), written only when the choice is hard to reverse, surprising without context and had a real trade-off. Cite it instead of repeating it.',
    sections: [
      {
        key: 'decision',
        heading: 'Decision',
        synonyms: ['Context', 'Rationale', 'Why'],
        use: 'required',
        purpose:
          'One short paragraph of one to three sentences: the situation, what was chosen (stated so it can be checked), and why. Omit boilerplate headings.',
      },
      {
        key: 'alternatives',
        heading: 'Considered options',
        synonyms: ['Alternatives considered', 'Alternatives', 'Options'],
        use: 'optional',
        purpose:
          'Only when an option was close enough that someone might propose it again: each option and why it was not chosen.',
      },
      {
        key: 'consequences',
        heading: 'Consequences',
        synonyms: ['Implications', 'Tradeoffs'],
        use: 'optional',
        purpose:
          'Only when there is a concrete cost, limit or follow-up nobody would guess from the decision itself.',
      },
    ],
  },
  {
    key: 'report-implementation',
    name: 'Implementation report',
    summary:
      'An implementation report records each fact once: a brief summary, changed files, how the software works now, verification table, any deviations or limitations, and follow-up actions.',
    sections: [
      {
        key: 'outcome',
        heading: 'Summary',
        synonyms: ['Outcome', 'Status', 'Result'],
        use: 'required',
        purpose:
          'Complete, partial or blocked, and the headline result in 1 to 2 plain sentences (no file list).',
      },
      {
        key: 'changes',
        heading: 'Changed files',
        synonyms: [
          'Changes',
          'Work performed',
          'What was done',
          'What changed',
          'Work',
          'Changed paths',
          'Files by group',
          'Files',
          'Deliverables',
        ],
        use: 'required',
        purpose:
          'One bullet per changed path stating what changed, or "none". Do not repeat this list in a separate Work performed section.',
      },
      {
        key: 'walkthrough',
        heading: 'How it works now',
        synonyms: ['Walkthrough', 'How it works', 'Explanation'],
        use: 'required',
        purpose:
          'Explain the resulting behaviour in plain words for someone who will not read the code: where it starts, each step in order, rules applied, and the entry file to read. Feeds docs.draft directly.',
      },
      {
        key: 'docs',
        heading: 'Documentation',
        synonyms: ['Docs', 'Docs published', 'Docs impact', 'Docs & 876 notes'],
        use: 'recommended',
        purpose:
          'Each page published or updated by unit key, each no-impact reason, and each question for a person. Omit when 876 appends the Documentation section automatically.',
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
        heading: 'Deviations and known limitations',
        synonyms: [
          'Decisions taken and deviations',
          'Deviations',
          'Known limitations',
          'Decisions',
          'Out-of-scope edits',
          'Out of scope',
          'Limits and scope decisions',
        ],
        use: 'conditional',
        when: 'the worker deviated from the Brief, edited outside scope, or left known limitations',
        purpose:
          'Each deviation, out-of-scope edit, pre-existing failure observed, or known limitation with its reason.',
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
          'Markdown table (`| Check | Result | Observation |`) with exact counts and observed, not run, or could not run here.',
      },
      {
        key: 'not-done',
        heading: 'Follow-up actions',
        synonyms: [
          'Not done',
          'Remaining work',
          'Undone',
          'Blockers',
          'Left',
          'Notes for the orchestrator',
          'Orchestrator handoff',
          'Next steps',
        ],
        use: 'required',
        purpose:
          'Concrete remaining work and orchestrator actions (migrations, typechecks, docs checks) with paths, or "none".',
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
    key: 'report-documentation',
    name: 'Documentation report',
    summary:
      'What one documentation Brief published, what it could not confirm and what a person has to decide.',
    sections: [
      {
        key: 'outcome',
        heading: 'Outcome',
        synonyms: [],
        use: 'required',
        purpose: 'What is now documented, in three to eight plain sentences.',
      },
      {
        key: 'pages',
        heading: 'Pages published',
        synonyms: [],
        use: 'required',
        purpose:
          'Each unit key, its kind and whether it is complete at the depth.',
      },
      {
        key: 'unconfirmed',
        heading: 'Could not confirm',
        synonyms: [],
        use: 'required',
        purpose:
          'Each statement published as inferred, and what would confirm it.',
      },
      {
        key: 'questions',
        heading: 'Questions for a person',
        synonyms: [],
        use: 'required',
        purpose:
          'Each choice the code makes that nobody decided, as a question with the options the code allows.',
      },
      {
        key: 'not-done',
        heading: 'Not done',
        synonyms: [],
        use: 'required',
        purpose: 'Pages still missing, with the reason.',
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
  documentation: 'report-documentation',
  other: 'report-implementation',
} as const
// END TEMPLATE DATA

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

export const contractSectionSchema = z.object({
  key: z.string(),
  heading: z.string(),
  synonyms: z.array(z.string()),
  use: z.enum([
    'required',
    'conditional',
    'recommended',
    'optional',
    'disabled',
  ]),
  when: z.string().optional(),
  purpose: z.string(),
})

export const reportFindingSchema = z.object({
  code: z.enum([
    'missing-required',
    'verification-unmarked',
    'verification-empty',
  ]),
  sectionKey: z.string().optional(),
  text: z.string(),
})
export type ReportFinding = z.infer<typeof reportFindingSchema>

export function findTemplate(key: string): DocumentTemplate | undefined {
  return DOCUMENT_TEMPLATES.find((t) => t.key === key)
}

export function renderTemplateBody(template: DocumentTemplate): string {
  const label = (s: ContractSection) =>
    s.use === 'conditional' ? `when ${s.when}` : s.use
  const lines = template.sections
    .filter((s) => s.use !== 'disabled')
    .map((s) => `- **${s.heading}** (${label(s)}): ${s.purpose}`)
  return [
    `# ${template.name}`,
    template.summary,
    'Sections, in order. Use headings that fit the work; the information must be there.',
    lines.join('\n'),
  ].join('\n\n')
}

export function reportSectionsForKind(kind: BriefKind | 'recovery') {
  if (kind === 'recovery') {
    return {
      template: 'recovery',
      sections: RECOVERY_REPORT_SECTIONS,
    }
  }
  const templateKey = REPORT_TEMPLATE_BY_BRIEF_KIND[kind]
  return {
    template: templateKey,
    sections: findTemplate(templateKey)!.sections,
  }
}

const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[:*`_]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

type Heading = { level: number; title: string; line: number }

/** Headings outside fenced code blocks; a `#` line inside a fence is code. */
function headings(markdown: string): Heading[] {
  let fence: string | null = null
  return markdown.split('\n').flatMap((text, line) => {
    const marker = /^\s*(`{3,}|~{3,})/.exec(text)?.[1]
    if (marker) {
      if (fence === null) fence = marker[0]!
      else if (marker[0] === fence[0] && marker.length >= fence.length)
        fence = null
      return []
    }
    if (fence !== null) return []
    const match = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(text)
    return match
      ? [{ level: match[1]!.length, title: normalize(match[2]!), line }]
      : []
  })
}

export function extractSections(
  markdown: string,
  headingNames: readonly string[]
): { heading: string; text: string | null }[] {
  const found = headings(markdown)
  const lines = markdown.split('\n')
  return headingNames.map((heading) => {
    const target = normalize(heading)
    const matched = found.find((h) => h.title === target)
    if (!matched) return { heading, text: null }
    const next = found.find(
      (h) => h.line > matched.line && h.level <= matched.level
    )
    const text = lines
      .slice(matched.line + 1, next ? next.line : lines.length)
      .join('\n')
      .trim()
    return { heading, text }
  })
}

function matches(section: ContractSection, title: string) {
  return [section.heading, ...section.synonyms]
    .map(normalize)
    .some(
      (name) =>
        title === name ||
        title.startsWith(`${name} `) ||
        title.startsWith(`${name}(`)
    )
}

export function evaluateDocument(
  templateKey: string,
  body: string,
  options?: { only?: readonly string[] }
): ReportFinding[] {
  const sections = findTemplate(templateKey)?.sections ?? []
  const found = headings(body)
  return sections
    .filter(
      (section) =>
        section.use === 'required' &&
        (!options?.only || options.only.includes(section.key)) &&
        !found.some((heading) => matches(section, heading.title))
    )
    .map((section) => ({
      code: 'missing-required',
      sectionKey: section.key,
      text: `Missing: ${section.heading}.`,
    }))
}

export function formatCompletenessMessage(
  mode: 'warn' | 'block',
  document: string,
  sections: readonly string[]
): string {
  return mode === 'warn'
    ? `Missing sections in ${document}: ${sections.join(', ')}. Saved. Add them so someone without your context can do the work.`
    : `Missing sections in ${document}: ${sections.join(', ')}. Not saved. Add them and try again.`
}

export function evaluateReport(
  markdown: string,
  kind: BriefKind | 'recovery'
): ReportFinding[] {
  if (kind === 'recovery') return []
  const { sections } = reportSectionsForKind(kind)
  const found = headings(markdown)
  const lines = markdown.split('\n')
  const findings = evaluateDocument(
    REPORT_TEMPLATE_BY_BRIEF_KIND[kind],
    markdown
  )
  const verification = sections.find(
    (s) => s.key === 'verification' || s.key === 'checks'
  )
  const heading = verification
    ? found.find((h) => matches(verification, h.title))
    : undefined
  if (heading) {
    const next = found.find(
      (h) => h.line > heading.line && h.level <= heading.level
    )
    const body = lines.slice(heading.line + 1, next ? next.line : lines.length)
    // A table's header row and the rule under it are not checks.
    const rule = /^\s*\|\s*:?-{2,}/
    const checks = body.filter(
      (l, index) =>
        /^\s*[-*]\s+\S/.test(l) ||
        (/^\s*\|/.test(l) && !rule.test(l) && !rule.test(body[index + 1] ?? ''))
    )
    if (checks.length === 0)
      findings.push({
        code: 'verification-empty',
        sectionKey: verification!.key,
        text: 'Verification lists no checks. Name each check you ran, or say none were run and why.',
      })
    else if (
      checks.some(
        (l) => !/observed|not[ -]run|could[ -]not[ -]run[ -]here/i.test(l)
      )
    )
      findings.push({
        code: 'verification-unmarked',
        sectionKey: verification!.key,
        text: 'Verification lists a check without "observed", "not run" or "could not run here".',
      })
  }
  return findings
}
