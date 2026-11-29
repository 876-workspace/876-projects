import type {
  SoftwareModuleBook,
  SoftwareStatement,
  StatementCoverage,
} from '@876/projects/contracts'

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`

/** Counts in words: "8 of 11 rules have a test", "3 differ", "5 questions". */
export function coverageWords(coverage: StatementCoverage): string[] {
  if (coverage.statements === 0) return ['No rules yet']
  const words = [
    `${coverage.verified} of ${plural(coverage.statements, 'rule')} ${
      coverage.verified === 1 ? 'has' : 'have'
    } a test`,
  ]
  if (coverage.differs > 0)
    words.push(
      `${coverage.differs} ${coverage.differs === 1 ? 'differs' : 'differ'}`
    )
  if (coverage.undecided > 0) words.push(plural(coverage.undecided, 'question'))
  return words
}

export type StatementFactWords = {
  agreed: string
  code: string
  proof: string
  reviewed: string
  tone: { agreed: Tone; code: Tone; proof: Tone; reviewed: Tone }
}
export type Tone = 'positive' | 'negative' | 'warning' | 'neutral'

const AGREED: Record<SoftwareStatement['intent'], [string, Tone]> = {
  agreed: ['Agreed', 'positive'],
  proposed: ['Proposed, not agreed yet', 'warning'],
  undecided: ['Not decided', 'warning'],
  rejected: ['Rejected', 'negative'],
  retired: ['Retired', 'neutral'],
}
const CODE: Record<SoftwareStatement['observed'], [string, Tone]> = {
  matches: ['Code does this', 'positive'],
  differs: ['Code does something else', 'negative'],
  absent: ['Not in the code', 'warning'],
  unknown: ['Code not checked', 'neutral'],
}

/** Each fact is a sentence, so status never depends on colour alone. */
export function statementFactWords(
  statement: SoftwareStatement,
  failingProof: boolean
): StatementFactWords {
  const [agreed, agreedTone] = AGREED[statement.facts.agreed]
  const [code, codeTone] = CODE[statement.facts.observed]
  const proof = statement.facts.verified
    ? 'Tested and passing'
    : failingProof
      ? 'Test is failing'
      : 'No passing test'
  return {
    agreed,
    code,
    proof,
    reviewed: statement.facts.reviewed
      ? 'Read by a person'
      : 'Not read by a person',
    tone: {
      agreed: agreedTone,
      code: codeTone,
      proof: statement.facts.verified
        ? 'positive'
        : failingProof
          ? 'negative'
          : 'neutral',
      reviewed: statement.facts.reviewed ? 'positive' : 'neutral',
    },
  }
}

const RELATION_VERB: Record<string, [out: string, incoming: string]> = {
  contains: ['contains', 'is part of'],
  implements: ['implements', 'is implemented by'],
  configures: ['is configured by', 'configures'],
  authorizes: ['is authorized by', 'authorizes'],
  triggers: ['triggers', 'is triggered by'],
  handles: ['handles', 'is handled by'],
  verifies: ['is verified by', 'verifies'],
  documents: ['is documented by', 'documents'],
  replaces: ['replaces', 'is replaced by'],
  'depends-on': ['depends on', 'is needed by'],
  uses: ['uses', 'is used by'],
  calls: ['calls', 'is called by'],
  exposes: ['exposes', 'is exposed by'],
  consumes: ['consumes', 'is consumed by'],
  'owns-data': ['owns the data of', 'has its data owned by'],
  'reads-from': ['reads from', 'is read by'],
  'writes-to': ['writes to', 'is written to by'],
  'integrates-with': ['works with', 'works with'],
}

/** "Late fees uses Invoices." */
export function relationSentence(
  moduleName: string,
  type: string,
  direction: 'out' | 'in',
  otherName: string
): string {
  const verbs = RELATION_VERB[type] ?? [
    type.replaceAll('-', ' '),
    type.replaceAll('-', ' '),
  ]
  const verb = direction === 'out' ? verbs[0] : verbs[1]
  return direction === 'out'
    ? `${moduleName} ${verb} ${otherName}.`
    : `${otherName} ${verb} ${moduleName}.`
}

export type ModuleTab =
  'overview' | 'rules' | 'flows' | 'settings' | 'technical' | 'history'

export const MODULE_TAB_LABELS: Record<ModuleTab, string> = {
  overview: 'Overview',
  rules: 'Rules',
  flows: 'Flows',
  settings: 'Settings',
  technical: 'Technical',
  history: 'History',
}

/** Empty tabs do not render. Overview always does: it is where a module starts. */
export function availableTabs(book: SoftwareModuleBook): ModuleTab[] {
  const tabs: ModuleTab[] = ['overview']
  if (book.understanding.statements.length > 0) tabs.push('rules')
  if (book.lifecycles.length > 0) tabs.push('flows')
  if (book.settings.length > 0) tabs.push('settings')
  if (
    book.bindings.length > 0 ||
    book.statementBindings.length > 0 ||
    book.children.length > 0 ||
    book.docsPages.length > 0 ||
    book.relations.length > 0 ||
    (book.why?.decisions.length ?? 0) > 0
  )
    tabs.push('technical')
  if (
    book.understanding.changes.length > 0 ||
    book.understanding.issues.length > 0 ||
    book.workLinks.length > 0
  )
    tabs.push('history')
  return tabs
}

export function parseTab(
  value: string | undefined,
  tabs: ModuleTab[]
): ModuleTab {
  return tabs.find((tab) => tab === value) ?? 'overview'
}
