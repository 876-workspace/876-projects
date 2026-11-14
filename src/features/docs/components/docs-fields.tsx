import type { ReactNode } from 'react'
import type { DocsUnitKind } from '@876/projects/contracts'
import { DOCS_TEMPLATES } from '@876/projects/contracts'

import {
  BUSINESS_RULE_STATUS,
  humanizeFieldName,
  inferUnitKind,
  templateColumns,
  templateFieldType,
} from '../docs-units.js'

const TONE_CLASSES = {
  good: 'border-good/30 bg-good-soft text-fg',
  warn: 'border-warn/30 bg-warn-soft text-fg',
  bad: 'border-bad/30 bg-bad-soft text-fg',
} as const

const MONO_COLUMNS = new Set(['type', 'in', 'source', 'code', 'status'])

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function isEmpty(value: unknown) {
  return (
    value === null ||
    value === undefined ||
    value === '' ||
    (Array.isArray(value) && value.length === 0)
  )
}

function Code({ children }: { children: ReactNode }) {
  return (
    <code className="bg-fg/[0.06] rounded px-1.5 py-0.5 font-mono text-[0.85em]">
      {children}
    </code>
  )
}

function renderCell(value: unknown, column: string): ReactNode {
  if (value === null || value === undefined || value === '')
    return <span className="text-fg-muted">—</span>
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'string' || typeof value === 'number') {
    return MONO_COLUMNS.has(column) ? (
      <Code>{String(value)}</Code>
    ) : (
      String(value)
    )
  }
  return <Code>{JSON.stringify(value)}</Code>
}

