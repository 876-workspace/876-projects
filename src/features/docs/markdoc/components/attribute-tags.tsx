'use client'

import {
  Children,
  Fragment,
  cloneElement,
  createContext,
  isValidElement,
  useContext,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react'

type ExpandSignal = {
  open: boolean
  version: number
}

const AttributeExpandContext = createContext<{
  signal: ExpandSignal | null
  depth: number
}>({
  signal: null,
  depth: 0,
})

const LOCATION_LABELS: Record<string, string> = {
  path: 'Path parameters',
  query: 'Query parameters',
  header: 'Header parameters',
  body: 'Body parameters',
  arg: 'Arguments',
  flag: 'Flags',
  env: 'Environment',
  prop: 'Props',
}

const LOCATION_ORDER = [
  'path',
  'query',
  'header',
  'body',
  'arg',
  'flag',
  'env',
  'prop',
] as const

export type EnumValueProps = {
  id?: string
  value: string
  default?: boolean
  children?: ReactNode
}

/** Renders one possible enum value inside an `{% attribute %}` block (spec §4.2 #3). */
export function EnumValue({
  id,
  value,
  default: isDefault = false,
  children,
}: EnumValueProps) {
  return (
    <li
      id={id}
      data-markdoc-tag="enum-value"
      className="text-small flex flex-col gap-0.5 py-1.5 first:pt-0 last:pb-0"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <code className="bg-fg/[0.06] text-fg rounded px-1.5 py-0.5 font-mono text-xs">
          {value}
        </code>
        {isDefault ? (
          <span className="border-line text-fg-muted text-caption rounded border px-1.5 py-0.5">
            Default
          </span>
        ) : null}
      </div>
      {children ? (
        <div className="text-fg-muted leading-relaxed [&>p]:my-0.5">
          {children}
        </div>
      ) : null}
    </li>
  )
}

export type AttributeProps = {
  id?: string
  name: string
  type: string
  required?: boolean
  nullable?: boolean
  expandable?: boolean
  includable?: boolean
  in?: string
  default?: string | number | boolean
  secondary?: boolean
  secret?: boolean
  pii?: boolean
  deprecated?: boolean
  __hasNested?: boolean
  __nestedCount?: number
  __enumCount?: number
  children?: ReactNode
}

function splitAttributeChildren(children: ReactNode): {
  bodyChildren: ReactNode[]
  enumChildren: ReactNode[]
  nestedChildren: ReactNode[]
} {
  const bodyChildren: ReactNode[] = []
  const enumChildren: ReactNode[] = []
  const nestedChildren: ReactNode[] = []

  const extractFromParagraph = (
    nodes: ReactNode,
    inlineBody: ReactNode[]
  ): boolean => {
    let extracted = false
    for (const inner of Children.toArray(nodes)) {
      if (isValidElement<{ children?: ReactNode }>(inner)) {
        if (inner.type === Fragment) {
          if (extractFromParagraph(inner.props.children, inlineBody)) {
            extracted = true
          }
          continue
        }
        if (inner.type === EnumValue) {
          enumChildren.push(inner)
          extracted = true
          continue
        }
        if (inner.type === Attribute) {
          nestedChildren.push(inner)
          extracted = true
          continue
        }
      }
      inlineBody.push(inner)
    }
    return extracted
  }

  const visit = (nodes: ReactNode) => {
    for (const child of Children.toArray(nodes)) {
      if (isValidElement<{ children?: ReactNode }>(child)) {
        if (child.type === Fragment) {
          visit(child.props.children)
          continue
        }
        if (child.type === EnumValue) {
          enumChildren.push(child)
          continue
        }
        if (child.type === Attribute) {
          nestedChildren.push(child)
          continue
        }
        if (child.type === 'p') {
          const inlineBody: ReactNode[] = []
          if (!extractFromParagraph(child.props.children, inlineBody)) {
            bodyChildren.push(child)
            continue
          }
          while (
            inlineBody.length > 0 &&
            typeof inlineBody[0] === 'string' &&
            inlineBody[0].trim() === ''
          ) {
            inlineBody.shift()
          }
          while (
            inlineBody.length > 0 &&
            typeof inlineBody[inlineBody.length - 1] === 'string' &&
            (inlineBody[inlineBody.length - 1] as string).trim() === ''
          ) {
            inlineBody.pop()
          }
          if (inlineBody.length > 0) {
            bodyChildren.push(cloneElement(child, undefined, ...inlineBody))
          }
          continue
        }
      }
      bodyChildren.push(child)
    }
  }

  visit(children)
  return { bodyChildren, enumChildren, nestedChildren }
}

/**
 * Stripe-style parameter/attribute/prop/config row with badges, enum meanings,
 * and collapsible nested child attributes (spec §4.2 #3).
 */
export function Attribute({
  id,
  name,
  type,
  required = false,
  nullable = false,
  expandable = false,
  includable = false,
  in: location,
  default: defaultValue,
  secondary = false,
  secret = false,
  pii = false,
  deprecated = false,
  children,
}: AttributeProps) {
  const { signal, depth } = useContext(AttributeExpandContext)
  const [localState, setLocalState] = useState<{
    open: boolean
    signalVersion: number
  }>({ open: false, signalVersion: 0 })

  const { bodyChildren, enumChildren, nestedChildren } =
    splitAttributeChildren(children)

  const hasChildren = nestedChildren.length > 0
  const childrenOpen =
    signal && signal.version > localState.signalVersion
      ? signal.open
      : localState.open

  const displayDefault =
    secret
      ? '<SECRET_VALUE>'
      : defaultValue !== undefined && defaultValue !== null
        ? String(defaultValue)
        : null

  const childLabelNoun =
    location === 'path' ||
    location === 'query' ||
    location === 'header' ||
    location === 'body'
      ? 'parameters'
      : 'attributes'

  return (
    <div
      id={id}
      data-markdoc-tag="attribute"
      data-attribute-name={name}
      data-depth={depth}
      data-secondary={secondary ? 'true' : undefined}
      className="border-line border-t py-3 first:border-t-0 first:pt-0 last:pb-0"
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <code className="text-fg text-small font-mono font-semibold">
          {name}
        </code>
        <span className="text-fg-muted text-caption font-mono">{type}</span>
        {required ? (
          <span className="bg-amber-500/15 text-amber-700 dark:text-amber-300 text-caption rounded px-1.5 py-0.5 font-medium">
            Required
          </span>
        ) : null}
        {nullable ? (
          <span className="border-line text-fg-muted text-caption rounded border px-1.5 py-0.5">
            Nullable
          </span>
        ) : null}
        {expandable ? (
          <span className="border-line text-fg-muted text-caption rounded border px-1.5 py-0.5">
            Expandable
          </span>
        ) : null}
        {includable ? (
          <span className="border-line text-fg-muted text-caption rounded border px-1.5 py-0.5">
            Includable
          </span>
        ) : null}
        {location ? (
          <span className="bg-fg/[0.06] text-fg-muted text-caption rounded px-1.5 py-0.5 font-mono">
            {location}
          </span>
        ) : null}
        {secret ? (
          <span className="bg-red-500/12 text-red-700 dark:text-red-300 text-caption rounded px-1.5 py-0.5 font-medium">
            Secret
          </span>
        ) : null}
        {pii ? (
          <span className="bg-amber-500/12 text-amber-700 dark:text-amber-300 text-caption rounded px-1.5 py-0.5 font-medium">
            PII
          </span>
        ) : null}
        {deprecated ? (
          <span className="border-line text-fg-muted text-caption rounded border px-1.5 py-0.5 line-through">
            Deprecated
          </span>
        ) : null}
      </div>

      {displayDefault !== null ? (
        <p className="text-fg-muted text-caption mt-1">
          Default:{' '}
          <code className="bg-fg/[0.05] text-fg rounded px-1 py-0.5 font-mono">
            {displayDefault}
          </code>
        </p>
      ) : null}

      {bodyChildren.length > 0 ? (
        <div className="text-fg-muted text-small mt-1.5 leading-relaxed [&>p]:my-1 [&>p:first-child]:mt-0 [&>p:last-child]:mb-0">
          {bodyChildren}
        </div>
      ) : null}

      {enumChildren.length > 0 ? (
        <div className="border-line bg-fg/[0.02] mt-2 rounded-md border px-3 py-2">
          <p className="text-fg-muted text-caption mb-1.5 font-medium">
            Possible enum values
          </p>
          <ul className="divide-line divide-y">{enumChildren}</ul>
        </div>
      ) : null}

      {hasChildren ? (
        <div className="mt-2">
          <button
            type="button"
            data-testid="subfields-btn"
            aria-expanded={childrenOpen}
            onClick={() =>
              setLocalState({
                open: !childrenOpen,
                signalVersion: signal?.version ?? localState.signalVersion,
              })
            }
            className="border-line bg-surface text-fg-muted hover:text-fg focus-visible:outline-info text-caption inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium focus-visible:outline-2"
          >
            <span aria-hidden="true">{childrenOpen ? '−' : '+'}</span>
            {childrenOpen
              ? `Hide child ${childLabelNoun}`
              : `Show child ${childLabelNoun}`}
          </button>
          {childrenOpen ? (
            <AttributeExpandContext.Provider
              value={{ signal, depth: depth + 1 }}
            >
              <div className="border-line mt-2 ml-2 border-l-2 pl-4">
                {nestedChildren}
              </div>
            </AttributeExpandContext.Provider>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

/**
 * Groups consecutive `{% attribute %}` siblings to support Stripe's
 * location sub-groups (`Path`, `Query`, `Header`, `Body`, etc.), `More
 * attributes` secondary disclosure, and `Expand all` nested attribute control.
 */
export function AttributeList({
  hasSecondary = false,
  hasNested = false,
  locations = [],
  children,
}: {
  hasSecondary?: boolean
  hasNested?: boolean
  locations?: string[]
  children?: ReactNode
}) {
  const [showSecondary, setShowSecondary] = useState(false)
  const [signal, setSignal] = useState<ExpandSignal | null>(null)
  const allExpanded = signal?.open === true

  const items = Children.toArray(children).filter(
    (child): child is ReactElement<AttributeProps> =>
      isValidElement(child) && child.type === Attribute
  )

  const primary = items.filter((item) => item.props.secondary !== true)
  const secondary = items.filter((item) => item.props.secondary === true)

  const orderedLocations = LOCATION_ORDER.filter((loc) =>
    locations.includes(loc)
  )
  const groupByLocation =
    orderedLocations.length > 1 &&
    primary.every((item) => typeof item.props.in === 'string')

  const isParameterList = locations.some((loc) =>
    ['path', 'query', 'header', 'body'].includes(loc)
  )
  const moreLabel = isParameterList ? 'More parameters' : 'More attributes'

  return (
    <AttributeExpandContext.Provider value={{ signal, depth: 0 }}>
      <div
        data-markdoc-tag="attribute-list"
        className="border-line my-3 rounded-lg border p-3"
      >
        {hasNested ? (
          <div className="border-line mb-2 flex justify-end border-b pb-2">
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

        {groupByLocation ? (
          <div className="flex flex-col gap-4">
            {orderedLocations.map((loc) => {
              const groupItems = primary.filter(
                (item) => item.props.in === loc
              )
              if (groupItems.length === 0) return null
              return (
                <div key={loc} data-attribute-location={loc}>
                  <p className="text-fg-muted text-caption mb-2 font-medium tracking-wide uppercase">
                    {LOCATION_LABELS[loc] ?? loc}
                  </p>
                  <div>{groupItems}</div>
                </div>
              )
            })}
          </div>
        ) : (
          <div>{primary}</div>
        )}

        {(hasSecondary || secondary.length > 0) && secondary.length > 0 ? (
          <div className="border-line mt-3 border-t pt-3">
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
            {showSecondary ? <div className="mt-3">{secondary}</div> : null}
          </div>
        ) : null}
      </div>
    </AttributeExpandContext.Provider>
  )
}
