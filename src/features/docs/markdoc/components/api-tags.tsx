import type { ReactNode } from 'react'

const METHOD_BADGE: Record<string, string> = {
  GET: 'bg-sky-500/12 text-sky-700 dark:text-sky-300',
  POST: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
  PUT: 'bg-amber-500/12 text-amber-700 dark:text-amber-300',
  PATCH: 'bg-amber-500/12 text-amber-700 dark:text-amber-300',
  DELETE: 'bg-red-500/12 text-red-700 dark:text-red-300',
}

const METHOD_KIND_LABELS: Record<string, string> = {
  sdk: 'SDK',
  function: 'Function',
  mcp: 'MCP tool',
  cli: 'CLI',
}

/**
 * Stripe-style HTTP operation header and container (`{% endpoint %}`, spec §4.2 #1).
 */
export function Endpoint({
  id,
  method,
  path,
  auth,
  dataScope,
  operationId,
  audience = 'public',
  deprecated = false,
  children,
}: {
  id?: string
  method: string
  path: string
  auth: string
  dataScope?: string
  operationId?: string
  audience?: 'public' | 'internal'
  deprecated?: boolean
  children?: ReactNode
}) {
  const upperMethod = method.toUpperCase()
  const badgeTone =
    METHOD_BADGE[upperMethod] ?? 'bg-fg/[0.08] text-fg'

  return (
    <section
      id={id ?? operationId}
      data-markdoc-tag="endpoint"
      data-http-method={upperMethod}
      data-audience={audience}
      className="border-line my-4 rounded-lg border p-4"
    >
      <header className="border-line mb-3 border-b pb-3">
        <div className="flex flex-wrap items-center gap-2 font-mono">
          <span
            className={`text-caption rounded px-2 py-0.5 font-semibold uppercase ${badgeTone}`}
          >
            {upperMethod}
          </span>
          <code className="text-fg text-small font-medium break-all">
            {path}
          </code>
          {audience === 'internal' ? (
            <span className="border-line text-fg-muted text-caption rounded border px-1.5 py-0.5 font-sans">
              Internal
            </span>
          ) : null}
          {deprecated ? (
            <span className="bg-amber-500/12 text-amber-700 dark:text-amber-300 text-caption rounded px-1.5 py-0.5 font-sans font-medium">
              Deprecated
            </span>
          ) : null}
        </div>
        <dl className="text-small text-fg-muted mt-2 flex flex-wrap gap-x-5 gap-y-1">
          <div className="flex items-baseline gap-1.5">
            <dt className="text-fg font-medium">Auth:</dt>
            <dd>{auth}</dd>
          </div>
          {dataScope ? (
            <div className="flex items-baseline gap-1.5">
              <dt className="text-fg font-medium">Data scope:</dt>
              <dd>{dataScope}</dd>
            </div>
          ) : null}
        </dl>
      </header>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  )
}

/**
 * SDK method, internal function, CLI, or MCP callable signature block
 * (`{% method %}`, spec §4.2 #2).
 */
export function Method({
  id,
  name,
  signature,
  kind = 'sdk',
  package: pkg,
  since,
  async: isAsync = false,
  deprecated = false,
  children,
}: {
  id?: string
  name: string
  signature: string
  kind?: 'sdk' | 'function' | 'mcp' | 'cli'
  package?: string
  since?: string
  async?: boolean
  deprecated?: boolean
  children?: ReactNode
}) {
  return (
    <section
      id={id}
      data-markdoc-tag="method"
      data-method-kind={kind}
      className="border-line my-4 rounded-lg border p-4"
    >
      <header className="border-line mb-3 border-b pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <code className="text-fg text-body font-mono font-semibold">
            {name}
          </code>
          <span className="bg-fg/[0.06] text-fg-muted text-caption rounded px-1.5 py-0.5 font-medium">
            {METHOD_KIND_LABELS[kind] ?? kind}
          </span>
          {isAsync ? (
            <span className="border-line text-fg-muted text-caption rounded border px-1.5 py-0.5 font-mono">
              async
            </span>
          ) : null}
          {pkg ? (
            <span className="text-fg-muted text-caption font-mono">{pkg}</span>
          ) : null}
          {since ? (
            <span className="text-fg-muted text-caption">
              Available since {since}
            </span>
          ) : null}
          {deprecated ? (
            <span className="bg-amber-500/12 text-amber-700 dark:text-amber-300 text-caption rounded px-1.5 py-0.5 font-medium">
              Deprecated
            </span>
          ) : null}
        </div>
        <pre className="bg-fg/[0.04] text-fg mt-2 overflow-x-auto rounded-md px-3 py-2 font-mono text-xs leading-5">
          <code>{signature}</code>
        </pre>
      </header>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  )
}

