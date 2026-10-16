import { HARNESS_REPORTED } from './certify'
import { isClaimedVersionRange, type LoadedCapability } from './capabilities'
import { L1_ONLY_HARNESSES } from './adapters/longtail'
import type { GuardHarness } from './adapters/types'

/**
 * Public support matrix (§16.3), rendered from capability-registry data —
 * never hand-written. Each signed version claim renders separately; simulator
 * evidence cannot be presented as vendor certification.
 */

export const MATRIX_HARNESSES: readonly string[] = [
  'claude-code',
  'codex',
  'muse-code',
  'gemini-cli',
  'cursor',
  'copilot-cli',
  'opencode',
  'cline',
  'windsurf',
  'kiro',
  'droid',
  'augment',
  'amp',
  'aider',
  'continue',
] as const

export type MatrixRow = {
  harness: string
  versionRange: string
  level: 'L3' | 'L2' | 'L1' | 'L0'
  status:
    | 'vendor-certified'
    | 'simulator-passed'
    | 'uncertified'
    | 'tampered'
    | 'unparseable'
  guardKind: string
  failClosed: string
  coversSubagents: string
  coversHostedTools: string
  adminLock: string
  todoTool: string
  todoMirror: string
  suiteVersion: string
  certifiedAt: number | null
  note: string | null
}

function str(value: unknown, fallback: string): string {
  return typeof value === 'string' && value ? value : fallback
}

function bool(value: unknown): string {
  if (value === true) return 'yes'
  if (value === false) return 'no'
  return 'unknown'
}

export function buildSupportMatrix(loaded: LoadedCapability[]): MatrixRow[] {
  return MATRIX_HARNESSES.flatMap((harness) => {
    const l1Only = L1_ONLY_HARNESSES[harness]
    if (l1Only)
      return [
        {
          harness,
          versionRange: 'any',
          level: 'L0',
          status: 'uncertified',
          guardKind: 'none',
          failClosed: 'n/a',
          coversSubagents: 'unknown',
          coversHostedTools: 'unknown',
          adminLock: 'none',
          todoTool: l1Only.todoTool,
          todoMirror: l1Only.todoMirror,
          suiteVersion: 'n/a',
          certifiedAt: null,
          note: l1Only.reason,
        } satisfies MatrixRow,
      ]
    const entries = loaded.filter((entry) => entry.harness === harness)
    const reported =
      (HARNESS_REPORTED as Record<string, Record<string, unknown>>)[harness] ??
      {}
    if (entries.length)
      return entries.map((entry): MatrixRow => {
        if (!('record' in entry))
          return {
            harness,
            versionRange: 'unknown',
            level: 'L1',
            status: entry.status,
            guardKind: str(reported['kind'], 'unknown'),
            failClosed: bool(reported['failClosed']),
            coversSubagents: 'unknown',
            coversHostedTools: 'unknown',
            adminLock: str(reported['adminLock'], 'unknown'),
            todoTool: 'unknown',
            todoMirror: 'unknown',
            suiteVersion: 'n/a',
            certifiedAt: null,
            note:
              entry.status === 'tampered'
                ? 'registry record failed signature verification'
                : 'registry record is malformed',
          }
        const guard = entry.record.guard
        return {
          harness,
          versionRange: entry.record.versionRange,
          level:
            entry.status === 'vendor-certified' &&
            isClaimedVersionRange(entry.record.versionRange)
              ? entry.record.level
              : 'L1',
          status: entry.status,
          guardKind: str(guard['kind'], str(reported['kind'], 'unknown')),
          failClosed: bool(guard['failClosed']),
          coversSubagents: str(guard['coversSubagents'], 'unknown'),
          coversHostedTools: str(guard['coversHostedTools'], 'unknown'),
          adminLock: str(
            guard['adminLock'],
            str(reported['adminLock'], 'unknown')
          ),
          todoTool: entry.record.todo.tool ?? 'none',
          todoMirror: entry.record.todo.mirror,
          suiteVersion: entry.record.suiteVersion,
          certifiedAt: entry.record.certifiedAt,
          note:
            entry.status === 'simulator-passed'
              ? 'simulator passed; real harness execution remains unverified'
              : !isClaimedVersionRange(entry.record.versionRange)
                ? 'unclaimed or unbounded version cannot grant certification'
                : null,
        }
      })
    return [
      {
        harness,
        versionRange: 'uncertified',
        level: 'L1',
        status: 'uncertified',
        guardKind: str(reported['kind'], 'unknown'),
        failClosed: bool(reported['failClosed']),
        coversSubagents: 'unknown',
        coversHostedTools: 'unknown',
        adminLock: str(reported['adminLock'], 'unknown'),
        todoTool: 'unknown',
        todoMirror: 'unknown',
        suiteVersion: 'n/a',
        certifiedAt: null,
        note: 'no capability record for this harness on this host',
      } satisfies MatrixRow,
    ]
  })
}

