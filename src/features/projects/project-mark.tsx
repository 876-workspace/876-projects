import {
  projectInitials,
  type ProjectIdentity,
} from '@876/projects/project-identity'
import {
  LayoutGrid,
  AppWindow,
  Database,
  Folder,
  Globe,
  Link2,
  ClipboardList,
} from '@/components/ui/icons'

const icons = {
  layers: LayoutGrid,
  'app-window': AppWindow,
  server: Database,
  package: Folder,
  globe: Globe,
  network: Link2,
  'book-open': ClipboardList,
}

export function ProjectMark({
  name,
  identity,
  className = '',
}: {
  name: string
  identity?: ProjectIdentity | null
  className?: string
}) {
  const icon = identity?.icon
  const Icon =
    icon?.kind === 'icon' && Object.hasOwn(icons, icon.key)
      ? icons[icon.key as keyof typeof icons]
      : null
  return (
    <span
      aria-label={name}
      role="img"
      className={`bg-surface-2 text-fg-muted inline-flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg text-xs font-semibold ${className}`}
    >
      {Icon ? (
        <Icon aria-hidden className="size-5" />
      ) : (
        <span aria-hidden>{projectInitials(name)}</span>
      )}
    </span>
  )
}