/**
 * Returns contract block (`{% returns %}`, spec §3.1 #2 & §4.2 #4).
 * 2xx/non-error responses render open; 4xx/5xx responses collapse by default.
 */
export function Returns({
  id,
  status,
  type,
  description,
  children,
}: {
  id?: string
  status?: number | string
  type?: string
  description?: string
  children?: ReactNode
}) {
  const numericStatus =
    typeof status === 'number'
      ? status
      : typeof status === 'string' && /^\d{3}$/.test(status.trim())
        ? Number(status.trim())
        : null
  const isErrorStatus = numericStatus !== null && numericStatus >= 400
  const statusTone =
    numericStatus === null
      ? 'bg-fg/[0.08] text-fg'
      : numericStatus >= 400
        ? 'bg-red-500/12 text-red-700 dark:text-red-300'
        : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'

  const header = (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="text-fg text-small font-semibold">Returns</span>
      {status !== undefined ? (
        <span
          className={`text-caption rounded px-1.5 py-0.5 font-mono font-medium ${statusTone}`}
        >
          {String(status)}
        </span>
      ) : null}
      {type ? (
        <code className="bg-fg/[0.06] text-fg text-caption rounded px-1.5 py-0.5 font-mono">
          {type}
        </code>
      ) : null}
    </span>
  )

  const body = (
    <div className="text-small text-fg-muted mt-2 leading-relaxed [&>p]:my-1.5 [&>p:first-child]:mt-0">
      {description ? <p>{description}</p> : null}
      {children}
    </div>
  )

  if (isErrorStatus) {
    return (
      <details
        id={id}
        data-markdoc-tag="returns"
        data-status={String(status)}
        className="group border-line my-3 rounded-lg border px-3.5 py-2.5"
      >
        <summary className="flex cursor-pointer list-none items-center gap-1.5 [&::-webkit-details-marker]:hidden">
          <span
            aria-hidden="true"
            className="text-fg-muted inline-block transition-transform group-open:rotate-90"
          >
            ▸
          </span>
          {header}
        </summary>
        {body}
      </details>
    )
  }

  return (
    <section
      id={id}
      data-markdoc-tag="returns"
      data-status={status !== undefined ? String(status) : undefined}
      className="border-line my-3 rounded-lg border px-3.5 py-3"
    >
      <div>{header}</div>
      {body}
    </section>
  )
}

/**
 * Side effects block (`{% side-effects %}`, spec §4.2 #12): explicit writes,
 * emitted events, outbound notifications, and external calls.
 */
export function SideEffects({
  id,
  title = 'Side effects',
  async: isAsync = false,
  children,
}: {
  id?: string
  title?: string
  async?: boolean
  children?: ReactNode
}) {
  return (
    <section
      id={id}
      data-markdoc-tag="side-effects"
      data-async={isAsync ? 'true' : undefined}
      className="border-line bg-fg/[0.02] my-3 rounded-lg border px-4 py-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-fg text-small font-semibold">{title}</p>
        {isAsync ? (
          <span className="border-line text-fg-muted text-caption rounded border px-1.5 py-0.5 font-mono">
            Async
          </span>
        ) : null}
      </div>
      <div className="text-fg-muted text-small mt-2 leading-relaxed [&_li]:my-1 [&_p]:my-1.5 [&_ul]:list-disc [&_ul]:pl-5">
        {children}
      </div>
    </section>
  )
}
