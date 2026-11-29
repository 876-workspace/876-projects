import Link from 'next/link'
import type { ReactNode } from 'react'
import type { DocsUnitKind } from '@876/projects/contracts'
import { DOCS_TEMPLATES } from '@876/projects/contracts'

import { docsPageHref } from '../docs-tree.js'
import {
  docsFieldLabel,
  docsFieldTier,
  docsKeyName,
  humanizeFieldName,
  inferUnitKind,
  isDocsUnitKey,
  templateColumns,
  templateFieldType,
  type DocsKeyReferences,
} from '../docs-units.js'

/**
 * How keys are shown. In the reader tier a unit key or an entity key is a
 * link to its page or the page's name, never the raw key (D05). The detail
 * tier (How it's built) shows keys as written.
 */
type KeyContext = { base: string; references?: DocsKeyReferences } | null

function KeyName({
  value,
  keys,
}: {
  value: string
  keys: NonNullable<KeyContext>
}) {
  const reference = keys.references?.get(value)
  const title = reference?.title ?? docsKeyName(value)
  return reference?.pageKey ? (
    <Link
      href={docsPageHref(keys.base, reference.pageKey)}
      className="focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      {title}
    </Link>
  ) : (
    <>{title}</>
  )
}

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

function renderCell(
  value: unknown,
  column: string,
  keys: KeyContext,
  row: Record<string, unknown>
): ReactNode {
  if (value === null || value === undefined || value === '')
    return <span className="text-fg-muted">—</span>
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (keys && typeof value === 'string') {
    if (column === 'entityKey' || isDocsUnitKey(value))
      return <KeyName value={value} keys={keys} />
    const linked =
      column === 'name' && typeof row.entityKey === 'string'
        ? keys.references?.get(row.entityKey)
        : undefined
    if (linked?.pageKey)
      return (
        <Link
          href={docsPageHref(keys.base, linked.pageKey)}
          className="focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {value}
        </Link>
      )
  }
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
  columns: declared,
  keys,
}: {
  rows: Record<string, unknown>[]
  columns: string[]
  keys: KeyContext
}) {
  // The entity key repeats the name beside it; readers get the name.
  const columns =
    keys && declared.includes('name')
      ? declared.filter((column) => column !== 'entityKey')
      : declared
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
                  {renderCell(row[column], column, keys, row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const PARAMETER_LIKE_FIELDS = new Set([
  'parameters',
  'params',
  'args',
  'flags',
  'object',
  'fields',
])

const ENTRY_POINT_COLUMNS = ['type', 'label', 'source']

function ParameterTable({ rows }: { rows: Record<string, unknown>[] }) {
  return (
    <div className="border-line my-2 overflow-x-auto rounded-md border">
      <table className="text-small w-full text-left">
        <thead className="bg-fg/[0.04]">
          <tr>
            <th scope="col" className="px-3 py-2 font-medium">
              Name
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              Type
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              Requirement
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              Description
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const rawName = String(row.name ?? row.long ?? row.flags ?? '')
            const depth = rawName.includes('.')
              ? rawName.split('.').length - 1
              : 0
            const typeText =
              row.type !== undefined && row.type !== null && row.type !== ''
                ? String(row.type)
                : null
            const requirement =
              row.required === true || row.required === 'required'
                ? 'required'
                : 'optional'
            const hasDefault =
              row.default !== undefined &&
              row.default !== null &&
              row.default !== ''
            const meaning = String(row.description ?? row.meaning ?? '')
            const extras: string[] = []
            if (typeof row.in === 'string' && row.in)
              extras.push(`in ${row.in}`)
            if (typeof row.short === 'string' && row.short)
              extras.push(`-${row.short.replace(/^-/, '')}`)
            if (typeof row.env === 'string' && row.env)
              extras.push(`env: ${row.env}`)
            if (row.nullable === true) extras.push('nullable')
            return (
              <tr
                key={index}
                data-depth={depth}
                className="border-line border-t align-top"
              >
                <td
                  data-depth={depth}
                  style={
                    depth > 0
                      ? { paddingLeft: `${0.75 + depth * 1.25}rem` }
                      : undefined
                  }
                  className={`px-3 py-2 break-words ${depth > 0 ? 'pl-6' : ''}`}
                >
                  <Code>{rawName}</Code>
                </td>
                <td className="px-3 py-2 break-words">
                  {typeText ? (
                    <Code>{typeText}</Code>
                  ) : (
                    <span className="text-fg-muted">—</span>
                  )}
                </td>
                <td className="px-3 py-2 break-words">
                  <span>{requirement}</span>
                  {extras.length > 0 ? (
                    <span className="text-fg-muted text-caption ml-1.5">
                      ({extras.join(', ')})
                    </span>
                  ) : null}
                </td>
                <td className="px-3 py-2 break-words">
                  {meaning || <span className="text-fg-muted">—</span>}
                  {hasDefault ? (
                    <span className="text-fg-muted ml-1">
                      Default: <Code>{String(row.default)}</Code>
                    </span>
                  ) : null}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function methodHref(base: string, raw: string): string {
  const cleaned = raw.replace(/^sdk-method:/, '').replace(/:/g, '/')
  return docsPageHref(base, cleaned)
}

function ScalarText({ value, keys }: { value: unknown; keys: KeyContext }) {
  if (typeof value === 'boolean') return <>{value ? 'Yes' : 'No'}</>
  if (keys && isDocsUnitKey(value)) return <KeyName value={value} keys={keys} />
  return <>{String(value)}</>
}

function FieldValue({
  name,
  value,
  type,
  base = '/docs',
  keys,
  showSources,
}: {
  name: string
  value: unknown
  type: string | undefined
  base?: string
  keys: KeyContext
  /** Whether entry points show their code location (How it's built only). */
  showSources: boolean
}) {
  if (name === 'methods' && Array.isArray(value)) {
    return (
      <ul className="my-2 list-disc pl-5">
        {value.map((item, index) => {
          if (typeof item === 'string') {
            return (
              <li key={index} className="my-0.5">
                <Link
                  href={
                    keys?.references?.get(item)?.pageKey
                      ? docsPageHref(base, keys.references.get(item)!.pageKey!)
                      : methodHref(base, item)
                  }
                  className="underline underline-offset-4"
                >
                  {keys
                    ? (keys.references?.get(item)?.title ?? docsKeyName(item))
                    : item}
                </Link>
              </li>
            )
          }
          if (isRecord(item)) {
            const label = String(
              item.name ?? item.title ?? item.key ?? item.pageKey ?? index
            )
            const target = String(
              item.pageKey ?? item.key ?? item.unitKey ?? label
            )
            const href =
              typeof item.href === 'string'
                ? item.href
                : methodHref(base, target)
            return (
              <li key={index} className="my-0.5">
                <Link href={href} className="underline underline-offset-4">
                  {label}
                </Link>
              </li>
            )
          }
          return (
            <li key={index} className="my-0.5">
              <Code>{JSON.stringify(item)}</Code>
            </li>
          )
        })}
      </ul>
    )
  }
  if (name === 'entryPoints' && Array.isArray(value)) {
    if (value.some(isRecord)) {
      const rows = value.map((item): Record<string, unknown> =>
        isRecord(item) ? item : { label: String(item ?? '') }
      )
      const declared = (templateColumns(type) ?? ENTRY_POINT_COLUMNS).filter(
        (column) => showSources || column !== 'source'
      )
      const extra: string[] = []
      for (const row of rows)
        for (const key of Object.keys(row))
          if (
            !declared.includes(key) &&
            !extra.includes(key) &&
            (showSources || key !== 'source')
          )
            extra.push(key)
      const groups = new Map<unknown, Record<string, unknown>[]>()
      for (const row of rows) {
        const group = groups.get(row.type) ?? []
        group.push(row)
        groups.set(row.type, group)
      }
      return (
        <FieldTable
          rows={[...groups.values()].flat()}
          columns={[...declared, ...extra]}
          keys={keys}
        />
      )
    }
    return (
      <ul className="my-2 list-disc pl-5">
        {value.map((item, index) => (
          <li key={index} className="my-0.5">
            {keys && isDocsUnitKey(item) ? (
              <KeyName value={item} keys={keys} />
            ) : (
              String(item)
            )}
          </li>
        ))}
      </ul>
    )
  }
  if (Array.isArray(value)) {
    if (value.every(isRecord)) {
      if (PARAMETER_LIKE_FIELDS.has(name)) {
        return <ParameterTable rows={value as Record<string, unknown>[]} />
      }
      const declared = templateColumns(type) ?? []
      const extra: string[] = []
      for (const row of value as Record<string, unknown>[])
        for (const key of Object.keys(row))
          if (!declared.includes(key) && !extra.includes(key)) extra.push(key)
      return (
        <FieldTable
          rows={value as Record<string, unknown>[]}
          columns={[...declared, ...extra]}
          keys={keys}
        />
      )
    }
    return (
      <ul className="my-2 list-disc pl-5">
        {value.map((item, index) => (
          <li key={index} className="my-0.5">
            {keys && isDocsUnitKey(item) ? (
              <KeyName value={item} keys={keys} />
            ) : typeof item === 'string' || typeof item === 'number' ? (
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
    if (
      name === 'returns' &&
      ('type' in value || 'description' in value || 'meaning' in value)
    ) {
      const returnType =
        value.type !== undefined && value.type !== null && value.type !== ''
          ? String(value.type)
          : null
      const meaning = String(value.description ?? value.meaning ?? '')
      return (
        <p className="my-2" data-field={name}>
          {returnType ? <Code>{returnType}</Code> : null}
          {returnType && meaning ? ' — ' : null}
          {meaning}
        </p>
      )
    }
    return (
      <dl className="my-2 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1">
        {Object.entries(value).map(([key, entry]) => (
          <div key={key} className="contents">
            <dt className="text-fg-muted">{humanizeFieldName(key)}</dt>
            <dd className="min-w-0 break-words">
              {isRecord(entry) &&
              ('type' in entry ||
                'description' in entry ||
                'meaning' in entry) ? (
                <span>
                  {entry.type ? <Code>{String(entry.type)}</Code> : null}
                  {entry.type && (entry.description ?? entry.meaning)
                    ? ' — '
                    : null}
                  {String(entry.description ?? entry.meaning ?? '')}
                </span>
              ) : isRecord(entry) || Array.isArray(entry) ? (
                <pre className="bg-fg/[0.04] overflow-x-auto rounded-md p-2 text-[0.8125rem]">
                  {JSON.stringify(entry, null, 2)}
                </pre>
              ) : (
                <ScalarText value={entry} keys={keys} />
              )}
            </dd>
          </div>
        ))}
      </dl>
    )
  }
  return (
    <p className="my-2" data-field={name}>
      <ScalarText value={value} keys={keys} />
    </p>
  )
}

/**
 * Structured fields of a documentation unit, rendered from the template for
 * its kind: object arrays as tables, string arrays as lists, scalars as a
 * definition list. Labels come from the template (D05). Maintainer-tier
 * fields are never rendered here.
 */
export function DocsFields({
  fields: storedFields,
  kind: declaredKind,
  omit = [],
  only,
  base = '/docs',
  sectionTitle,
  tier = 'reader',
  references,
}: {
  fields: Record<string, unknown>
  kind: DocsUnitKind | null
  /** Field names rendered elsewhere (for example the code panel). */
  omit?: readonly string[]
  /** When given, only these field names are rendered (a page block's fields). */
  only?: readonly string[]
  /** Base docs route for method links on sdk-resource pages. */
  base?: string
  /** Surrounding block heading title, to avoid repeating an identical h3. */
  sectionTitle?: string
  /**
   * `reader` resolves keys to names and links and hides code locations.
   * `detail` is the "How it's built" block, which shows them as written.
   */
  tier?: 'reader' | 'detail'
  /** Page titles by unit key, to link keys to pages (D05). */
  references?: DocsKeyReferences
}) {
  const kind = declaredKind ?? inferUnitKind(storedFields)
  const keys: KeyContext = tier === 'reader' ? { base, references } : null
  const fields = { ...storedFields }
  if (kind === 'endpoint' && 'scopes' in fields) {
    if (!('permissions' in fields)) fields.permissions = fields.scopes
    delete fields.scopes
  }
  const order = kind ? DOCS_TEMPLATES[kind].fields.map((f) => f.name) : []
  if (kind === 'feature') {
    order.splice(order.indexOf('entryPoints'), 1)
    order.unshift('entryPoints')
  }
  const names = [
    ...order.filter((name) => name in fields),
    ...Object.keys(fields).filter((name) => !order.includes(name)),
  ].filter(
    (name) =>
      !omit.includes(name) &&
      (only === undefined || only.includes(name)) &&
      docsFieldTier(kind, name) !== 'maintainer'
  )

  const scalars = names.filter(
    (name) =>
      kind !== 'feature' &&
      !isEmpty(fields[name]) &&
      !Array.isArray(fields[name]) &&
      !isRecord(fields[name]) &&
      (String(fields[name]).length < 80 || name === 'path' || name === 'method')
  )
  const blocks = names.filter(
    (name) => !scalars.includes(name) && !isEmpty(fields[name])
  )

  return (
    <div className="mt-3 flex flex-col gap-4" data-testid="docs-fields">
      {scalars.length > 0 ? (
        <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-1.5">
          {scalars.map((name) => (
            <div key={name} className="contents">
              <dt className="text-fg-muted text-small">
                {docsFieldLabel(kind, name)}
              </dt>
              <dd className="min-w-0 break-words">
                {name === 'signature' ||
                name === 'path' ||
                name === 'method' ? (
                  <Code>{String(fields[name])}</Code>
                ) : (
                  <ScalarText value={fields[name]} keys={keys} />
                )}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {blocks.map((name) => {
        const heading = docsFieldLabel(kind, name)
        const showHeading =
          !sectionTitle ||
          heading.toLowerCase() !== sectionTitle.trim().toLowerCase()
        return (
          <div key={name}>
            {showHeading ? (
              <h3 className="text-fg text-body font-semibold">{heading}</h3>
            ) : null}
            <FieldValue
              name={name}
              value={fields[name]}
              type={templateFieldType(kind, name)}
              base={base}
              keys={keys}
              showSources={tier === 'detail'}
            />
          </div>
        )
      })}
    </div>
  )
}
