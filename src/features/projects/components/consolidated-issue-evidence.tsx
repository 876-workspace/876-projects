import Link from 'next/link'
import { projects } from '@/lib/clients/projects'
import { storage } from '@/lib/clients/storage'
import { attachmentCaller } from '@/lib/attachments'
import { issueStorageFiles } from '@/lib/attachments/duplicate-evidence'
import { requestDetailHref } from '@/features/customers/data/hrefs'

export async function ConsolidatedIssueEvidence({
  orgId,
  userId,
  issueId,
}: {
  orgId: string
  userId: string
  issueId: string
}) {
  const result = await projects.issues.consolidatedEvidence(orgId, issueId)
  if (!result.data?.length) return null
  const actor = { orgId, userId }
  const fileRows = result.data.filter((item) => item.kind === 'storage-file')
  const lookup = new Map<string, Set<string> | null>()
  const ids = new Set(fileRows.map((item) => item.sourceIssueId))
  if (fileRows.length) ids.add(issueId)
  await Promise.all(
    [...ids].map(async (id) => {
      lookup.set(id, await issueStorageFiles(actor, id))
    })
  )

  const rows = await Promise.all(
    result.data.map(async (entry) => {
      if (entry.kind === 'storage-file') {
        if (
          !lookup.get(entry.sourceIssueId)?.has(entry.referenceId) ||
          !lookup.get(issueId) ||
          lookup.get(issueId)?.has(entry.referenceId)
        )
          return null
        const caller = attachmentCaller(actor)
        const [file, url] = await Promise.all([
          storage.files.retrieve(entry.referenceId, caller),
          storage.files.createReadUrl(entry.referenceId, caller),
        ])
        return file.data && !file.error && url.data && !url.error
          ? { ...entry, name: file.data.original_name, url: url.data.url }
          : null
      }
      if (entry.kind === 'customer-request')
        return { ...entry, url: requestDetailHref(entry.referenceId) }
      return entry
    })
  )
  const visible = rows.filter((item) => item !== null)
  if (!visible.length) return null
  return (
    <section aria-label="Evidence from duplicate Issues" className="space-y-2">
      <h2 className="text-heading font-medium">
        Evidence from duplicate Issues
      </h2>
      <p className="text-fg-muted text-small">
        These references stay on the original Issue. Files and customer records
        are not copied.
      </p>
      <ul className="divide-line divide-y">
        {visible.map((item) => (
          <li
            key={`${item.kind}:${item.referenceId}`}
            className="text-small flex flex-wrap items-center justify-between gap-2 py-2"
          >
            {item.url ? (
              <Link href={item.url} className="underline">
                {item.name}
              </Link>
            ) : (
              <span>{item.name}</span>
            )}
            <Link
              href={`/issues/${encodeURIComponent(item.sourceIssueId)}`}
              className="text-fg-muted underline"
            >
              From {item.sourceIdentifier}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
