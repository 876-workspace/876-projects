/**
 * Where the bytes of a stored file live. Metadata, ownership, upload policy and
 * error mapping are shared by every storage provider (`storage-client.ts`);
 * only these byte operations and URL signing differ between disk and S3.
 *
 * Callers never see object keys: a file is addressed by its server-generated
 * `file_…` id and each store derives its own location from it.
 */
export interface ByteStore {
  /** Throws when the store is not configured, before an upload session is created. */
  assertReady(id: string): void
  /** URL the browser PUTs the bytes to, valid until `expires` (unix seconds). */
  uploadUrl(
    id: string,
    upload: { expires: number; contentType: string; sizeBytes: number }
  ): Promise<string> | string
  /** URL the browser GETs the bytes from, valid until `expires` (unix seconds). */
  readUrl(id: string, expires: number): Promise<string> | string
  /** Size (and content type when the store records it) of the stored bytes, or null when absent. */
  stat(id: string): Promise<{ size: number; contentType?: string } | null>
  /** Removes the bytes. Optional: disk keeps them and relies on the soft-deleted record. */
  remove?(id: string): Promise<void>
}
