'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsTextarea } from '@/design-system/primitives/projects-textarea'
import {
  githubConfigInputSchema,
  type GitHubProjectConfig,
} from '@876/projects/external-work-items'
import { client } from '@/lib/client'

export function GitHubConfiguration({
  config,
  repositories,
  availableRepositories,
  workItemTypes,
  canEdit,
}: {
  config: GitHubProjectConfig
  repositories: { id: string; name: string }[]
  availableRepositories: { id: string; name: string }[]
  workItemTypes: { key: string; name: string }[]
  canEdit: boolean
}) {
  const router = useRouter()
  const [associatedRepository, setAssociatedRepository] = useState('')
  const [newRepositoryName, setNewRepositoryName] = useState('')
  const [defaultBranch, setDefaultBranch] = useState('main')
  const [policy, setPolicy] = useState(config.publicationPolicy)
  const [primary, setPrimary] = useState(config.primaryRepositoryId ?? '')
  const [allowMerge, setAllowMerge] = useState(
    config.allowMergeFromProjects ?? false
  )
  const [requireVerification, setRequireVerification] = useState(
    config.requireVerificationForMerge ?? false
  )
  const [mappings, setMappings] = useState(config.typeMappings)
  const [labels, setLabels] = useState(
    Object.entries(config.labelMappings)
      .map(([local, remote]) => `${local} = ${remote}`)
      .join('\n')
  )
  const [repository, setRepository] = useState(
    repositories.length === 1 ? repositories[0].id : ''
  )
  const [installation, setInstallation] = useState('')
  const [remoteId, setRemoteId] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function save() {
    const labelMappings: Record<string, string> = {}
    for (const line of labels.split('\n').filter((value) => value.trim())) {
      const separator = line.indexOf('=')
      if (separator < 1 || !line.slice(separator + 1).trim()) {
        setMessage('Enter each label mapping as Internal label = GitHub label.')
        return
      }
      labelMappings[line.slice(0, separator).trim()] = line
        .slice(separator + 1)
        .trim()
    }
    const parsed = githubConfigInputSchema.safeParse({
      publicationPolicy: policy,
      primaryRepositoryId: primary || null,
      typeMappings: mappings,
      labelMappings,
      allowMergeFromProjects: allowMerge,
      requireVerificationForMerge: requireVerification,
    })
    if (!parsed.success) {
      setMessage('Provide valid repository and type mappings.')
      return
    }
    setBusy(true)
    try {
      const result = await client.externalWorkItems.configure(
        config.projectId,
        parsed.data
      )
      setMessage(result.error?.message ?? 'GitHub publication settings saved.')
      if (!result.error) router.refresh()
    } catch {
      setMessage('Configuration could not be saved. Please retry.')
    } finally {
      setBusy(false)
    }
  }
  async function connect() {
    setBusy(true)
    try {
      const result = await client.externalWorkItems.connect(repository, {
        installationId: installation,
        githubRepositoryId: remoteId,
      })
      setMessage(
        result.error?.message ?? 'Repository connected through the GitHub App.'
      )
      if (!result.error) router.refresh()
    } catch {
      setMessage('Configuration could not be saved. Please retry.')
    } finally {
      setBusy(false)
    }
  }
  async function associate() {
    setBusy(true)
    try {
      const result = await client.externalWorkItems.associateRepository(
        config.projectId,
        associatedRepository
      )
      setMessage(
        result.error?.message ?? 'Repository associated with this project.'
      )
      if (!result.error) router.refresh()
    } catch {
      setMessage('Repository association could not be saved. Please retry.')
    } finally {
      setBusy(false)
    }
  }
  async function registerRepository() {
    setBusy(true)
    try {
      const result = await client.externalWorkItems.registerRepository(
        newRepositoryName,
        defaultBranch
      )
      setMessage(
        result.error?.message ??
          'Repository registered. Select it below to associate it with this project.'
      )
      if (!result.error) {
        setAssociatedRepository(result.data.id)
        setNewRepositoryName('')
        router.refresh()
      }
    } catch {
      setMessage('Repository registration could not be saved. Please retry.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      {message && <p role="status">{message}</p>}
      <fieldset
        disabled={!canEdit || busy}
        className="border-line flex flex-col gap-4 rounded-[14px] border p-4"
      >
        <legend>Project repositories</legend>
        <label className="text-small grid gap-1.5">
          Existing repository
          <ProjectsNativeSelect
            value={associatedRepository}
            onChange={(event) => setAssociatedRepository(event.target.value)}
          >
            <option value="">Select repository to associate</option>
            {availableRepositories
              .filter(
                (item) =>
                  !repositories.some((associated) => associated.id === item.id)
              )
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
          </ProjectsNativeSelect>
        </label>
        <ProjectsButton
          disabled={!associatedRepository}
          onClick={() => void associate()}
        >
          Associate repository
        </ProjectsButton>
        <label className="text-small grid gap-1.5">
          New repository name
          <ProjectsInput
            value={newRepositoryName}
            onChange={(event) => setNewRepositoryName(event.target.value)}
            placeholder="owner/repository"
          />
        </label>
        <label className="text-small grid gap-1.5">
          Default branch
          <ProjectsInput
            value={defaultBranch}
            onChange={(event) => setDefaultBranch(event.target.value)}
          />
        </label>
        <ProjectsButton
          disabled={!newRepositoryName.trim() || !defaultBranch.trim()}
          variant="secondary"
          onClick={() => void registerRepository()}
        >
          Register repository
        </ProjectsButton>
        <p className="text-fg-muted text-sm">
          This registers an existing repository in Projects. It does not create
          a GitHub repository.
        </p>
      </fieldset>
      <fieldset
        disabled={!canEdit || busy}
        className="border-line flex flex-col gap-4 rounded-[14px] border p-4"
      >
        <legend>Publication policy and mappings</legend>
        <label className="text-small grid gap-1.5">
          Publication policy
          <ProjectsNativeSelect
            value={policy}
            onChange={(event) => {
              const parsed =
                githubConfigInputSchema.shape.publicationPolicy.safeParse(
                  event.target.value
                )
              if (parsed.success) setPolicy(parsed.data)
            }}
          >
            <option value="disabled">Disabled</option>
            <option value="manual">Manual</option>
            <option value="suggest">Suggest</option>
          </ProjectsNativeSelect>
        </label>
        <p className="text-fg-muted text-sm">
          Manual and Suggest require an explicit Publish action. Automatic
          publication is reserved for a later rollout.
        </p>
        <label className="text-small grid gap-1.5">
          Primary repository
          <ProjectsNativeSelect
            value={primary}
            onChange={(event) => setPrimary(event.target.value)}
          >
            <option value="">Require selection when ambiguous</option>
            {repositories.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </ProjectsNativeSelect>
        </label>
        <label className="text-small flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            className="size-5"
            checked={allowMerge}
            onChange={(event) => setAllowMerge(event.target.checked)}
          />
          Allow merging pull requests from Projects (primary repository)
        </label>
        <label className="text-small flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            className="size-5"
            checked={requireVerification}
            onChange={(event) => setRequireVerification(event.target.checked)}
          />
          Require verification in 876 before merge
        </label>
        {workItemTypes.map((item) => (
          <label className="text-small grid gap-1.5" key={item.key}>
            {item.name}
            <ProjectsNativeSelect
              value={mappings[item.key] ?? ''}
              onChange={(event) => {
                const value = event.target.value
                const next = { ...mappings }
                if (value === 'Bug' || value === 'Feature' || value === 'Task')
                  next[item.key] = value
                else delete next[item.key]
                setMappings(next)
              }}
            >
              <option value="">Require explicit formal type</option>
              <option>Bug</option>
              <option>Feature</option>
              <option>Task</option>
            </ProjectsNativeSelect>
          </label>
        ))}
        <label className="text-small grid gap-1.5">
          Public label mappings
          <ProjectsTextarea
            value={labels}
            onChange={(event) => setLabels(event.target.value)}
            placeholder="projects = area:projects"
          />
        </label>
        <p className="text-fg-muted text-sm">
          One Internal label = GitHub label per line. Only these labels are
          exposed.
        </p>
        <div>
          <ProjectsButton onClick={() => void save()}>
            Save settings
          </ProjectsButton>
        </div>
      </fieldset>
      <fieldset
        disabled={!canEdit || busy}
        className="border-line flex flex-col gap-4 rounded-[14px] border p-4"
      >
        <legend>Connect an authorized repository</legend>
        <p>
          Install the workspace GitHub App on the repository, then register its
          installation and repository IDs. No personal token is required.
        </p>
        {!repositories.length && (
          <p>
            Associate a repository with this project in repository settings
            first.
          </p>
        )}
        <label className="text-small grid gap-1.5">
          Projects repository
          <ProjectsNativeSelect
            value={repository}
            onChange={(event) => setRepository(event.target.value)}
          >
            <option value="">Select repository</option>
            {repositories.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </ProjectsNativeSelect>
        </label>
        <label className="text-small grid gap-1.5">
          GitHub installation ID
          <ProjectsInput
            inputMode="numeric"
            value={installation}
            onChange={(event) => setInstallation(event.target.value)}
          />
        </label>
        <label className="text-small grid gap-1.5">
          GitHub repository ID
          <ProjectsInput
            inputMode="numeric"
            value={remoteId}
            onChange={(event) => setRemoteId(event.target.value)}
          />
        </label>
        <ProjectsButton
          disabled={
            !repository ||
            !/^\d+$/.test(installation) ||
            !/^\d+$/.test(remoteId)
          }
          onClick={() => void connect()}
        >
          Connect repository
        </ProjectsButton>
      </fieldset>
    </div>
  )
}
