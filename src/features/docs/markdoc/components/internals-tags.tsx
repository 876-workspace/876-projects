'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'

import { DecisionChip } from '@/features/decisions/decision-chip'

import { withLayerModeHref } from '../../docs-layers.js'
import {
  DocsBuiltDisclosure,
  useDocsLayerState,
} from '../../components/docs-layer-context.js'
import {
  MarkdocRenderProvider,
  resolveDocsTargetLink,
  useMarkdocRenderContext,
} from '../context.js'

const linkClass =
  'text-info focus-visible:outline-info rounded-sm underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-1'

// ---------------------------------------------------------------------------
// Entity (§4.2 #10)
// ---------------------------------------------------------------------------

const ENTITY_KIND_LABELS: Record<string, string> = {
  'data-model': 'Data model',
  'api-resource': 'API resource',
  service: 'Service',
  module: 'Module',
  package: 'Package',
  workflow: 'Workflow',
}

/** Software Entity summary card / Internals header (`{% entity %}`, spec §4.2 #10). */
export function Entity({
  id,
  name,
  entityKey,
  kind,
  owner,
  children,
}: {
  id?: string
  name: string
  entityKey: string
  kind:
    | 'data-model'
    | 'api-resource'
    | 'service'
    | 'module'
    | 'package'
    | 'workflow'
  owner?: string
  children?: ReactNode
}) {
  const ctx = useMarkdocRenderContext()
  const { mode } = useDocsLayerState()
  const target = resolveDocsTargetLink(entityKey, {
    docsBase: ctx.docsBase,
    references: ctx.references,
    targetLayer: 'internals',
    mode,
  })

  return (
    <section
      id={id}
      data-markdoc-tag="entity"
      data-entity-key={entityKey}
      data-entity-kind={kind}
      className="border-line my-4 rounded-lg border p-4"
    >
      <header className="border-line mb-3 flex flex-wrap items-center justify-between gap-2 border-b pb-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {target.href ? (
            <Link
              href={target.href}
              className="text-fg text-body focus-visible:outline-info rounded-sm font-semibold hover:underline focus-visible:outline-2"
            >
              {name}
            </Link>
          ) : (
            <span className="text-fg text-body font-semibold">{name}</span>
          )}
          <span className="bg-fg/[0.06] text-fg-muted text-caption rounded px-1.5 py-0.5 font-medium">
            {ENTITY_KIND_LABELS[kind] ?? kind}
          </span>
          {owner ? (
            <span className="border-line text-fg-muted text-caption rounded border px-1.5 py-0.5 font-mono">
              {owner}
            </span>
          ) : null}
        </div>
        <code className="text-fg-muted text-caption font-mono">
          {entityKey}
        </code>
      </header>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  )
}

// ---------------------------------------------------------------------------
// Rule (§4.2 #13)
// ---------------------------------------------------------------------------

/**
 * Business Rule / Invariant block (`{% rule %}`, spec §3.3 #12 & §4.2 #13).
 *
 * `status` (`specified` | `observed` | `undefined`) is write-time / Maintain
 * metadata and is intentionally NEVER rendered in the reader DOM (D04).
 */
