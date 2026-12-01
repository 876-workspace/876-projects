import { isLocalIdentity } from '@/lib/configuration'
import { PageTitle } from '@/design-system/layout/page'
import { buttonVariants } from '@/design-system/primitives/button'
import Link from 'next/link'

export default function NoAccessPage() {
  const accountUrl = isLocalIdentity()
    ? undefined
    : process.env.NEXT_PUBLIC_APP_URL
  return (
    <main className="mx-auto flex min-h-screen max-w-xl items-center px-4 py-10">
      <div className="border-line bg-raised flex w-full flex-col gap-4 rounded-[18px] border p-6 text-center">
        <PageTitle>Projects access unavailable</PageTitle>
        <p className="text-fg-muted text-small">
          This organization does not currently allow this account to use 876
          Projects.
        </p>
        <div className="flex justify-center gap-2">
          <Link
            href={'/login'}
            className={buttonVariants({ variant: 'secondary' })}
          >
            Change account
          </Link>
          {accountUrl && (
            <Link href={accountUrl} className={buttonVariants()}>
              Go to my 876 account
            </Link>
          )}
        </div>
      </div>
    </main>
  )
}
