import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  create: vi.fn(),
  complete: vi.fn(),
  link: vi.fn(),
  safe: vi.fn(),
}))
vi.mock('../../../providers/index.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../providers/index.js')>()),
  providers: {
    storage: {
      createClient: () => ({
        uploads: { create: h.create, complete: h.complete },
        resourceLinks: { create: h.link },
      }),
    },
  },
}))
vi.mock('../../../platform/ssrf.js', () => ({ assertSafeWebhookUrl: h.safe }))

const { copyLinearAttachment, LINEAR_ATTACHMENT_MAX_BYTES } = await import('../linear-attachments.js')

const attachment = { id: 'a1', title: 'Spec', url: 'https://files.example.com/spec.png' }
const input = (fetchImpl: typeof fetch, over: Record<string, unknown> = {}) => ({
  organizationId: 'org_1',
  issueId: 'iss_1',
  attachment,
  fetchImpl,
  ...over,
})
const png = (body = 'bytes', headers: Record<string, string> = {}) =>
  new Response(body, { status: 200, headers: { 'content-type': 'image/png', ...headers } })

beforeEach(() => {
  vi.clearAllMocks()
  h.safe.mockResolvedValue({ ok: true, hostname: 'files.example.com' })
  h.create.mockResolvedValue({
    error: null,
    data: { id: 'upl_1', upload_url: 'https://r2.example.com/put', upload_body: 'raw', method: 'PUT', headers: { 'x-h': '1' } },
  })
  h.complete.mockResolvedValue({ error: null, data: { id: 'file_1', status: 'ready', owner_id: 'org_1' } })
  h.link.mockResolvedValue({ error: null, data: { id: 'rl_1' } })
})

describe('copyLinearAttachment', () => {
  it('copies bytes through the upload session, completes it and links the file to the Issue', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(png('abc'))
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
    const result = await copyLinearAttachment(input(fetchImpl as never))
    expect(result).toEqual({ ok: true, fileId: 'file_1' })
    expect(h.create).toHaveBeenCalledWith(expect.objectContaining({
      route_key: 'projects.attachment', owner_type: 'organization', owner_id: 'org_1',
      source_app_id: '876-projects', content_type: 'image/png', size_bytes: 3, file_name: 'Spec',
    }))
    const [url, init] = fetchImpl.mock.calls[1]!
    expect(url).toBe('https://r2.example.com/put')
    expect(init).toMatchObject({ method: 'PUT', headers: { 'x-h': '1' } })
    expect(fetchImpl.mock.calls[0]![1]).toMatchObject({ redirect: 'error' })
    expect(h.link).toHaveBeenCalledWith(
      expect.objectContaining({ file_id: 'file_1', app_id: '876-projects', resource_type: 'issue', resource_id: 'iss_1', relation: 'attachment' }),
      expect.objectContaining({ actorOrgId: 'org_1' })
    )
  })

  it('refuses non-https URLs and hosts the SSRF guard blocks, without fetching', async () => {
    const fetchImpl = vi.fn()
    expect(await copyLinearAttachment(input(fetchImpl as never, { attachment: { ...attachment, url: 'http://files.example.com/a.png' } })))
      .toMatchObject({ ok: false })
    h.safe.mockResolvedValue({ ok: false, reason: 'blocked-address' })
    expect(await copyLinearAttachment(input(fetchImpl as never))).toEqual({ ok: false, reason: 'The attachment host is not allowed.' })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(h.create).not.toHaveBeenCalled()
  })

  it('refuses a content type Storage would not accept', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(png('x', { 'content-type': 'application/x-msdownload' }))
    const result = await copyLinearAttachment(input(fetchImpl as never))
    expect(result).toMatchObject({ ok: false })
    expect((result as { reason: string }).reason).toContain('not allowed')
    expect(h.create).not.toHaveBeenCalled()
  })

  it('refuses an attachment over the size limit, declared or streamed', async () => {
    const declared = vi.fn().mockResolvedValue(png('x', { 'content-length': String(LINEAR_ATTACHMENT_MAX_BYTES + 1) }))
    expect(await copyLinearAttachment(input(declared as never))).toEqual({ ok: false, reason: 'The attachment exceeds the size limit.' })
    const streamed = vi.fn().mockResolvedValue(png('x'.repeat(LINEAR_ATTACHMENT_MAX_BYTES + 1)))
    expect(await copyLinearAttachment(input(streamed as never))).toEqual({ ok: false, reason: 'The attachment exceeds the size limit.' })
    expect(h.create).not.toHaveBeenCalled()
  })

  it('reports download, Storage and verification failures instead of throwing', async () => {
    expect(await copyLinearAttachment(input(vi.fn().mockResolvedValue(new Response('no', { status: 404 })) as never)))
      .toEqual({ ok: false, reason: 'Download failed with status 404.' })
    expect(await copyLinearAttachment(input(vi.fn().mockRejectedValue(new Error('boom')) as never)))
      .toMatchObject({ ok: false })
    h.create.mockResolvedValueOnce({ error: { code: 'storage/file-too-large' }, data: null })
    expect(await copyLinearAttachment(input(vi.fn().mockResolvedValue(png()) as never)))
      .toEqual({ ok: false, reason: 'Storage refused the upload.' })
    h.complete.mockResolvedValueOnce({ error: null, data: { id: 'f', status: 'ready', owner_id: 'other_org' } })
    const put = vi.fn().mockResolvedValueOnce(png()).mockResolvedValueOnce(new Response(null, { status: 200 }))
    expect(await copyLinearAttachment(input(put as never)))
      .toEqual({ ok: false, reason: 'Storage could not verify the upload.' })
    expect(h.link).not.toHaveBeenCalled()
  })
})
