'use client'

import { recordDisplayName } from '@/lib/records/display-name'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type {
  GitHubOverview,
  ShadowResult,
  GitHubUserLink,
} from '@876/projects/code'
import { client } from '@/lib/client'
import {
  RefreshCw,
  CheckCircle,
  AlertCircle,
  Trash,
  Plus,
  Shield,
  Activity,
  Link2,
} from '@/components/ui/icons'
import { SectionHeading } from '@/components/patterns/section'
import { Card, CardContent } from '@/design-system/data/card'
import { ActionButton } from '@/design-system/primitives/action-button'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

const touchBtn =
  'focus-visible:outline-info border-line bg-raised text-fg hover:border-line-strong inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-md border px-3 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50'

export function GitHubIntegrationsManager({
  overview,
  shadowResults: initialShadowResults = [],
  userLinks: initialUserLinks = [],
  canEdit = true,
}: {
  overview: GitHubOverview
  shadowResults?: ShadowResult[]
  userLinks?: GitHubUserLink[]
  canEdit?: boolean
}) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  // User links state
  const [userLinks, setUserLinks] = useState(initialUserLinks)
  const [newUserId, setNewUserId] = useState('')
  const [newGithubUserId, setNewGithubUserId] = useState('')
  const [newGithubLogin, setNewGithubLogin] = useState('')

  // Shadow rules & preview state
  const [shadowResults, setShadowResults] = useState(initialShadowResults)
  const [previewEvent, setPreviewEvent] = useState(
    'development.pull-request.opened'
  )
  const [previewBranch, setPreviewBranch] = useState('main')
  const [previewResult, setPreviewResult] = useState<{
    matched: boolean
    activeSelected?: string | null
    activeReason?: string
    activeNoAction?: boolean
    shadowSelected?: string | null
    shadowReason?: string
    shadowNoAction?: boolean
  } | null>(null)

  async function handleToggleRepository(
    repositoryId: string,
    current: boolean
  ) {
    if (!canEdit) return
    setBusy(true)
    setMessage(null)
    try {
      const res = await client.code.setRepositoryEnabled(repositoryId, !current)
      if (res.error) {
        setMessage(res.error.message)
      } else {
        setMessage(`Repository ${!current ? 'enabled' : 'disabled'}.`)
        router.refresh()
      }
    } catch {
      setMessage('Failed to update repository status.')
    } finally {
      setBusy(false)
    }
  }

  async function handleCreateUserLink(e: React.FormEvent) {
    e.preventDefault()
    if (!newUserId.trim() || !newGithubUserId.trim() || !newGithubLogin.trim())
      return
    setBusy(true)
    setMessage(null)
    try {
      const res = await client.code.createUserLink({
        userId: newUserId.trim(),
        githubUserId: newGithubUserId.trim(),
        githubLogin: newGithubLogin.trim(),
      })
      if (res.error) {
        setMessage(res.error.message)
      } else {
        setUserLinks((prev) => [...prev, res.data])
        setNewUserId('')
        setNewGithubUserId('')
        setNewGithubLogin('')
        setMessage('GitHub user mapping created.')
        unsaved.markClean()
        router.refresh()
      }
    } catch {
      setMessage('Failed to map user.')
    } finally {
      setBusy(false)
    }
  }

  async function handleDeleteUserLink(linkId: string) {
    if (!canEdit) return
    setBusy(true)
    setMessage(null)
    try {
      const res = await client.code.deleteUserLink(linkId)
      if (res.error) {
        setMessage(res.error.message)
      } else {
        setUserLinks((prev) => prev.filter((l) => l.id !== linkId))
        setMessage('User mapping removed.')
        router.refresh()
      }
    } catch {
      setMessage('Failed to delete user mapping.')
    } finally {
      setBusy(false)
    }
  }

  async function handleApplySuggestedRules() {
    if (!canEdit) return
    setBusy(true)
    setMessage(null)
    try {
      const res = await client.code.applySuggestedRules()
      if (res.error) {
        setMessage(res.error.message)
      } else {
        setMessage(
          `Suggested rules configured in shadow mode (${res.data.created} created, ${res.data.existing} existing).`
        )
        router.refresh()
      }
    } catch {
      setMessage('Failed to apply suggested rules.')
    } finally {
      setBusy(false)
    }
  }

  async function handlePreviewAutomation() {
    setBusy(true)
    setMessage(null)
    setPreviewResult(null)
    try {
      const res = await client.code.previewAutomation({
        trigger: previewEvent,
        targetBranch: previewBranch.trim() || undefined,
      })
      if (res.error) {
        setMessage(res.error.message)
      } else {
        const active = res.data.active
        const shadow = res.data.shadow
        setPreviewResult({
          matched: Boolean(active.selectedRuleId || shadow.selectedRuleId),
          activeSelected: active.selectedRuleId,
          activeReason: active.reason,
          activeNoAction: active.noAction,
          shadowSelected: shadow.selectedRuleId,
          shadowReason: shadow.reason,
          shadowNoAction: shadow.noAction,
        })
      }
    } catch {
      setMessage('Preview evaluation failed.')
    } finally {
      setBusy(false)
    }
  }

  const { connection, repositories, health, projectOptions } = overview

  return (
    <div className="flex flex-col gap-6">
      {message ? (
        <div
          role="status"
          className="border-line bg-raised text-fg rounded-md border p-3 text-xs font-medium"
        >
          {message}
        </div>
      ) : null}

      {/* 1. Connection Section */}
      <section className="flex flex-col gap-3" aria-label="Connection">
        <SectionHeading
          title="Connection"
          detail="GitHub App integration state and organization account."
        />
        <Card>
          <CardContent>
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span
                    className={`size-3 rounded-full ${
                      connection.state === 'active'
                        ? 'bg-success'
                        : connection.state === 'suspended'
                          ? 'bg-warning'
                          : 'bg-danger'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="text-fg text-small font-medium capitalize">
                    {connection.state.replace('_', ' ')}
                  </span>
                  {connection.accountLogin ? (
                    <span className="text-fg-muted text-caption">
                      ({connection.accountLogin})
                    </span>
                  ) : null}
                </div>
                <span className="text-fg-muted text-caption">
                  App Installation: {connection.installationId ?? 'None'}
                </span>
              </div>

              {/* Suspended or Removed instructions */}
              {connection.advice ? (
                <div
                  className={`rounded-md border p-3 text-xs ${
                    connection.state === 'active' &&
                    connection.missingPermissions.length === 0
                      ? 'border-line bg-surface-muted/30 text-fg-muted'
                      : 'border-warning/30 bg-warning/10 text-fg'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle
                      aria-hidden="true"
                      className="text-warning mt-0.5 size-4 shrink-0"
                    />
                    <div>
                      <p className="font-medium">Connection Guidance</p>
                      <p className="mt-0.5">{connection.advice}</p>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Missing permissions / events */}
              {connection.missingPermissions.length > 0 ? (
                <div className="text-danger text-caption flex flex-col gap-1">
                  <span className="font-medium">
                    Missing GitHub App permissions:
                  </span>
                  <ul className="list-disc pl-4">
                    {connection.missingPermissions.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </CardContent>
        </Card>
      </section>

      {/* 2. Repositories Section */}
      <section className="flex flex-col gap-3" aria-label="Repositories">
        <SectionHeading
          title="Repositories"
          detail="Connected GitHub repositories, mappings, and access toggles."
        />
        <div className="divide-line border-line bg-raised flex flex-col divide-y rounded-md border">
          {repositories.length ? (
            repositories.map((repo) => (
              <div
                key={repo.repositoryId}
                className="flex min-h-[44px] flex-wrap items-center justify-between gap-3 p-3 text-xs"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <span className="text-fg font-medium">{repo.fullName}</span>
                    <span className="bg-surface-muted text-fg-muted text-caption rounded px-1.5 py-0.5 capitalize">
                      {repo.access}
                    </span>
                    {repo.isPrivate ? (
                      <span className="bg-surface-muted text-fg-muted text-caption rounded px-1.5 py-0.5">
                        Private
                      </span>
                    ) : null}
                    {repo.isArchived ? (
                      <span className="bg-warning/15 text-warning text-caption rounded px-1.5 py-0.5">
                        Archived
                      </span>
                    ) : null}
                  </div>
                  <div className="text-fg-muted text-caption flex flex-wrap items-center gap-3">
                    <span>Default branch: {repo.defaultBranch ?? 'none'}</span>
                    {repo.projects.length ? (
                      <span>
                        Mapped Projects:{' '}
                        {repo.projects.map((p) => p.name).join(', ')}
                      </span>
                    ) : (
                      <span>No projects mapped</span>
                    )}
                  </div>
                </div>

                {canEdit ? (
                  <ActionButton
                    variant={null}
                    size={null}
                    busy={busy}
                    type="button"
                    onClick={() =>
                      handleToggleRepository(repo.repositoryId, repo.enabled)
                    }
                    disabled={repo.access === 'removed'}
                    className={touchBtn}
                    aria-label={`${repo.enabled ? 'Disable' : 'Enable'} ${repo.fullName}`}
                  >
                    {repo.enabled ? 'Disable' : 'Enable'}
                  </ActionButton>
                ) : null}
              </div>
            ))
          ) : (
            <div className="text-fg-muted text-small p-4">
              No repositories connected yet.
            </div>
          )}
        </div>
      </section>

      {/* 3. User Links Section */}
      <section className="flex flex-col gap-3" aria-label="User links">
        <SectionHeading
          title="User Links"
          detail="Map 876 team members to their GitHub logins for branch assignment and pull request notifications."
        />
        <Card>
          <CardContent>
            <div className="flex flex-col gap-4">
              {canEdit ? (
                <form
                  {...unsaved.formProps}
                  onSubmit={handleCreateUserLink}
                  className="border-line bg-surface-muted/20 grid items-end gap-3 rounded-md border p-3 sm:grid-cols-4"
                >
                  {unsaved.prompt}
                  <div>
                    <label
                      htmlFor="user-id"
                      className="text-fg-muted text-caption mb-1 block"
                    >
                      876 User ID
                    </label>
                    <input
                      id="user-id"
                      type="text"
                      placeholder="user_123"
                      value={newUserId}
                      onChange={(e) => setNewUserId(e.target.value)}
                      required
                      className="border-line bg-raised text-fg min-h-[44px] w-full rounded border px-2 text-xs"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="gh-user-id"
                      className="text-fg-muted text-caption mb-1 block"
                    >
                      GitHub User ID (numeric)
                    </label>
                    <input
                      id="gh-user-id"
                      type="text"
                      placeholder="12345678"
                      value={newGithubUserId}
                      onChange={(e) => setNewGithubUserId(e.target.value)}
                      required
                      pattern="^[1-9][0-9]{0,18}$"
                      className="border-line bg-raised text-fg min-h-[44px] w-full rounded border px-2 text-xs"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="gh-login"
                      className="text-fg-muted text-caption mb-1 block"
                    >
                      GitHub Login
                    </label>
                    <input
                      id="gh-login"
                      type="text"
                      placeholder="octocat"
                      value={newGithubLogin}
                      onChange={(e) => setNewGithubLogin(e.target.value)}
                      required
                      className="border-line bg-raised text-fg min-h-[44px] w-full rounded border px-2 text-xs"
                    />
                  </div>
                  <ActionButton
                    variant={null}
                    size={null}
                    busy={busy}
                    type="submit"

                    className={touchBtn}
                    aria-label="Add user mapping"
                  >
                    <Plus aria-hidden="true" className="mr-1.5 size-4" />
                    <span>Map User</span>
                  </ActionButton>
                </form>
              ) : null}

              {userLinks.length ? (
                <div className="divide-line border-line flex flex-col divide-y rounded-md border">
                  {userLinks.map((link) => (
                    <div
                      key={link.id}
                      className="flex min-h-[44px] items-center justify-between gap-3 p-3 text-xs"
                    >
                      <div className="flex items-center gap-3">
                        <Link2
                          aria-hidden="true"
                          className="text-fg-muted size-4 shrink-0"
                        />
                        <div>
                          <span className="text-fg font-medium">
                            876: {link.userId}
                          </span>
                          <span className="text-fg-muted mx-2">↔</span>
                          <span className="text-fg font-medium">
                            GitHub: @{link.githubLogin} ({link.githubUserId})
                          </span>
                        </div>
                      </div>
                      {canEdit ? (
                        <ActionButton
                          variant={null}
                          size={null}
                          busy={busy}
                          type="button"
                          onClick={() => handleDeleteUserLink(link.id)}

                          className="text-fg-muted hover:text-danger inline-flex min-h-[44px] min-w-[44px] items-center justify-center p-2"
                          aria-label={`Unlink @${link.githubLogin}`}
                        >
                          <Trash aria-hidden="true" className="size-4" />
                        </ActionButton>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-fg-muted text-small">
                  No user links configured. Admin map 876 users above.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </section>

      {/* 4. Automation Rules Section */}
      <section className="flex flex-col gap-3" aria-label="Automation rules">
        <SectionHeading
          title="Automation Rules"
          detail="Scope, triggers, target branches, shadow mode evaluation, and suggested defaults."
        />
        <Card>
          <CardContent>
            <div className="flex flex-col gap-4">
              {/* Precedence explanation */}
              <div className="border-line bg-surface-muted/20 text-caption rounded-md border p-3">
                <span className="text-fg mb-1 block font-medium">
                  Rule Precedence Order
                </span>
                <ol className="text-fg-muted list-decimal space-y-0.5 pl-4">
                  <li>Project + exact branch match</li>
                  <li>Project + regex branch match</li>
                  <li>Team + branch match</li>
                  <li>Project-wide</li>
                  <li>Team-wide</li>
                  <li>Tenant-wide default</li>
                </ol>
              </div>

              {/* Configured Automation Rules */}
              <div className="flex flex-col gap-2">
                <span className="text-fg text-small font-medium">
                  Configured Development Rules
                </span>
                {overview.automationRules &&
                overview.automationRules.length > 0 ? (
                  <div className="divide-line border-line flex flex-col divide-y rounded-md border text-xs">
                    {overview.automationRules.map((rule) => (
                      <div
                        key={rule.id}
                        className="flex min-h-[44px] flex-wrap items-center justify-between gap-3 p-3"
                      >
                        <div className="flex min-w-0 flex-col gap-1">
                          <div className="flex items-center gap-2">
                            <span className="text-fg truncate font-medium">
                              {rule.name}
                            </span>
                            <span
                              className={`text-caption rounded px-1.5 py-0.5 font-medium ${
                                rule.mode === 'active'
                                  ? 'bg-success/15 text-success'
                                  : 'bg-warning/15 text-warning'
                              }`}
                            >
                              {rule.mode.toUpperCase()}
                            </span>
                            <span className="bg-surface-muted text-fg-muted text-caption rounded px-1.5 py-0.5">
                              Priority: {rule.priority}
                            </span>
                          </div>
                          <div className="text-fg-muted text-caption flex flex-wrap items-center gap-2">
                            <span>
                              Scope:{' '}
                              <strong className="text-fg font-medium">
                                {rule.scope === 'project'
                                  ? `Project (${recordDisplayName(rule.projectName, 'Unavailable', rule.projectId)})`
                                  : rule.scope === 'team'
                                    ? `Team (${rule.teamId})`
                                    : 'Workspace'}
                              </strong>
                            </span>
                            <span>·</span>
                            <span>
                              Precedence:{' '}
                              <strong className="text-fg font-medium">
                                {rule.precedenceLabel}
                              </strong>
                            </span>
                            <span>·</span>
                            <span>
                              Trigger:{' '}
                              <code className="text-fg">{rule.trigger}</code>
                            </span>
                            {rule.targetBranch ? (
                              <>
                                <span>·</span>
                                <span>
                                  Target branch:{' '}
                                  <code className="text-fg font-mono">
                                    {rule.targetBranch} (exact)
                                  </code>
                                </span>
                              </>
                            ) : rule.targetBranchRegex ? (
                              <>
                                <span>·</span>
                                <span>
                                  Target branch:{' '}
                                  <code className="text-fg font-mono">
                                    {rule.targetBranchRegex} (regex)
                                  </code>
                                </span>
                              </>
                            ) : null}
                            <span>·</span>
                            <span>
                              Actions:{' '}
                              <strong className="text-fg font-medium">
                                {rule.actions.join(', ')}
                              </strong>
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-fg-muted text-caption">
                    No development automation rules configured yet.
                  </p>
                )}
              </div>

              {/* Suggested defaults button */}
              {canEdit ? (
                <div className="border-line flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
                  <div>
                    <p className="text-fg text-small font-medium">
                      Suggested Automation Defaults
                    </p>
                    <p className="text-fg-muted text-caption">
                      One-click add the plan&apos;s suggested defaults as a
                      shadow-mode set (never active initially).
                    </p>
                  </div>
                  <ActionButton
                    variant={null}
                    size={null}
                    busy={busy}
                    type="button"
                    onClick={handleApplySuggestedRules}

                    className={touchBtn}
                    aria-label="Add suggested shadow rules"
                  >
                    <Shield
                      aria-hidden="true"
                      className="text-warning mr-1.5 size-4"
                    />
                    <span>Add Suggested (Shadow Mode)</span>
                  </ActionButton>
                </div>
              ) : null}

              {/* Event Preview against sample event */}
              <div className="border-line flex flex-col gap-2 rounded-md border p-3 text-xs">
                <span className="text-fg font-medium">
                  Preview Event Against Rules
                </span>
                <div className="flex flex-wrap items-end gap-3">
                  <div className="min-w-[200px] flex-1">
                    <label
                      htmlFor="preview-event"
                      className="text-fg-muted text-caption mb-1 block"
                    >
                      Event Trigger
                    </label>
                    <select
                      id="preview-event"
                      value={previewEvent}
                      onChange={(e) => setPreviewEvent(e.target.value)}
                      className="border-line bg-raised text-fg min-h-[44px] w-full rounded border px-2 text-xs"
                    >
                      <option value="development.pull-request.opened">
                        PR Opened
                      </option>
                      <option value="development.pull-request.review-requested">
                        Review Requested
                      </option>
                      <option value="development.pull-request.merged">
                        PR Merged
                      </option>
                      <option value="development.pull-request.checks-failed">
                        Checks Failed
                      </option>
                    </select>
                  </div>
                  <div className="w-36">
                    <label
                      htmlFor="preview-branch"
                      className="text-fg-muted text-caption mb-1 block"
                    >
                      Target Branch
                    </label>
                    <input
                      id="preview-branch"
                      type="text"
                      value={previewBranch}
                      onChange={(e) => setPreviewBranch(e.target.value)}
                      className="border-line bg-raised text-fg min-h-[44px] w-full rounded border px-2 text-xs"
                    />
                  </div>
                  <ActionButton
                    variant={null}
                    size={null}
                    busy={busy}
                    type="button"
                    onClick={handlePreviewAutomation}

                    className={touchBtn}
                    aria-label="Preview event evaluation"
                  >
                    <Activity aria-hidden="true" className="mr-1.5 size-4" />
                    <span>Preview</span>
                  </ActionButton>
                </div>

                {previewResult ? (
                  <div className="border-line bg-surface-muted/30 text-caption mt-2 flex flex-col gap-1.5 rounded border p-3">
                    <p className="text-fg font-medium">Evaluation Results:</p>
                    <div className="text-fg-muted">
                      <span className="text-fg font-medium">Active mode: </span>
                      {previewResult.activeSelected ? (
                        <span>
                          Selected rule{' '}
                          <code className="text-fg font-medium">
                            {previewResult.activeSelected}
                          </code>
                          {previewResult.activeNoAction
                            ? ' (No Action)'
                            : ' (Would change state)'}
                          {' · '}
                          {previewResult.activeReason}
                        </span>
                      ) : (
                        <span>
                          No active rule matched ({previewResult.activeReason})
                        </span>
                      )}
                    </div>
                    <div className="text-fg-muted">
                      <span className="text-fg font-medium">Shadow mode: </span>
                      {previewResult.shadowSelected ? (
                        <span>
                          Selected rule{' '}
                          <code className="text-fg font-medium">
                            {previewResult.shadowSelected}
                          </code>
                          {previewResult.shadowNoAction
                            ? ' (No Action)'
                            : ' (Would record shadow run)'}
                          {' · '}
                          {previewResult.shadowReason}
                        </span>
                      ) : (
                        <span>
                          No shadow rule matched ({previewResult.shadowReason})
                        </span>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Recent shadow results */}
              <div className="flex flex-col gap-2">
                <span className="text-fg text-small font-medium">
                  Recent Shadow Mode Results
                </span>
                {shadowResults.length ? (
                  <div className="divide-line border-line flex flex-col divide-y rounded-md border text-xs">
                    {shadowResults.slice(0, 10).map((r) => (
                      <div
                        key={r.id}
                        className="flex min-h-[44px] flex-wrap items-center justify-between gap-2 p-2.5"
                      >
                        <div>
                          <span className="text-fg font-medium">
                            {r.ruleName}
                          </span>
                          <p className="text-fg-muted text-caption">
                            Trigger: {r.trigger} · Reason: {r.reason}
                          </p>
                        </div>
                        <span
                          className={`text-caption rounded px-1.5 py-0.5 font-medium ${
                            r.wouldChange
                              ? 'bg-warning/15 text-warning'
                              : 'bg-surface-muted text-fg-muted'
                          }`}
                        >
                          {r.wouldChange ? 'Would Change' : 'Skipped'}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-fg-muted text-caption">
                    No recent shadow runs recorded.
                  </p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* 5. Project Options Section */}
      <section className="flex flex-col gap-3" aria-label="Project options">
        <SectionHeading
          title="Project Options"
          detail="Branch templates, linkbacks, auto-close on cancel, and merge readiness policies."
        />
        <div className="grid gap-3 sm:grid-cols-2">
          {projectOptions.map((opt) => (
            <Card key={opt.projectId}>
              <CardContent>
                <div className="flex flex-col gap-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-fg truncate font-medium">
                      {opt.projectName}
                    </span>
                    <span
                      className={`text-caption rounded px-1.5 py-0.5 font-medium ${
                        opt.configured
                          ? 'bg-success/15 text-success'
                          : 'bg-surface-muted text-fg-muted'
                      }`}
                    >
                      {opt.configured ? 'Configured' : 'Default'}
                    </span>
                  </div>
                  <dl className="text-fg-muted text-caption grid grid-cols-2 gap-1.5 pt-1">
                    <div>
                      <dt>Branch format:</dt>
                      <dd className="text-fg font-mono">{opt.branchFormat}</dd>
                    </div>
                    <div>
                      <dt>Publication:</dt>
                      <dd className="text-fg capitalize">
                        {opt.publicationPolicy}
                      </dd>
                    </div>
                    <div>
                      <dt>Linkbacks:</dt>
                      <dd className="text-fg">
                        {opt.linkbacksEnabled ? 'Enabled' : 'Disabled'}
                      </dd>
                    </div>
                    <div>
                      <dt>Cancel closes PR:</dt>
                      <dd className="text-fg">
                        {opt.cancelClosesPullRequests ? 'Yes' : 'No'}
                      </dd>
                    </div>
                    <div>
                      <dt>Merge from Projects:</dt>
                      <dd className="text-fg">
                        {opt.allowMergeFromProjects ? 'Allowed' : 'Disallowed'}
                      </dd>
                    </div>
                    <div>
                      <dt>Require verification:</dt>
                      <dd className="text-fg">
                        {opt.requireVerificationForMerge ? 'Required' : 'Off'}
                      </dd>
                    </div>
                  </dl>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* 6. Health Section */}
      <section className="flex flex-col gap-3" aria-label="Health">
        <SectionHeading
          title="Health"
          detail="Ingress webhooks, reconcile status, and integration errors."
        />
        <Card>
          <CardContent>
            <div className="grid gap-3 text-xs sm:grid-cols-3">
              <div>
                <span className="text-fg-muted text-caption block">
                  Last Webhook
                </span>
                <span className="text-fg font-medium">
                  {health.lastWebhookAt
                    ? new Date(health.lastWebhookAt * 1000).toLocaleString()
                    : 'Never'}
                </span>
              </div>
              <div>
                <span className="text-fg-muted text-caption block">
                  Last Reconcile
                </span>
                <span className="text-fg font-medium">
                  {health.lastReconcileAt
                    ? new Date(health.lastReconcileAt * 1000).toLocaleString()
                    : 'Never'}
                </span>
              </div>
              <div>
                <span className="text-fg-muted text-caption block">
                  Pending Webhooks
                </span>
                <span className="text-fg font-medium">
                  {health.pendingWebhooks}
                </span>
              </div>
            </div>

            {health.recentFailures.length > 0 ? (
              <div className="mt-4 flex flex-col gap-2">
                <span className="text-danger text-caption font-medium">
                  Recent Webhook Failures:
                </span>
                <ul className="text-fg-muted text-caption list-disc space-y-1 pl-4">
                  {health.recentFailures.map((f, i) => (
                    <li key={i}>
                      Event: <code className="text-fg">{f.eventKind}</code> ·{' '}
                      {f.attempts} attempts · At:{' '}
                      {new Date(f.at * 1000).toLocaleTimeString()}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="text-caption text-fg-muted mt-3 flex items-center gap-2">
                <CheckCircle
                  aria-hidden="true"
                  className="text-success size-4 shrink-0"
                />
                <span>No webhook failures recorded.</span>
              </div>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  )
}
