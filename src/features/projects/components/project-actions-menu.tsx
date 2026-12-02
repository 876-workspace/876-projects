'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { Project } from '@876/projects/contracts'
import {
  manualProjectIdentitySchema,
  projectTypeSchema,
} from '@876/projects/project-identity'
import { ProjectMark } from '@/features/projects/project-mark'
import { MoreHorizontalIcon } from '@/components/ui/icons'
import { cn } from '../../../lib/utils.js'

import { client } from '@/lib/client'
import { buttonVariants } from '@/design-system/primitives/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/design-system/overlays/dropdown-menu'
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

/**
 * The project's "…" menu. Appearance lives here, in a dialog, rather than
 * as a standing panel above the page: it is an occasional setting, not
 * page content.
 */
export function ProjectActionsMenu({ project }: { project: Project }) {
  const encodedId = encodeURIComponent(project.id)
  const [appearanceOpen, setAppearanceOpen] = useState(false)

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="More project actions"
          className={buttonVariants({ variant: 'outline', size: 'icon' })}
        >
          <MoreHorizontalIcon aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setAppearanceOpen(true)}>
            Appearance…
          </DropdownMenuItem>
          <DropdownMenuItem
            render={<Link href={`/projects/${encodedId}/save-as-template`} />}
          >
            Save as template
          </DropdownMenuItem>
          <DropdownMenuItem
            render={<Link href={`/projects/${encodedId}/clone`} />}
          >
            Clone
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ProjectAppearanceDialog
        project={project}
        open={appearanceOpen}
        onOpenChange={setAppearanceOpen}
      />
    </>
  )
}

function ProjectAppearanceDialog({
  project,
  open,
  onOpenChange,
}: {
  project: Project
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [type, setType] = useState(project.identity?.projectType ?? 'other')
  const [iconKey, setIconKey] = useState(
    project.identity?.icon.kind === 'icon' ? project.identity.icon.key : ''
  )
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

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
      const result = await client.projects.update(
        project.id,
        action === 'refresh' ? { refreshIdentity: true } : { identity }
      )
      if (result.error) {
        setError(result.error.message)
        return
      }
      onOpenChange(false)
      router.refresh()
    } finally {
      setPending(false)
    }
  }

  const preview =
    iconKey === ''
      ? null
      : { ...(project.identity ?? {}), icon: { kind: 'icon', key: iconKey } }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader
          icon={
            <ProjectMark
              name={project.name}
              identity={preview as Project['identity']}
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
                        (option
                          ? {
                              ...(project.identity ?? {}),
                              icon: { kind: 'icon', key: option },
                            }
                          : null) as Project['identity']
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
            <Button
              variant="ghost"
              size="sm"
              disabled={pending}
              onClick={() => void save('reset')}
            >
              Use automatic
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={pending}
              onClick={() => void save('refresh')}
            >
              Re-run detection
            </Button>
          </div>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button disabled={pending} onClick={() => void save('save')}>
              Save appearance
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