export function renderMatrixJson(rows: MatrixRow[]): string {
  return JSON.stringify(rows, null, 2)
}

const COLUMNS: { key: keyof MatrixRow; title: string }[] = [
  { key: 'harness', title: 'Harness' },
  { key: 'versionRange', title: 'Versions' },
  { key: 'level', title: 'Level' },
  { key: 'status', title: 'Status' },
  { key: 'guardKind', title: 'Guard' },
  { key: 'failClosed', title: 'Fail-closed' },
  { key: 'coversSubagents', title: 'Subagents' },
  { key: 'coversHostedTools', title: 'Hosted' },
  { key: 'adminLock', title: 'Admin' },
  { key: 'todoTool', title: 'Todo' },
  { key: 'todoMirror', title: 'Mirror' },
  { key: 'suiteVersion', title: 'Suite' },
]

export function renderMatrixText(rows: MatrixRow[]): string {
  const widths = COLUMNS.map((column) =>
    Math.max(
      column.title.length,
      ...rows.map((row) => String(row[column.key]).length)
    )
  )
  const line = (cells: string[]) =>
    cells.map((cell, i) => cell.padEnd(widths[i] as number)).join('  ')
  return [
    line(COLUMNS.map((column) => column.title)),
    ...rows.map((row) =>
      line(COLUMNS.map((column) => String(row[column.key])))
    ),
  ].join('\n')
}

/**
 * Stable markdown for the checked-in matrix doc. Volatile fields
 * (certifiedAt) are omitted so the doc is reproducible from records.
 */
export function renderMatrixMarkdown(rows: MatrixRow[]): string {
  const header =
    '| Harness | Versions | Level | Status | Guard | Fail-closed | Subagents | Hosted | Admin | Todo | Mirror | Suite |'
  const rule =
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |'
  const body = rows.map(
    (row) =>
      `| ${row.harness} | ${row.versionRange} | ${row.level} | ${row.status} | ${row.guardKind} | ${row.failClosed} | ${row.coversSubagents} | ${row.coversHostedTools} | ${row.adminLock} | ${row.todoTool} | ${row.todoMirror} | ${row.suiteVersion} |`
  )
  const notes = rows.flatMap((row) =>
    row.note ? [`- **${row.harness} ${row.versionRange}**: ${row.note}.`] : []
  )
  return [
    '# 876 Live Admission — support matrix',
    '',
    '> Generated from capability-registry records by `876 matrix --markdown`.',
    '> Do not hand-edit: regenerate after certification runs.',
    '',
    header,
    rule,
    ...body,
    ...(notes.length ? ['', ...notes] : []),
    '',
  ].join('\n')
}

export function guardHarnessList(): GuardHarness[] {
  return MATRIX_HARNESSES.filter(
    (harness): harness is GuardHarness => !(harness in L1_ONLY_HARNESSES)
  )
}
