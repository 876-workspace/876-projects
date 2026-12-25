'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { Project } from '@876/projects/contracts'
import {
  manualProjectIdentitySchema,
  PROJECT_LOGO_MAX_BYTES,
  projectLogoContentTypeSchema,
  projectTypeSchema,
  type ProjectIcon,
  type ProjectLogoUpload,
} from '@876/projects/project-identity'
import { ProjectMark } from '@/design-system/primitives/project-mark'
import { cn } from '../../../lib/utils.js'

import { client } from '@/lib/client'
import { useDraftGuard } from '@/design-system/adaptive/form/use-draft-guard'
import { useActionCommands } from '@/design-system/adaptive/actions/action-commands'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/design-system/overlays/dialog'
import { FormRow } from '@/design-system/forms/form-row'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Callout } from '@/design-system/data/callout'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'

const ICON_OPTIONS = [
  '',
  'layers',
  'app-window',
  'server',
  'package',
  'globe',
  'network',
  'book-open',
] as const

function typeLabel(type: string): string {
  const words = type.replaceAll('-', ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** The command the project record's Appearance action runs. */
export const PROJECT_APPEARANCE_COMMAND = 'project.appearance'

/**
 * The project's appearance dialog, opened by the record's Appearance action
 * (`project.appearance`). Appearance is an occasional setting, so it lives in
 * the record's overflow rather than as a standing panel above the page.
 */
export function ProjectAppearance({ project }: { project: Project }) {
  const [open, setOpen] = useState(false)
  useActionCommands({ [PROJECT_APPEARANCE_COMMAND]: () => setOpen(true) })
  return open ? (
    <ProjectAppearanceDialog project={project} onOpenChange={setOpen} />
  ) : null
}

function ProjectAppearanceDialog({
  project,
  onOpenChange,
}: {
  project: Project
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const mark = project.identity?.icon
  const currentLogo = mark?.kind === 'image' ? mark : null
  const currentFallback = currentLogo?.fallback ?? mark
  const initialType = project.identity?.projectType ?? 'other'
  const initialIcon =
    currentFallback?.kind === 'icon' ? currentFallback.key : ''
  const [type, setType] = useState(initialType)
  const [iconKey, setIconKey] = useState(initialIcon)
  const [logo, setLogo] = useState<ProjectLogoUpload | null>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const unsaved = useDraftGuard(
    type !== initialType || iconKey !== initialIcon || logo !== undefined
  )
  const close = () => unsaved.requestLeave(() => onOpenChange(false))

  async function save(action: 'save' | 'reset' | 'refresh') {
    setPending(true)
    setError(null)
    try {
      const parsed = manualProjectIdentitySchema.safeParse({
        projectType: type,
        iconKey: iconKey || null,
      })
      if (action === 'save' && !parsed.success) {
        setError('Choose a supported project type and icon.')
        return
      }
      const identity = action === 'save' && parsed.success ? parsed.data : null
      const saveIdentity =
        action === 'reset' ||
        logo === undefined ||
        type !== initialType ||
        iconKey !== initialIcon
      const result = await client.projects.update(
        project.id,
        action === 'refresh'
          ? { refreshIdentity: true }
          : {
              ...(saveIdentity ? { identity } : {}),
              ...(action === 'save' && logo !== undefined ? { logo } : {}),
            }
      )
      if (result.error) {
        setError(result.error.message)
        return
      }
      unsaved.markClean()
      onOpenChange(false)
      router.refresh()
    } finally {
      setPending(false)
    }
  }

  function chooseLogo(file: File) {
    const type = projectLogoContentTypeSchema.safeParse(file.type)
    if (!type.success) {
      setError('Choose a PNG, WebP or SVG image.')
      return
    }
    if (file.size === 0 || file.size > PROJECT_LOGO_MAX_BYTES) {
      setError('Choose a non-empty image up to 256 KB.')
      return
    }
    setError(null)
    setPending(true)
    const reader = new FileReader()
    reader.onload = () => {
      const base64 = String(reader.result).split(',')[1]
      if (base64) setLogo({ contentType: type.data, base64 })
      else setError('The selected image could not be read.')
    }
    reader.onerror = () => setError('The selected image could not be read.')
    reader.onloadend = () => setPending(false)
    reader.readAsDataURL(file)
  }

  const fallback: ProjectIcon = iconKey
    ? { kind: 'icon', key: iconKey }
    : { kind: 'initials' }
  const logoUrl = logo
    ? `data:${logo.contentType};base64,${logo.base64}`
    : logo === undefined
      ? currentLogo?.url
      : null
  const preview: ProjectIcon = logoUrl
    ? { kind: 'image', url: logoUrl, alt: project.name, fallback }
    : fallback

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : close())}>
      <DialogContent className="sm:max-w-[480px]">
        {unsaved.prompt}
        <DialogHeader
          icon={
            <ProjectMark
              name={project.name}
              identity={{ icon: preview }}
              className="size-10 rounded-full bg-transparent"
            />
          }
        >
          <DialogTitle>Project appearance</DialogTitle>
          <DialogDescription>
            The type and mark shown for {project.name} across lists and Home.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <FormRow label="Type" htmlFor="project-appearance-type">
            <NativeSelect
              id="project-appearance-type"
              value={type}
              disabled={pending}
              onChange={(event) =>
                setType(projectTypeSchema.parse(event.target.value))
              }
            >
              {projectTypeSchema.options.map((option) => (
                <option key={option} value={option}>
                  {typeLabel(option)}
                </option>
              ))}
            </NativeSelect>
          </FormRow>
          <FormRow label="Image logo" htmlFor="project-appearance-logo">
            <div className="flex flex-wrap items-center gap-2">
              <input
                id="project-appearance-logo"
                type="file"
                accept={projectLogoContentTypeSchema.options.join(',')}
                disabled={pending}
                aria-describedby="project-logo-formats"
                className="text-sm"
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0]
                  if (file) chooseLogo(file)
                  event.currentTarget.value = ''
                }}
              />
              {logoUrl && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => {
                    setError(null)
                    setLogo(null)
                  }}
                >
                  Remove logo
                </Button>
              )}
            </div>
            <p id="project-logo-formats" className="text-fg-muted text-xs">
              PNG, WebP or SVG up to 256 KB.
            </p>
          </FormRow>
          <FormRow label="Mark">
            <div
              role="radiogroup"
              aria-label="Project mark"
              className="flex flex-wrap gap-2"
            >
              {ICON_OPTIONS.map((option) => {
                const selected = iconKey === option
                return (
                  <button
                    key={option || 'initials'}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={option ? typeLabel(option) : 'Name initials'}
                    disabled={pending}
                    onClick={() => setIconKey(option)}
                    className={cn(
                      'focus-visible:outline-info rounded-control flex size-11 items-center justify-center border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2',
                      selected
                        ? 'border-fg bg-raised'
                        : 'border-line hover:border-line-strong bg-raised'
                    )}
                  >
                    <ProjectMark
                      name={project.name}
                      identity={
                        option ? { icon: { kind: 'icon', key: option } } : null
                      }
                      className="size-8 bg-transparent"
                    />
                  </button>
                )
              })}
            </div>
          </FormRow>
        </div>

        {error ? (
          <Callout tone="negative" role="alert" label="Appearance not saved">
            {error}
          </Callout>
        ) : null}

        <DialogFooter className="flex-wrap justify-between">
          <div className="flex gap-1">
            <ActionButton
              variant="ghost"
              size="sm"
              busy={pending}
              onClick={() => void save('reset')}
            >
              Use detected type and icon
            </ActionButton>
            <ActionButton
              variant="ghost"
              size="sm"
              busy={pending}
              onClick={() => void save('refresh')}
            >
              Re-run detection
            </ActionButton>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" disabled={pending} onClick={close}>
              Cancel
            </Button>
            <ActionButton busy={pending} onClick={() => void save('save')}>
              Save appearance
            </ActionButton>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
