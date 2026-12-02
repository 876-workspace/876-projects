import { PageTitle } from '@/design-system/layout/page'

export default function UnavailablePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl items-center px-4 py-10">
      <div className="border-line bg-raised flex w-full flex-col gap-3 rounded-[18px] border p-6 text-center">
        <PageTitle>876 Projects is temporarily unavailable</PageTitle>
        <p className="text-fg-muted text-small">
          We could not verify your organization right now. Please try again
          shortly.
        </p>
      </div>
    </main>
  )
}
