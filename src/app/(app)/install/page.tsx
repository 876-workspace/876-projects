import type { Metadata } from 'next'

import { InstallGuide } from './_components/install-guide.js'

export const metadata: Metadata = { title: 'Install' }

export default function InstallPage() {
  return (
    <div className="projects-page mx-auto w-full max-w-3xl">
      <h1 className="projects-page-title mb-6">Install</h1>
      <InstallGuide />
    </div>
  )
}
