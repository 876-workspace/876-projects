import { HARNESS_REPORTED } from './certify'
import type { LoadedCapability } from './capabilities'
import type { GuardHarness } from './adapters/types'

/**
 * Public support matrix (§16.3), rendered from capability-registry data —
 * never hand-written. Marketing/enforcement claims may only use the level
 * shown here. Unknown versions and tampered/unparseable records render at
 * L1 with their status disclosed.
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
] as const

/** Harnesses with no command-hook guard transport (L1 by construction). */
const UNGUARDED: Record<string, string> = {
  opencode: 'no command-hook transport; plugin events only',
  cline: 'script hooks cannot fail closed; no proven session identity',
}

export type MatrixRow = {
  harness: string
  versionRange: string
  level: 'L3' | 'L2' | 'L1' | 'L0'
  status: 'certified' | 'uncertified' | 'tampered' | 'unparseable'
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
  const byHarness = new Map(loaded.map((entry) => [entry.harness, entry]))
  return MATRIX_HARNESSES.map((harness) => {
    const unguardedReason = UNGUARDED[harness]
    if (unguardedReason)
      return {
        harness,
        versionRange: 'any',
        level: 'L1',
        status: 'uncertified',
        guardKind: 'none',
        failClosed: 'n/a',
        coversSubagents: 'unknown',
        coversHostedTools: 'unknown',
        adminLock: 'none',
        todoTool: harness === 'opencode' ? 'todo tools' : 'Focus Chain file',
        todoMirror: harness === 'opencode' ? 'plugin-event' : 'file-watch',
        suiteVersion: 'n/a',
        certifiedAt: null,
        note: unguardedReason,
      } satisfies MatrixRow
    const entry = byHarness.get(harness)
    const reported =
      (HARNESS_REPORTED as Record<string, Record<string, unknown>>)[harness] ??
      {}
    if (entry?.status === 'certified') {
      const guard = entry.record.guard
      return {
        harness,
        versionRange: entry.record.versionRange,
        level: entry.record.level,
        status: 'certified',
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
        note: null,
      } satisfies MatrixRow
    }
    const status =
      entry?.status === 'tampered' || entry?.status === 'unparseable'
        ? entry.status
        : 'uncertified'
    return {
      harness,
      versionRange: 'uncertified',
      level: 'L1',
      status,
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
        status === 'tampered'
          ? 'registry record failed signature verification'
          : status === 'unparseable'
            ? 'registry record is malformed'
            : 'no certified record for this harness on this host',
    } satisfies MatrixRow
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
    row.note ? [`- **${row.harness}**: ${row.note}.`] : []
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
    (harness): harness is GuardHarness => !(harness in UNGUARDED)
  )
}
