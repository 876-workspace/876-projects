export function PostFeedSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading posts"
      className="mx-auto w-full max-w-3xl animate-pulse"
    >
      {[0, 1, 2].map((id) => (
        <div key={id} className="border-line flex gap-3 border-b py-4">
          <div className="bg-muted size-9 rounded-full" />
          <div className="flex-1 space-y-3">
            <div className="bg-muted h-4 w-36 rounded" />
            <div className="bg-muted h-14 rounded" />
            <div className="bg-muted h-3 w-24 rounded" />
          </div>
        </div>
      ))}
    </div>
  )
}
