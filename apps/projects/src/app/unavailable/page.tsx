export default function UnavailablePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl items-center px-4 py-10">
      <div className="border-line bg-surface flex w-full flex-col gap-3 rounded-[18px] border p-6 text-center">
        <h1 className="projects-page-title">
          876 Projects is temporarily unavailable
        </h1>
        <p className="text-fg-muted text-[12.5px]">
          We could not verify your organization right now. Please try again
          shortly.
        </p>
      </div>
    </main>
  )
}