function FieldTable({
  rows,
  columns,
}: {
  rows: Record<string, unknown>[]
  columns: string[]
}) {
  return (
    <div className="border-line my-2 overflow-x-auto rounded-md border">
      <table className="text-small w-full text-left">
        <thead className="bg-fg/[0.04]">
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col" className="px-3 py-2 font-medium">
                {humanizeFieldName(column)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-line border-t align-top">
              {columns.map((column) => (
                <td key={column} className="px-3 py-2 break-words">
                  {renderCell(row[column], column)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ScalarText({ value }: { value: unknown }) {
  if (typeof value === 'boolean') return <>{value ? 'Yes' : 'No'}</>
  return <>{String(value)}</>
}

function FieldValue({
  name,
  value,
  type,
}: {
  name: string
  value: unknown
  type: string | undefined
}) {
  if (Array.isArray(value)) {
    if (value.every(isRecord)) {
      const declared = templateColumns(type) ?? []
      const extra: string[] = []
      for (const row of value as Record<string, unknown>[])
        for (const key of Object.keys(row))
          if (!declared.includes(key) && !extra.includes(key)) extra.push(key)
      return (
        <FieldTable
          rows={value as Record<string, unknown>[]}
          columns={[...declared, ...extra]}
        />
      )
    }
    return (
      <ul className="my-2 list-disc pl-5">
        {value.map((item, index) => (
          <li key={index} className="my-0.5">
            {typeof item === 'string' || typeof item === 'number' ? (
              String(item)
            ) : (
              <Code>{JSON.stringify(item)}</Code>
            )}
          </li>
        ))}
      </ul>
    )
  }
  if (isRecord(value)) {
    return (
      <dl className="my-2 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1">
        {Object.entries(value).map(([key, entry]) => (
          <div key={key} className="contents">
            <dt className="text-fg-muted">{humanizeFieldName(key)}</dt>
            <dd className="min-w-0 break-words">
              {isRecord(entry) || Array.isArray(entry) ? (
                <pre className="bg-fg/[0.04] overflow-x-auto rounded-md p-2 text-[0.8125rem]">
                  {JSON.stringify(entry, null, 2)}
                </pre>
              ) : (
                <ScalarText value={entry} />
              )}
            </dd>
          </div>
        ))}
      </dl>
    )
  }
  return (
    <p className="my-2" data-field={name}>
      <ScalarText value={value} />
    </p>
  )
}

/**
 * Structured fields of a documentation unit, rendered from the template for
 * its kind: object arrays as tables, string arrays as lists, scalars as a
 * definition list.
 */
export function DocsFields({
  fields: storedFields,
  kind: declaredKind,
  omit = [],
  only,
}: {
  fields: Record<string, unknown>
  kind: DocsUnitKind | null
  /** Field names rendered elsewhere (for example the code panel). */
  omit?: readonly string[]
  /** When given, only these field names are rendered (a page block's fields). */
  only?: readonly string[]
}) {
  const kind = declaredKind ?? inferUnitKind(storedFields)
  const fields = { ...storedFields }
  if (kind === 'endpoint' && 'scopes' in fields) {
    if (!('permissions' in fields)) fields.permissions = fields.scopes
    delete fields.scopes
  }
  const order = kind ? DOCS_TEMPLATES[kind].fields.map((f) => f.name) : []
  const names = [
    ...order.filter((name) => name in fields),
    ...Object.keys(fields).filter((name) => !order.includes(name)),
  ].filter(
    (name) =>
      !omit.includes(name) && (only === undefined || only.includes(name))
  )

  const ruleStatus =
    kind === 'business-rule' && typeof fields.status === 'string'
      ? (
          BUSINESS_RULE_STATUS as Record<
            string,
            { label: string; tone: keyof typeof TONE_CLASSES }
          >
        )[fields.status]
      : undefined
  const questions =
    kind === 'business-rule' && Array.isArray(fields.openQuestions)
      ? fields.openQuestions.filter(
          (q): q is string => typeof q === 'string' && q.trim() !== ''
        )
      : []

  const handled = new Set<string>()
  if (ruleStatus) handled.add('status')
  if (kind === 'business-rule' && Array.isArray(fields.openQuestions))
    handled.add('openQuestions')

  const scalars = names.filter(
    (name) =>
      !handled.has(name) &&
      !isEmpty(fields[name]) &&
      !Array.isArray(fields[name]) &&
      !isRecord(fields[name]) &&
      (String(fields[name]).length < 80 || name === 'path' || name === 'method')
  )
  const blocks = names.filter(
    (name) => !handled.has(name) && !scalars.includes(name)
  )

  return (
    <div className="mt-3 flex flex-col gap-4" data-testid="docs-fields">
      {ruleStatus ? (
        <p>
          <span
            className={`text-small inline-block rounded-full border px-2.5 py-0.5 font-medium ${TONE_CLASSES[ruleStatus.tone]}`}
            data-tone={ruleStatus.tone}
          >
            {ruleStatus.label}
          </span>
        </p>
      ) : null}
      {scalars.length > 0 ? (
        <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-1.5">
          {scalars.map((name) => (
            <div key={name} className="contents">
              <dt className="text-fg-muted text-small">
                {humanizeFieldName(name)}
              </dt>
              <dd className="min-w-0 break-words">
                {name === 'signature' ||
                name === 'path' ||
                name === 'method' ? (
                  <Code>{String(fields[name])}</Code>
                ) : (
                  <ScalarText value={fields[name]} />
                )}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {blocks.map((name) => (
        <div key={name}>
          <h3 className="text-fg text-body font-semibold">
            {humanizeFieldName(name)}
          </h3>
          {isEmpty(fields[name]) ? (
            <p className="text-fg-muted text-small my-1">None</p>
          ) : (
            <FieldValue
              name={name}
              value={fields[name]}
              type={templateFieldType(kind, name)}
            />
          )}
        </div>
      ))}
      {questions.length > 0 ? (
        <div
          role="note"
          className="border-warn/30 bg-warn-soft rounded-md border px-3 py-2.5"
        >
          <p className="text-small font-medium">Open questions</p>
          <ul className="text-small mt-1 list-disc pl-5">
            {questions.map((question, index) => (
              <li key={index}>{question}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