export function Rule({
  id,
  name,
  regions,
  children,
}: {
  id: string
  name: string
  status?: 'specified' | 'observed' | 'undefined'
  regions?: string[]
  children?: ReactNode
}) {
  return (
    <section
      id={id}
      data-markdoc-tag="rule"
      data-rule-id={id}
      className="border-line bg-fg/[0.02] my-4 rounded-lg border border-l-4 border-l-sky-500/60 px-4 py-3"
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-fg text-body font-semibold">{name}</p>
        {regions && regions.length > 0 ? (
          <div
            aria-label="Applies in"
            className="flex flex-wrap items-center gap-1"
          >
            <span className="text-fg-muted text-caption mr-1">Applies in</span>
            {regions.map((region) => (
              <span
                key={region}
                className="border-line bg-surface text-fg-muted text-caption rounded border px-1.5 py-0.5 font-mono"
              >
                {region === 'all' ? 'All regions' : region}
              </span>
            ))}
          </div>
        ) : null}
      </header>
      <div className="text-fg/90 text-small mt-2 leading-relaxed [&>p]:my-1.5 [&>p:first-child]:mt-0 [&>p:last-child]:mb-0">
        {children}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------------
// Source (§4.2 #14)
// ---------------------------------------------------------------------------

const SOURCE_ROLE_LABELS: Record<string, string> = {
  owner: 'Owner',
  enforcer: 'Enforcer',
  caller: 'Caller',
  test: 'Test',
}

/**
 * Code provenance reference (`{% source /%}`, spec §4.2 #14 & Brief Step 4).
 * Collapses in "Using it" mode and opens in "How it's built" mode (or renders
 * directly inline when already inside `UnderTheHood` / `Internals`).
 */
export function Source({
  id,
  path,
  symbol,
  line,
  role = 'owner',
}: {
  id?: string
  path: string
  symbol?: string
  line?: number
  role?: 'owner' | 'enforcer' | 'caller' | 'test'
}) {
  const ctx = useMarkdocRenderContext()
  const location = `${path}${symbol ? `#${symbol}` : ''}${line !== undefined ? `:${line}` : ''}`
  const roleLabel = SOURCE_ROLE_LABELS[role] ?? role

  const content = (
    <span className="inline-flex flex-wrap items-center gap-1.5 font-mono text-xs">
      <code className="bg-fg/[0.06] text-fg rounded px-1.5 py-0.5 break-all">
        {location}
      </code>
      <span className="border-line text-fg-muted text-caption rounded border px-1.5 py-0.5 font-sans">
        {roleLabel}
      </span>
    </span>
  )

  if (ctx.insideBuiltDisclosure || ctx.pageLayer === 'internals') {
    return (
      <div
        id={id}
        data-markdoc-tag="source"
        data-source-role={role}
        className="my-2 flex items-center gap-2"
      >
        <span className="text-fg-muted text-caption font-medium">Source</span>
        {content}
      </div>
    )
  }

  return (
    <DocsBuiltDisclosure
      id={id}
      markdocTag="source"
      summary="Source"
      summaryExtra={
        <span className="text-fg-muted text-caption font-normal">
          {roleLabel}
        </span>
      }
      className="group border-line bg-fg/[0.02] my-2 rounded-md border px-3 py-2"
      summaryClassName="text-fg-muted hover:text-fg text-caption flex cursor-pointer list-none items-center justify-between gap-2 font-medium [&::-webkit-details-marker]:hidden"
    >
      <div className="mt-2 font-mono text-xs" data-source-role={role}>
        <code className="bg-fg/[0.06] text-fg rounded px-1.5 py-0.5 break-all">
          {location}
        </code>
      </div>
    </DocsBuiltDisclosure>
  )
}

// ---------------------------------------------------------------------------
// Decision (§4.2 #15)
// ---------------------------------------------------------------------------

const DECISION_STATUS_LABELS: Record<string, string> = {
  accepted: 'Accepted',
  superseded: 'Superseded',
  proposed: 'Proposed',
}

/**
 * Architectural Decision reference (`{% decision %}`, spec §1, §4.2 #15, §5.4),
 * reusing `DecisionChip` when a plan key and decision number are available.
 * Collapses inside `<DocsBuiltDisclosure summary="Decision">` in "Using it"
 * mode, opens in "How it's built" mode, and renders inline inside
 * `UnderTheHood` or on `Internals` pages (same pattern as `Source`).
 */
export function Decision({
  id,
  plan,
  status = 'accepted',
  summary,
  children,
}: {
  id: string
  plan?: string
  status?: 'accepted' | 'superseded' | 'proposed'
  summary?: string
  children?: ReactNode
}) {
  const ctx = useMarkdocRenderContext()
  const numMatch = /^D?(\d+)$/i.exec(id.trim())
  const decisionNumber = numMatch ? Number(numMatch[1]) : null
  const chipLabel =
    typeof children === 'string' && children.trim() !== ''
      ? children.trim()
      : id

  const chipBody = (
    <>
      {plan && decisionNumber !== null ? (
        <DecisionChip
          planKey={plan}
          number={decisionNumber}
          label={chipLabel}
        />
      ) : (
        <span className="border-line bg-surface text-fg text-caption inline-flex items-center rounded-full border px-2 py-0.5 font-medium">
          {children ?? id}
        </span>
      )}
      <span className="text-fg-muted text-caption">
        {DECISION_STATUS_LABELS[status] ?? status}
      </span>
      {summary ? (
        <span className="text-fg-muted text-small">— {summary}</span>
      ) : null}
    </>
  )

  if (ctx.insideBuiltDisclosure || ctx.pageLayer === 'internals') {
    return (
      <span
        data-markdoc-tag="decision"
        data-decision-id={id}
        data-decision-status={status}
        className="inline-flex flex-wrap items-center gap-1.5 align-baseline"
      >
        {chipBody}
      </span>
    )
  }

  return (
    <DocsBuiltDisclosure
      markdocTag="decision"
      summary="Decision"
      className="group border-line bg-fg/[0.02] my-2 rounded-md border px-3 py-2"
      summaryClassName="text-fg-muted hover:text-fg text-caption flex cursor-pointer list-none items-center justify-between gap-2 font-medium [&::-webkit-details-marker]:hidden"
    >
      <div className="mt-2">
        <span
          data-decision-id={id}
          data-decision-status={status}
          className="inline-flex flex-wrap items-center gap-1.5 align-baseline"
        >
          {chipBody}
        </span>
      </div>
    </DocsBuiltDisclosure>
  )
}

// ---------------------------------------------------------------------------
// Under the hood (§4.2 #17, Brief Step 5)
// ---------------------------------------------------------------------------

/**
 * Collapsible "Under the hood" bridge (`{% under-the-hood %}`, spec §1,
 * §4.2 #17 & Brief Step 5). Collapsed in "Using it" mode, auto-expanded in
 * "How it's built" mode, and always renders clickable links to the underlying
 * API/service operations and target Internals/Operations entity.
 */
export function UnderTheHood({
  id,
  title = 'Under the hood',
  targetEntity,
  layer = 'internals',
  defaultOpen = false,
  children,
}: {
  id?: string
  title?: string
  targetEntity?: string
  layer?: 'internals' | 'operations'
  defaultOpen?: boolean
  children?: ReactNode
}) {
  const ctx = useMarkdocRenderContext()
  const { mode } = useDocsLayerState()
  const target = targetEntity
    ? resolveDocsTargetLink(targetEntity, {
        docsBase: ctx.docsBase,
        references: ctx.references,
        targetLayer: layer,
        mode,
      })
    : null
  const layerLabel = layer === 'operations' ? 'Operations' : 'Internals'
  const layerHref = ctx.docsBase
    ? withLayerModeHref(
        `${ctx.docsBase}/sets/${encodeURIComponent(layer)}`,
        layer === 'internals' ? 'built' : mode
      )
    : null

  return (
    <section
      id={id}
      data-markdoc-tag="under-the-hood"
      data-under-the-hood-layer={layer}
      className="border-line bg-fg/[0.02] my-5 rounded-lg border px-4 py-3"
    >
      {target?.href || layerHref ? (
        <div
          data-testid="under-the-hood-links"
          className="border-line mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-b pb-2 text-xs"
        >
          <span className="text-fg-muted font-medium">{layerLabel}</span>
          {target?.href ? (
            <Link
              href={target.href}
              data-under-the-hood-target={targetEntity}
              className={linkClass}
            >
              {target.label}
            </Link>
          ) : null}
          {layerHref && !target?.href ? (
            <Link href={layerHref} className={linkClass}>
              Browse {layerLabel}
            </Link>
          ) : null}
        </div>
      ) : null}
      <DocsBuiltDisclosure
        defaultOpen={defaultOpen}
        summary={title}
        className="group"
        summaryClassName="text-fg text-small flex cursor-pointer list-none items-center justify-between gap-2 font-semibold [&::-webkit-details-marker]:hidden"
      >
        <MarkdocRenderProvider
          value={{ ...ctx, insideBuiltDisclosure: true }}
        >
          <div className="text-fg-muted text-small mt-3 flex flex-col gap-3 leading-relaxed [&_li]:my-1 [&_p]:my-1.5 [&_ul]:list-disc [&_ul]:pl-5">
            {children}
          </div>
        </MarkdocRenderProvider>
      </DocsBuiltDisclosure>
    </section>
  )
}

// ---------------------------------------------------------------------------
// Used by (§4.2 #18)
// ---------------------------------------------------------------------------

/** Internals backlinks block (`{% used-by %}`, spec §4.2 #18). */
export function UsedBy({
  id,
  title = 'Used by',
  targets,
  children,
}: {
  id?: string
  title?: string
  targets?: string[]
  children?: ReactNode
}) {
  const ctx = useMarkdocRenderContext()
  const { mode } = useDocsLayerState()
  const resolvedTargets = (targets ?? []).map((target) =>
    resolveDocsTargetLink(target, {
      docsBase: ctx.docsBase,
      references: ctx.references,
      mode,
    })
  )

  return (
    <section
      id={id}
      data-markdoc-tag="used-by"
      className="border-line my-4 rounded-lg border px-4 py-3"
    >
      <p className="text-fg text-small font-semibold">{title}</p>
      {resolvedTargets.length > 0 ? (
        <ul className="text-small mt-2 flex flex-col gap-1">
          {resolvedTargets.map((item) => (
            <li key={item.key}>
              {item.href ? (
                <Link href={item.href} className={linkClass}>
                  {item.label}
                </Link>
              ) : (
                <span className="text-fg">{item.label}</span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {children ? (
        <div className="text-fg-muted text-small mt-2 leading-relaxed [&_li]:my-1 [&_p]:my-1.5 [&_ul]:list-disc [&_ul]:pl-5">
          {children}
        </div>
      ) : null}
    </section>
  )
}

// ---------------------------------------------------------------------------
// Visibility (§4.2 #18)
// ---------------------------------------------------------------------------

/**
 * Audience filter block (`{% visibility %}`, spec §4.2 #18):
 * - `for="agents"`: omitted from the human UI (reserved for `.md` / MCP output)
 * - `for="maintainers"`: shown only when `canMaintain` is true
 * - `for="humans"` / `for="all"`: shown to all human readers
 */
export function Visibility({
  id,
  for: audience,
  children,
}: {
  id?: string
  for: 'all' | 'humans' | 'agents' | 'maintainers'
  children?: ReactNode
}) {
  const { canMaintain } = useMarkdocRenderContext()
  if (audience === 'agents') return null
  if (audience === 'maintainers' && !canMaintain) return null

  return (
    <div
      id={id}
      data-markdoc-tag="visibility"
      data-visibility-for={audience}
      className={
        audience === 'maintainers'
          ? 'border-line bg-fg/[0.02] my-3 rounded-lg border border-dashed px-3.5 py-2.5'
          : undefined
      }
    >
      {audience === 'maintainers' ? (
        <p className="text-fg-muted text-caption mb-1.5 font-medium">
          Maintainers only
        </p>
      ) : null}
      {children}
    </div>
  )
}
