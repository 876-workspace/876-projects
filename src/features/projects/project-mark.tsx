'use client'

import { useState } from 'react'
import {
  projectInitials,
  type ProjectIcon,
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
  identity?: { icon: ProjectIcon } | null
  className?: string
}) {
  const mark = identity?.icon
  const image = mark?.kind === 'image' ? mark : null
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const icon = image?.fallback ?? mark
  const Icon =
    icon?.kind === 'icon' && Object.hasOwn(icons, icon.key)
      ? icons[icon.key as keyof typeof icons]
      : null
  return (
    <span
      aria-label={name}
      role="img"
      className={`bg-filled text-fg-muted inline-flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg text-xs font-semibold ${className}`}
    >
      {image && image.url !== failedUrl ? (
        // The authorized same-origin endpoint serves the original icon bytes.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={image.url}
          src={image.url}
          alt={name}
          className="size-full object-cover"
          onError={() => setFailedUrl(image.url)}
        />
      ) : Icon ? (
        <Icon aria-hidden className="size-5" />
      ) : (
        <span aria-hidden>{projectInitials(name)}</span>
      )}
    </span>
  )
}
