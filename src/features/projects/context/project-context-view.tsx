'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { SerializedEntity, SoftwareEntityDetail } from '@876/projects/types/software'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSectionHeader } from '@/design-system/primitives/projects-section-header'
import { Plus, Trash, Pin, CheckCircleIcon, AlertCircle } from '@/components/ui/icons'

export type EntityWithDetail = {
  entity: SerializedEntity
  detail?: SoftwareEntityDetail
  isPinned: boolean
}

export type ProjectContextViewProps = {
  projectId: string
  entities: EntityWithDetail[]
  sources: Array<{ id: string; key: string; name?: string; repositoryUrl?: string }>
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
  const router = useRouter()
  const [isAdding, setIsAdding] = useState(false)
  const [newKey, setNewKey] = useState('')
  const [newName, setNewName] = useState('')
  const [newKind, setNewKind] = useState<string>('service')
  const [newSummary, setNewSummary] = useState('')
  const [newVerification, setNewVerification] = useState<'confirmed' | 'inferred'>('confirmed')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const pinnedEntities = entities.filter((e) => e.isPinned)
  const regularEntities = entities.filter((e) => !e.isPinned)

  async function handleAddEntity(e: React.FormEvent) {
    e.preventDefault()
    if (!newKey.trim() || !newName.trim()) return
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/software`, {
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
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error ?? 'Failed to add entity')
      }
      setIsAdding(false)
      setNewKey('')
      setNewName('')
      setNewSummary('')
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function handleRemoveEntity(entityId: string) {
    if (!confirm('Are you sure you want to remove/archive this software entity?')) return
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
          <h2 className="text-fg text-lg font-semibold">Software Architecture & Context</h2>
          <p className="text-fg-muted text-sm">
            Project-scoped software entities, code bindings, documentation, and trace links.
          </p>
        </div>
        {canEdit && !isAdding && (
          <ProjectsButton size="sm" onClick={() => setIsAdding(true)} className="min-h-[44px]">
            <Plus className="size-3.5" />
            Add entity
          </ProjectsButton>
        )}
      </div>

      {/* Add Entity Form */}
      {isAdding && (
        <form
          onSubmit={handleAddEntity}
          className="border-line bg-surface flex flex-col gap-4 rounded-lg border p-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-fg text-sm font-semibold">Add Software Entity</h3>
            <span className="text-fg-muted text-xs">Define a component, service, or module</span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label htmlFor="ent-name" className="text-caption text-fg-muted">
                Name *
              </label>
              <ProjectsInput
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
              <ProjectsInput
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
                className="border-line bg-surface text-fg h-9 rounded-sm border px-2 text-sm"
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
                onChange={(e) => setNewVerification(e.target.value as 'confirmed' | 'inferred')}
                className="border-line bg-surface text-fg h-9 rounded-sm border px-2 text-sm"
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
            <ProjectsInput
              id="ent-summary"
              placeholder="Primary responsibilities and architectural boundaries"
              value={newSummary}
              onChange={(e) => setNewSummary(e.target.value)}
            />
          </div>

          <div className="flex items-center gap-2 pt-2">
            <ProjectsButton type="submit" size="sm" disabled={busy || !newKey.trim() || !newName.trim()}>
              Save entity
            </ProjectsButton>
            <ProjectsButton type="button" variant="ghost" size="sm" onClick={() => setIsAdding(false)}>
              Cancel
            </ProjectsButton>
            {error && <span className="text-danger text-xs">{error}</span>}
          </div>
        </form>
      )}

      {/* Primary Pinned Entities */}
      {pinnedEntities.length > 0 && (
        <section aria-labelledby="pinned-entities-heading" className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <Pin className="size-4 text-info" />
            <h3 id="pinned-entities-heading" className="text-fg text-sm font-semibold uppercase tracking-wider">
              Primary Pinned Entities
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {pinnedEntities.map((item) => (
              <EntityCard
                key={item.entity.id}
                item={item}
                canEdit={canEdit}
                onRemove={() => handleRemoveEntity(item.entity.id)}
              />
            ))}
          </div>
        </section>
      )}

      {/* All Software Entities */}
      <section aria-labelledby="all-entities-heading" className="flex flex-col gap-3">
        <ProjectsSectionHeader
          title="Entities & Services"
          detail={`${entities.length} total entities`}
        />

        {entities.length === 0 ? (
          <ProjectsCard className="p-8 text-center">
            <p className="text-fg-muted text-sm">No software entities registered yet.</p>
            <p className="text-fg-subtle mt-1 text-xs">
              Add services, components, and packages to anchor execution traces, plans, and docs.
            </p>
          </ProjectsCard>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {regularEntities.map((item) => (
              <EntityCard
                key={item.entity.id}
                item={item}
                canEdit={canEdit}
                onRemove={() => handleRemoveEntity(item.entity.id)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Project Sources */}
      {sources.length > 0 && (
        <section aria-labelledby="sources-heading" className="flex flex-col gap-3">
          <ProjectsSectionHeader
            title="Project Sources & Repositories"
            detail={`${sources.length} sources`}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
            {sources.map((src) => (
              <ProjectsCard key={src.id} className="flex flex-col gap-1.5 p-3.5">
                <span className="text-fg font-medium">{src.name || src.key}</span>
                <span className="text-fg-muted font-mono text-xs">{src.key}</span>
                {src.repositoryUrl && (
                  <span className="text-fg-subtle truncate text-xs">{src.repositoryUrl}</span>
                )}
              </ProjectsCard>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

function EntityCard({
  item,
  canEdit,
  onRemove,
}: {
  item: EntityWithDetail
  canEdit: boolean
  onRemove: () => void
}) {
  const { entity, detail } = item
  const isConfirmed = entity.verificationState === 'confirmed'

  return (
    <ProjectsCard className="flex flex-col gap-3.5 p-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-fg font-semibold text-base truncate">{entity.name}</h4>
            <span className="text-fg-subtle border-line bg-surface rounded-xs border px-1.5 py-0.5 font-mono text-[11px]">
              {entity.key}
            </span>
            <span className="border-line bg-surface-2 text-fg-muted rounded-xs border px-1.5 py-0.5 text-[11px] uppercase tracking-wide">
              {entity.kind}
            </span>
          </div>
          {entity.summary && (
            <p className="text-fg-body text-sm line-clamp-2">{entity.summary}</p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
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
              onClick={onRemove}
              aria-label={`Remove ${entity.name}`}
              className="focus-visible:outline-info text-fg-muted hover:text-danger inline-flex size-7 items-center justify-center rounded-sm transition-colors focus-visible:outline-2"
            >
              <Trash className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Relations */}
      {detail?.relations && detail.relations.length > 0 && (
        <div className="border-line border-t pt-2.5">
          <span className="text-caption text-fg-muted font-medium">Relations:</span>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {detail.relations.map((rel) => (
              <span
                key={rel.id}
                className="border-line bg-surface text-fg-body inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-xs"
              >
                <span className="text-fg-subtle">{rel.type}:</span>
                <span className="font-medium">
                  {rel.relatedEntity?.name || rel.toEntityId || rel.fromEntityId}
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Sources & Bindings */}
      {detail?.bindings && detail.bindings.length > 0 && (
        <div className="border-line border-t pt-2.5">
          <span className="text-caption text-fg-muted font-medium">Sources & Bindings:</span>
          <div className="mt-1 flex flex-col gap-1">
            {detail.bindings.map((b) => (
              <div key={b.id} className="flex items-center justify-between text-xs">
                <span className="font-mono text-fg-body truncate">
                  {b.binding.locator}
                  {b.binding.symbolName ? ` #${b.binding.symbolName}` : ''}
                </span>
                <span
                  className={`text-[10px] ml-2 shrink-0 ${
                    b.verificationState === 'confirmed' ? 'text-success' : 'text-warning'
                  }`}
                >
                  {b.verificationState === 'confirmed' ? 'Confirmed' : 'Inferred'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Linked Work: Issues, Plans, Runs */}
      {detail?.links && detail.links.length > 0 && (
        <div className="border-line border-t pt-2.5">
          <span className="text-caption text-fg-muted font-medium">Linked Work & Traces:</span>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {detail.links.map((link) => {
              const isLinkConfirmed = (link as any).verificationState !== 'inferred'
              return (
                <span
                  key={link.id}
                  className="border-line bg-surface text-fg inline-flex items-center gap-1.5 rounded-sm border px-2 py-1 text-xs"
                >
                  <span className="text-fg-subtle uppercase text-[10px]">{link.subjectType}</span>
                  <span className="font-medium">{link.subjectId}</span>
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
    </ProjectsCard>
  )
}
