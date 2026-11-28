import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { isLocalIdentity } from '@/lib/configuration'

export default function NoAccessPage() {
  const accountUrl = isLocalIdentity()
    ? undefined
    : process.env.NEXT_PUBLIC_APP_URL
  return (
    <main className="mx-auto flex min-h-screen max-w-xl items-center px-4 py-10">
      <div className="border-line bg-surface flex w-full flex-col gap-4 rounded-[18px] border p-6 text-center">
        <h1 className="projects-page-title">Projects access unavailable</h1>
        <p className="text-fg-muted text-small">
          This organization does not currently allow this account to use 876
          Projects.
        </p>
        <div className="flex justify-center gap-2">
          <ProjectsButton variant="secondary" href="/login">
            Change account
          </ProjectsButton>
          {accountUrl && (
            <ProjectsButton href={accountUrl}>
              Go to my 876 account
            </ProjectsButton>
          )}
        </div>
      </div>
    </main>
  )
}
