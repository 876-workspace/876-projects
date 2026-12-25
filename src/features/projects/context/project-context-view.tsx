'use client'

import { recordDisplayName } from '@/lib/records/display-name'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { SerializedEntity, SoftwareEntityDetail } from '@876/projects'
import { projectOverviewClient } from '@/features/projects/overview/project-client'
import {
  Plus,
  Trash,
  Pin,
  CheckCircleIcon,
  AlertCircle,
} from '@/components/ui/icons'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { Input } from '@/design-system/forms/input'
import { SectionHeader } from '@/components/patterns/section'
import { Card } from '@/design-system/data/card'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'
import { Spinner } from '@/components/ui/components/spinner'

export type EntityWithDetail = {
  entity: SerializedEntity
  /** Present when the entity is pinned; the id of its `ResourcePin`. */
  pinId: string | null
}

export type ProjectContextViewProps = {
  projectId: string
  entities: EntityWithDetail[]
  sources: Array<{
    id: string
    key: string
    name?: string
    repositoryUrl?: string
  }>
  canEdit: boolean
}

const KINDS = [
  'service',
  'component',
  'package',
  'module',
  'database',
  'api',
  'application',
] as const

export function ProjectContextView({
  projectId,
  entities,
  sources,
  canEdit,
}: ProjectContextViewProps) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [isAdding, setIsAdding] = useState(false)
  const [newKey, setNewKey] = useState('')
  const [newName, setNewName] = useState('')
  const [newKind, setNewKind] = useState<string>('service')
  const [newSummary, setNewSummary] = useState('')
  const [newVerification, setNewVerification] = useState<
    'confirmed' | 'inferred'
  >('confirmed')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const pinnedEntities = entities.filter((e) => e.pinId !== null)
  const regularEntities = entities.filter((e) => e.pinId === null)

  async function handleAddEntity(e: React.FormEvent) {
    e.preventDefault()
    if (!newKey.trim() || !newName.trim()) return
    setBusy(true)
    setError(null)
    try {
      // No `expectedRevision`: the server treats a revision-less upsert of an
      // existing key as a conflict, so this form can only create.
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/software`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            key: newKey.trim(),
            name: newName.trim(),
            kind: newKind,
            summary: newSummary.trim() || null,
            verificationState: newVerification,
            lifecycle: 'active',
          }),
        }
      )
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error ?? 'Failed to add entity')
      }
      setIsAdding(false)
      setNewKey('')
      setNewName('')
      setNewSummary('')
      unsaved.markClean()
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function handleTogglePin(item: EntityWithDetail) {
    setBusy(true)
    setError(null)
    try {
      const result = item.pinId
        ? await projectOverviewClient.removePin(projectId, item.pinId)
        : await projectOverviewClient.pinRecord(
            projectId,
            'software-entity',
            item.entity.id
          )
      if (result.error) throw new Error(result.error.message)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function handleRemoveEntity(entityId: string) {
    if (
      !confirm('Are you sure you want to remove/archive this software entity?')
    )
      return
    setBusy(true)
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/software/${encodeURIComponent(entityId)}`,
        { method: 'DELETE' }
      )
      if (!res.ok) throw new Error('Failed to remove entity')
      router.refresh()
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-8">
      {/* Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-fg text-lg font-semibold">
            Software Architecture & Context
          </h2>
          <p className="text-fg-muted text-sm">
            Project-scoped software entities, code bindings, documentation, and
            trace links.
          </p>
        </div>
        {canEdit && !isAdding && (
          <Button
            size="sm"
            onClick={() => setIsAdding(true)}
            className="min-h-[44px]"
          >
            <Plus className="size-3.5" />
            Add entity
          </Button>
        )}
      </div>

      {/* Add Entity Form */}
      {isAdding && (
        <form
          {...unsaved.formProps}
          onSubmit={handleAddEntity}
          className="border-line bg-raised flex flex-col gap-4 rounded-lg border p-4"
        >
          {unsaved.prompt}
          <div className="flex items-center justify-between">
            <h3 className="text-fg text-sm font-semibold">
              Add Software Entity
            </h3>
            <span className="text-fg-muted text-xs">
              Define a component, service, or module
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label htmlFor="ent-name" className="text-caption text-fg-muted">
                Name *
              </label>
              <Input
                id="ent-name"
                placeholder="e.g. Authentication Service"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                required
                autoFocus
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="ent-key" className="text-caption text-fg-muted">
                Key / Identifier *
              </label>
              <Input
                id="ent-key"
                placeholder="e.g. auth-svc"
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                required
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="ent-kind" className="text-caption text-fg-muted">
                Kind
              </label>
              <select
                id="ent-kind"
                value={newKind}
                onChange={(e) => setNewKind(e.target.value)}
                className="border-line bg-raised text-fg h-9 rounded-sm border px-2 text-sm"
              >
                {KINDS.map((k) => (
                  <option key={k} value={k}>
                    {k.slice(0, 1).toUpperCase() + k.slice(1)}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="ent-ver" className="text-caption text-fg-muted">
                Verification State
              </label>
              <select
                id="ent-ver"
                value={newVerification}
                onChange={(e) =>
                  setNewVerification(e.target.value as 'confirmed' | 'inferred')
                }
                className="border-line bg-raised text-fg h-9 rounded-sm border px-2 text-sm"
              >
                <option value="confirmed">Confirmed (Human verified)</option>
                <option value="inferred">Inferred (Agent discovered)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="ent-summary" className="text-caption text-fg-muted">
              Summary / Responsibility
            </label>
            <Input
              id="ent-summary"
              placeholder="Primary responsibilities and architectural boundaries"
              value={newSummary}
              onChange={(e) => setNewSummary(e.target.value)}
            />
          </div>

          <div className="flex items-center gap-2 pt-2">
            <ActionButton
              type="submit"
              size="sm"
              busy={busy}
              disabled={!newKey.trim() || !newName.trim()}
            >
              Save entity
            </ActionButton>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setIsAdding(false)}
            >
              Cancel
            </Button>
            {error && <span className="text-danger text-xs">{error}</span>}
          </div>
        </form>
      )}

      {/* Primary Pinned Entities */}
      {pinnedEntities.length > 0 && (
        <section
          aria-labelledby="pinned-entities-heading"
          className="flex flex-col gap-3"
        >
          <div className="flex items-center gap-2">
            <Pin className="text-info size-4" />
            <h3
              id="pinned-entities-heading"
              className="text-fg text-sm font-semibold tracking-wider uppercase"
            >
              Primary Pinned Entities
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {pinnedEntities.map((item) => (
              <EntityCard
                key={item.entity.id}
                projectId={projectId}
                item={item}
                canEdit={canEdit}
                busy={busy}
                onTogglePin={() => handleTogglePin(item)}
                onRemove={() => handleRemoveEntity(item.entity.id)}
              />
            ))}
          </div>
        </section>
      )}

      {/* All Software Entities */}
      <section
        aria-labelledby="all-entities-heading"
        className="flex flex-col gap-3"
      >
        <SectionHeader
          title="Entities & Services"
          detail={`${entities.length} total entities`}
        />

        {entities.length === 0 ? (
          <Card className="p-8 text-center">
            <p className="text-fg-muted text-sm">
              No software entities registered yet.
            </p>
            <p className="text-fg-muted mt-1 text-xs">
              Add services, components, and packages to anchor execution traces,
              plans, and docs.
            </p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {regularEntities.map((item) => (
              <EntityCard
                key={item.entity.id}
                projectId={projectId}
                item={item}
                canEdit={canEdit}
                busy={busy}
                onTogglePin={() => handleTogglePin(item)}
                onRemove={() => handleRemoveEntity(item.entity.id)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Project Sources */}
      {sources.length > 0 && (
        <section
          aria-labelledby="sources-heading"
          className="flex flex-col gap-3"
        >
          <SectionHeader
            title="Project Sources & Repositories"
            detail={`${sources.length} sources`}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
            {sources.map((src) => (
              <Card className="flex flex-col gap-1.5 p-3.5" key={src.id}>
                <span className="text-fg font-medium">
                  {src.name || src.key}
                </span>
                <span className="text-fg-muted font-mono text-xs">
                  {src.key}
                </span>
                {src.repositoryUrl && (
                  <span className="text-fg-muted truncate text-xs">
                    {src.repositoryUrl}
                  </span>
                )}
              </Card>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

function linkHref(
  projectId: string,
  subjectType: string,
  subjectId: string
): string | null {
  const id = encodeURIComponent(subjectId)
  if (subjectType === 'issue') return `/issues/${id}`
  if (subjectType === 'run') return `/runs/${id}`
  if (subjectType === 'goal') return `/goals/${id}`
  if (subjectType === 'docs-page')
    return `/projects/${encodeURIComponent(projectId)}/docs`
  return null
}

function docHref(projectId: string, key: string) {
  return `/projects/${encodeURIComponent(projectId)}/docs/${key
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`
}

function EntityCard({
  projectId,
  item,
  canEdit,
  busy,
  onTogglePin,
  onRemove,
}: {
  projectId: string
  item: EntityWithDetail
  canEdit: boolean
  busy: boolean
  onTogglePin: () => void
  onRemove: () => void
}) {
  const { entity } = item
  const [detail, setDetail] = useState<SoftwareEntityDetail | undefined>()
  const [expanded, setExpanded] = useState(false)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  // One detail read per card, only when a person opens it.
  async function toggle() {
    const next = !expanded
    setExpanded(next)
    if (!next || detail || loading) return
    setLoading(true)
    setLoadError(null)
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/software/${encodeURIComponent(entity.id)}`
      )
      if (!res.ok) throw new Error('Details could not be loaded.')
      const body = (await res.json()) as { data: SoftwareEntityDetail }
      setDetail(body.data)
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }
  const isConfirmed = entity.verificationState === 'confirmed'

  return (
    <Card className="flex flex-col gap-3.5 p-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-fg truncate text-base font-semibold">
              {entity.name}
            </h4>
            <span className="text-fg-muted border-line bg-raised rounded-xs border px-1.5 py-0.5 font-mono text-[11px]">
              {entity.key}
            </span>
            <span className="border-line bg-filled text-fg-muted rounded-xs border px-1.5 py-0.5 text-[11px] tracking-wide uppercase">
              {entity.kind}
            </span>
          </div>
          {entity.summary && (
            <p className="text-fg-body line-clamp-2 text-sm">
              {entity.summary}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {/* Verification Badge */}
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${
              isConfirmed
                ? 'border-success/30 bg-success/10 text-success'
                : 'border-warning/30 bg-warning/10 text-warning'
            }`}
          >
            {isConfirmed ? (
              <>
                <CheckCircleIcon className="size-3" aria-hidden="true" />
                <span>Confirmed</span>
              </>
            ) : (
              <>
                <AlertCircle className="size-3" aria-hidden="true" />
                <span>Inferred</span>
              </>
            )}
          </span>

          {canEdit && (
            <button
              type="button"
              onClick={onTogglePin}
              disabled={busy}
              aria-pressed={item.pinId !== null}
              aria-label={`${item.pinId ? 'Unpin' : 'Pin'} ${entity.name}`}
              className="focus-visible:outline-info text-fg-muted hover:text-fg inline-flex size-11 items-center justify-center rounded-sm transition-colors focus-visible:outline-2"
            >
              <Pin className="size-3.5" />
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={onRemove}
              aria-label={`Remove ${entity.name}`}
              className="focus-visible:outline-info text-fg-muted hover:text-danger inline-flex size-11 items-center justify-center rounded-sm transition-colors focus-visible:outline-2"
            >
              <Trash className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={toggle}
        aria-expanded={expanded}
        className="focus-visible:outline-info text-info inline-flex min-h-11 items-center self-start text-sm font-medium focus-visible:outline-2"
      >
        {expanded ? 'Hide details' : 'Show relations, sources and links'}
      </button>
      {expanded && loading && (
        <p className="text-fg-muted text-xs" role="status">
          <Spinner decorative className="mr-1.5 inline size-3" />
          Loading details
        </p>
      )}
      {expanded && loadError && (
        <p className="text-danger text-xs" role="alert">
          {loadError}
        </p>
      )}

      {/* Relations */}
      {expanded && detail?.relations && detail.relations.length > 0 && (
        <div className="border-line border-t pt-2.5">
          <span className="text-caption text-fg-muted font-medium">
            Relations:
          </span>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {detail.relations.map((rel) => (
              <span
                key={rel.id}
                className="border-line bg-raised text-fg-body inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-xs"
              >
                <span className="text-fg-muted">{rel.type}:</span>
                <span className="font-medium">
                  {rel.relatedEntity?.name ||
                    rel.toEntityId ||
                    rel.fromEntityId}
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Sources & Bindings */}
      {expanded && detail?.bindings && detail.bindings.length > 0 && (
        <div className="border-line border-t pt-2.5">
          <span className="text-caption text-fg-muted font-medium">
            Sources & Bindings:
          </span>
          <div className="mt-1 flex flex-col gap-1">
            {detail.bindings.map((b) => (
              <div
                key={b.id}
                className="flex items-center justify-between text-xs"
              >
                {b.source?.permalink ? (
                  <a
                    href={b.source.permalink}
                    target="_blank"
                    rel="noreferrer"
                    className="text-info truncate font-mono underline"
                  >
                    {b.binding.locator}
                    {b.binding.symbolName ? ` #${b.binding.symbolName}` : ''}
                  </a>
                ) : (
                  <span className="text-fg-body truncate font-mono">
                    {b.binding.locator}
                    {b.binding.symbolName ? ` #${b.binding.symbolName}` : ''}
                  </span>
                )}
                <span
                  className={`ml-2 shrink-0 text-[10px] ${
                    b.verifiedAt !== null ? 'text-success' : 'text-warning'
                  }`}
                >
                  {b.verifiedAt !== null ? 'Confirmed' : 'Inferred'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Current docs */}
      {expanded && detail?.docs && detail.docs.length > 0 && (
        <div className="border-line border-t pt-2.5">
          <span className="text-caption text-fg-muted font-medium">
            Current docs:
          </span>
          <ul className="mt-1 flex flex-col gap-1">
            {detail.docs.map((doc) => (
              <li key={doc.id}>
                <Link
                  href={docHref(projectId, doc.key)}
                  className="text-info inline-flex min-h-11 items-center text-xs underline"
                >
                  {doc.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Linked Work: Issues, Plans, Runs */}
      {expanded && detail?.links && detail.links.length > 0 && (
        <div className="border-line border-t pt-2.5">
          <span className="text-caption text-fg-muted font-medium">
            Linked Work & Traces:
          </span>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {detail.links.map((link) => {
              const isLinkConfirmed = link.verificationState === 'confirmed'
              const href = linkHref(projectId, link.subjectType, link.subjectId)
              const label = recordDisplayName(
                link.title,
                'Record unavailable',
                link.subjectId
              )
              return (
                <span
                  key={link.id}
                  className="border-line bg-raised text-fg inline-flex items-center gap-1.5 rounded-sm border px-2 py-1 text-xs"
                >
                  <span className="text-fg-muted text-[10px] uppercase">
                    {link.subjectType}
                  </span>
                  {href ? (
                    <Link
                      href={href}
                      className="text-info font-medium underline"
                    >
                      {label}
                    </Link>
                  ) : (
                    <span className="font-medium">{label}</span>
                  )}
                  <span
                    className={`rounded-full px-1 text-[9px] font-semibold ${
                      isLinkConfirmed
                        ? 'bg-success/15 text-success'
                        : 'bg-warning/15 text-warning'
                    }`}
                  >
                    {isLinkConfirmed ? 'Confirmed' : 'Inferred'}
                  </span>
                </span>
              )
            })}
          </div>
        </div>
      )}
    </Card>
  )
}
