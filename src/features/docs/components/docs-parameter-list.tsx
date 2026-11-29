'use client'

import { useMemo, useState, type ReactNode } from 'react'

import type { DocsParameterRow } from '../docs-page-view.js'

type ParameterTreeNode = {
  row: DocsParameterRow
  key: string
  children: ParameterTreeNode[]
}

type ExpandSignal = {
  open: boolean
  version: number
}

function buildParameterTree(
  rows: readonly DocsParameterRow[]
): ParameterTreeNode[] {
  const roots: ParameterTreeNode[] = []
  const stack: ParameterTreeNode[] = []
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index]!
    const node: ParameterTreeNode = {
      row,
      key: `${row.name}-${index}`,
      children: [],
    }
    while (
      stack.length > 0 &&
      stack[stack.length - 1]!.row.depth >= row.depth
    ) {
      stack.pop()
    }
    if (stack.length === 0) {
      roots.push(node)
    } else {
      stack[stack.length - 1]!.children.push(node)
    }
    stack.push(node)
  }
  return roots
}

function InlineCode({ children }: { children: ReactNode }) {
  return (
    <code className="bg-fg/[0.06] rounded px-1.5 py-0.5 font-mono text-[0.85em] break-words">
      {children}
    </code>
  )
}

function ParameterNodeItem({
  node,
  variant,
  signal,
}: {
  node: ParameterTreeNode
  variant: 'parameter' | 'attribute'
  signal: ExpandSignal | null
}) {
  const [local, setLocal] = useState<{ open: boolean; signalVersion: number }>({
    open: false,
    signalVersion: 0,
  })
  const { row, children } = node
  const hasChildren = children.length > 0
  const childrenOpen =
    signal && signal.version > local.signalVersion ? signal.open : local.open

  const flags = [
    row.nullable ? 'Nullable' : null,
    row.expandable ? 'Expandable' : null,
    row.secret ? 'Secret' : null,
    row.pii ? 'PII' : null,
    row.deprecated ? 'Deprecated' : null,
  ].filter((flag): flag is string => flag !== null)

  const displayDefault = row.secret ? '<SECRET_VALUE>' : row.defaultValue
  const childNoun = variant === 'parameter' ? 'parameters' : 'attributes'

  return (
    <li
      data-depth={row.depth}
      data-parameter={row.name}
      style={
        row.depth > 0
          ? { paddingLeft: `${row.depth * 1.25}rem` }
          : undefined
      }
      className="min-w-0 py-3"
    >
      <p className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <code className="text-fg text-small font-mono font-semibold break-all">
          {row.name}
        </code>
        {row.type ? (
          <span className="text-fg-muted text-caption font-mono break-all">
            {row.type}
          </span>
        ) : null}
        {variant === 'parameter' ? (
          <span
            className={`text-caption ${row.required ? 'text-fg font-medium' : 'text-fg-muted'}`}
          >
            {row.required ? 'Required' : 'Optional'}
          </span>
        ) : null}
        {flags.map((flag) => (
          <span key={flag} className="text-fg-muted text-caption">
            {flag}
          </span>
        ))}
      </p>
      {row.description ? (
        <p className="text-small mt-1 leading-relaxed">{row.description}</p>
      ) : null}
      {displayDefault !== null ? (
        <p className="text-fg-muted text-caption mt-1">
          Default: <InlineCode>{displayDefault}</InlineCode>
        </p>
      ) : null}
      {row.constraints ? (
        <p className="text-fg-muted text-caption mt-1">
          Constraints: <InlineCode>{row.constraints}</InlineCode>
        </p>
      ) : null}
      {row.values.length > 0 ? (
        <div className="mt-2">
          <p className="text-fg-muted text-caption">Possible values</p>
          <ul className="text-small mt-1 flex flex-col gap-1">
            {row.values.map((value) => (
              <li key={value.value}>
                <InlineCode>{value.value}</InlineCode>
                {value.meaning ? (
                  <span className="text-fg-muted"> {value.meaning}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {hasChildren ? (
        <div className="mt-2">
          <button
            type="button"
            data-testid="subfields-btn"
            aria-expanded={childrenOpen}
            onClick={() =>
              setLocal({
                open: !childrenOpen,
                signalVersion: signal?.version ?? local.signalVersion,
              })
            }
            className="border-line bg-surface text-fg-muted hover:text-fg focus-visible:outline-info text-caption inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium focus-visible:outline-2"
          >
            <span aria-hidden="true">{childrenOpen ? '−' : '+'}</span>
            {childrenOpen
              ? `Hide child ${childNoun}`
              : `Show child ${childNoun}`}
          </button>
          {childrenOpen ? (
            <ul className="border-line divide-line mt-2 ml-2 divide-y border-l-2 pl-3">
              {children.map((child) => (
                <ParameterNodeItem
                  key={child.key}
                  node={child}
                  variant={variant}
                  signal={signal}
                />
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </li>
  )
}

/**
 * Stripe-style parameter and attribute list (spec §3.1, §4.2 #3): one row per
 * parameter or attribute with name, type, Requirement / Nullable / Expandable /
 * Secret / PII / Deprecated flags, default, enum values, collapsible nested
 * children (`Show child parameters/attributes` + `Expand all`), and `More
 * attributes/parameters` disclosure for secondary rows.
 */
export function DocsParameterList({
  rows,
  variant = 'parameter',
}: {
  rows: readonly DocsParameterRow[]
  variant?: 'parameter' | 'attribute'
}) {
  const [signal, setSignal] = useState<ExpandSignal | null>(null)
  const [showSecondary, setShowSecondary] = useState(false)

  const tree = useMemo(() => buildParameterTree(rows), [rows])
  const hasNested = useMemo(() => {
    const check = (nodes: readonly ParameterTreeNode[]): boolean =>
      nodes.some((node) => node.children.length > 0 || check(node.children))
    return check(tree)
  }, [tree])

  if (rows.length === 0) return null

  const primary = tree.filter((node) => node.row.secondary !== true)
  const secondary = tree.filter((node) => node.row.secondary === true)
  const allExpanded = signal?.open === true
  const moreLabel =
    variant === 'parameter' ? 'More parameters' : 'More attributes'

  return (
    <div className="my-2 min-w-0">
      {hasNested ? (
        <div className="mb-1.5 flex justify-end">
          <button
            type="button"
            data-testid="toggle-all"
            aria-pressed={allExpanded}
            onClick={() =>
              setSignal((prev) => ({
                open: !(prev?.open ?? false),
                version: (prev?.version ?? 0) + 1,
              }))
            }
            className="text-fg-muted hover:text-fg focus-visible:outline-info text-caption cursor-pointer rounded px-2 py-0.5 font-medium focus-visible:outline-2"
          >
            {allExpanded ? 'Collapse all' : 'Expand all'}
          </button>
        </div>
      ) : null}
      <ul
        className="border-line divide-line min-w-0 divide-y border-y"
        data-testid="docs-parameter-list"
      >
        {primary.map((node) => (
          <ParameterNodeItem
            key={node.key}
            node={node}
            variant={variant}
            signal={signal}
          />
        ))}
      </ul>
      {secondary.length > 0 ? (
        <div className="mt-2">
          <button
            type="button"
            data-testid="more-attributes-btn"
            aria-expanded={showSecondary}
            onClick={() => setShowSecondary((prev) => !prev)}
            className="border-line bg-surface text-fg-muted hover:text-fg focus-visible:outline-info text-caption inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium focus-visible:outline-2"
          >
            <span aria-hidden="true">{showSecondary ? '▾' : '▸'}</span>
            {showSecondary
              ? `Hide ${moreLabel.toLowerCase()}`
              : `${moreLabel} (${secondary.length})`}
          </button>
          {showSecondary ? (
            <ul className="border-line divide-line mt-2 min-w-0 divide-y border-b">
              {secondary.map((node) => (
                <ParameterNodeItem
                  key={node.key}
                  node={node}
                  variant={variant}
                  signal={signal}
                />
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
