/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  // One mock stands in for the host's start and complete routes, in call
  // order, so a test queues the two responses the way a real upload sees them.
  request: vi.fn(),
  remove: vi.fn(),
  putDirectToStorage: vi.fn(),
}))

vi.mock('../lib/direct-upload.js', () => ({
  putDirectToStorage: mocks.putDirectToStorage,
}))

import { OrganizationLogoUpload } from './organization-logo-upload.js'

const oldLogoUrl = 'https://assets.876.test/logo-old.png'
const newLogoUrl = 'https://assets.876.test/logo-new.png'
const uploadSession = {
  object: 'upload_session',
  id: 'upl_123',
  file_id: 'file_new',
  upload_url: 'https://r2.example.test/signed',
  upload_body: 'raw',
  method: 'PUT',
  headers: {
    'Content-Type': 'image/png',
    'Content-Length': '4',
  },
  expires_at: 2_000_000_000,
}

function renderUpload(
  overrides: Partial<React.ComponentProps<typeof OrganizationLogoUpload>> = {}
) {
  return render(
    <OrganizationLogoUpload
      orgName="Island Logistics"
      logoUrl={oldLogoUrl}
      start={(file) => mocks.request('start', file)}
      complete={(sessionId) => mocks.request('complete', sessionId)}
      onChange={mocks.refresh}
      {...overrides}
    />
  )
}

function pngFile(name = 'logo.png', bytes: BlobPart = 'logo') {
  return new File([bytes], name, { type: 'image/png' })
}

describe('OrganizationLogoUpload', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('client-side validation', () => {
    it('rejects a bad MIME type before starting an upload', async () => {
      renderUpload()

      const file = new File(['<svg />'], 'logo.svg', {
        type: 'image/svg+xml',
      })
      fireEvent.change(screen.getByLabelText('Organization logo'), {
        target: { files: [file] },
      })

      expect(
        await screen.findByText('Choose a PNG, JPEG, or WebP image.')
      ).toBeVisible()
      expect(mocks.request).not.toHaveBeenCalled()
    })

    it('rejects an oversized file before starting an upload', async () => {
      const user = userEvent.setup()
      renderUpload()

      const file = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'logo.png', {
        type: 'image/png',
      })
      await user.upload(screen.getByLabelText('Organization logo'), file)

      expect(
        await screen.findByText('Choose an image no larger than 5 MiB.')
      ).toBeVisible()
      expect(mocks.request).not.toHaveBeenCalled()
    })

    it('rejects an empty file before starting an upload', async () => {
      renderUpload()

      const file = new File([], 'logo.png', { type: 'image/png' })
      fireEvent.change(screen.getByLabelText('Organization logo'), {
        target: { files: [file] },
      })

      expect(await screen.findByText('Choose a non-empty image.')).toBeVisible()
      expect(mocks.request).not.toHaveBeenCalled()
    })

    it.each([
      ['image/jpeg', 'logo.jpg'],
      ['image/webp', 'logo.webp'],
      ['image/png', 'logo.png'],
    ] as const)('accepts %s for upload start', async (type, name) => {
      mocks.request.mockResolvedValueOnce({
        data: uploadSession,
        error: null,
      })
      mocks.putDirectToStorage.mockResolvedValue({
        ok: false,
        status: 500,
        body: '',
      })
      renderUpload()

      const file = new File(['logo'], name, { type })
      fireEvent.change(screen.getByLabelText('Organization logo'), {
        target: { files: [file] },
      })

      await waitFor(() => expect(mocks.request).toHaveBeenCalledTimes(1))
      expect(mocks.request).toHaveBeenCalledWith('start', {
        fileName: name,
        contentType: type,
        sizeBytes: file.size,
      })
    })
  })

  describe('availability', () => {
    it('renders the existing logo but disables replacement when unavailable', () => {
      const { container } = renderUpload({ disabled: true })

      expect(screen.getByRole('button', { name: 'Replace' })).toBeDisabled()
      expect(screen.getByLabelText('Organization logo')).toBeDisabled()
      expect(container.querySelector('img')).toHaveAttribute('src', oldLogoUrl)
    })

    it('labels the action Upload when there is no existing logo', () => {
      renderUpload({ logoUrl: null })

      expect(screen.getByRole('button', { name: 'Upload' })).toBeEnabled()
      expect(screen.queryByRole('button', { name: 'Replace' })).toBeNull()
    })

    it('does not start an upload when disabled even if a file is selected', async () => {
      renderUpload({ disabled: true })

      fireEvent.change(screen.getByLabelText('Organization logo'), {
        target: { files: [pngFile()] },
      })

      await waitFor(() => expect(mocks.request).not.toHaveBeenCalled())
    })
  })

  describe('upload lifecycle', () => {
    it('keeps the existing logo when the R2 upload fails', async () => {
      mocks.request.mockResolvedValueOnce({
        data: uploadSession,
        error: null,
      })
      mocks.putDirectToStorage.mockResolvedValue({
        ok: false,
        status: 500,
        body: '',
      })
      const { container } = renderUpload()

      fireEvent.change(screen.getByLabelText('Organization logo'), {
        target: { files: [pngFile()] },
      })

      expect(
        await screen.findByText(
          'The image could not be uploaded (HTTP 500). Please try again.'
        )
      ).toBeVisible()
      expect(container.querySelector('img')).toHaveAttribute('src', oldLogoUrl)
      expect(mocks.request).toHaveBeenCalledTimes(1)
      expect(mocks.refresh).not.toHaveBeenCalled()
    })

    it('keeps the existing logo when the R2 fetch throws a network error', async () => {
      mocks.request.mockResolvedValueOnce({
        data: uploadSession,
        error: null,
      })
      mocks.putDirectToStorage.mockRejectedValue(
        new TypeError('Failed to fetch')
      )
      const { container } = renderUpload()

      fireEvent.change(screen.getByLabelText('Organization logo'), {
        target: { files: [pngFile()] },
      })

      expect(
        await screen.findByText(
          'The image could not be uploaded — the storage service is unreachable. Check your connection and try again.'
        )
      ).toBeVisible()
      expect(container.querySelector('img')).toHaveAttribute('src', oldLogoUrl)
      expect(mocks.refresh).not.toHaveBeenCalled()
    })

    it.each([
      {
        name: 'names a misconfigured provider on a signature rejection',
        status: 400,
        body: '<?xml version="1.0" encoding="UTF-8"?><Error><Code>InvalidArgument</Code><Message>Credential access key has length 0, should be 32</Message></Error>',
        expected:
          'The storage service rejected the upload (InvalidArgument). This is a server configuration problem, not a problem with your image.',
      },
      {
        name: 'reports an expired link on a denied upload',
        status: 403,
        body: '<Error><Code>AccessDenied</Code></Error>',
        expected: 'The upload link has expired. Try again.',
      },
      {
        name: 'reports a size rejection from the provider',
        status: 413,
        body: '<Error><Code>EntityTooLarge</Code></Error>',
        expected: 'The image is larger than the storage service accepts.',
      },
      {
        name: 'falls back to the status when the body carries no code',
        status: 400,
        body: '',
        expected:
          'The storage service rejected the upload (HTTP 400). This is a server configuration problem, not a problem with your image.',
      },
    ])('$name', async ({ status, body, expected }) => {
      mocks.request.mockResolvedValueOnce({
        data: uploadSession,
        error: null,
      })
      mocks.putDirectToStorage.mockResolvedValue({
        ok: false,
        status,
        body,
      })
      const { container } = renderUpload()

      fireEvent.change(screen.getByLabelText('Organization logo'), {
        target: { files: [pngFile()] },
      })

      expect(await screen.findByText(expected)).toBeVisible()
      expect(container.querySelector('img')).toHaveAttribute('src', oldLogoUrl)
      expect(mocks.request).toHaveBeenCalledTimes(1)
      expect(mocks.refresh).not.toHaveBeenCalled()
    })

    it('keeps the existing logo when start fails', async () => {
      mocks.request.mockResolvedValueOnce({
        data: null,
        error: {
          code: 'storage/forbidden',
          message: 'Organization logo uploads are not enabled.',
        },
      })
      const { container } = renderUpload()

      fireEvent.change(screen.getByLabelText('Organization logo'), {
        target: { files: [pngFile()] },
      })

      expect(
        await screen.findByText('Organization logo uploads are not enabled.')
      ).toBeVisible()
      expect(container.querySelector('img')).toHaveAttribute('src', oldLogoUrl)
      expect(mocks.refresh).not.toHaveBeenCalled()
      expect(mocks.putDirectToStorage).not.toHaveBeenCalled()
      expect(mocks.request).toHaveBeenCalledTimes(1)
    })

    it('keeps the existing logo when complete fails after a successful R2 PUT', async () => {
      mocks.request
        .mockResolvedValueOnce({ data: uploadSession, error: null })
        .mockResolvedValueOnce({
          data: null,
          error: {
            code: 'storage/upload-verification-failed',
            message:
              'The uploaded file could not be verified. Please try again.',
          },
        })
      mocks.putDirectToStorage.mockResolvedValue({
        ok: true,
        status: 200,
        body: '',
      })
      const { container } = renderUpload()

      fireEvent.change(screen.getByLabelText('Organization logo'), {
        target: { files: [pngFile()] },
      })

      expect(
        await screen.findByText(
          'The uploaded file could not be verified. Please try again.'
        )
      ).toBeVisible()
      expect(container.querySelector('img')).toHaveAttribute('src', oldLogoUrl)
      expect(mocks.request).toHaveBeenCalledTimes(2)
      expect(mocks.refresh).not.toHaveBeenCalled()
    })

    it('replaces the rendered logo only after successful completion', async () => {
      const user = userEvent.setup()
      mocks.request
        .mockResolvedValueOnce({ data: uploadSession, error: null })
        .mockResolvedValueOnce({
          data: {
            object: 'file',
            id: 'file_new',
            status: 'ready',
            url: newLogoUrl,
          },
          error: null,
        })
      mocks.putDirectToStorage.mockResolvedValue({
        ok: true,
        status: 200,
        body: '',
      })
      const { container } = renderUpload()

      const file = pngFile()
      await user.upload(screen.getByLabelText('Organization logo'), file)

      await waitFor(() =>
        expect(container.querySelector('img')).toHaveAttribute(
          'src',
          newLogoUrl
        )
      )
      expect(mocks.putDirectToStorage).toHaveBeenCalledWith({
        url: uploadSession.upload_url,
        body: uploadSession.upload_body,
        method: 'PUT',
        headers: uploadSession.headers,
        file,
        onProgress: expect.any(Function),
      })
      expect(mocks.request).toHaveBeenNthCalledWith(2, 'complete', 'upl_123')
      expect(mocks.refresh).toHaveBeenCalledTimes(1)
    })

    it('shows progress labels while the upload is in flight', async () => {
      let resolveStart!: (value: unknown) => void
      mocks.request.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveStart = resolve
          })
      )
      // Fail the R2 step so the test can finish cleanly after start resolves
      mocks.putDirectToStorage.mockResolvedValue({
        ok: false,
        status: 500,
        body: '',
      })
      renderUpload()

      fireEvent.change(screen.getByLabelText('Organization logo'), {
        target: { files: [pngFile()] },
      })

      expect(await screen.findByText('Preparing…')).toBeVisible()
      expect(screen.getByRole('progressbar')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Replace' })).toBeDisabled()

      resolveStart({ data: uploadSession, error: null })

      await screen.findByText(
        'The image could not be uploaded (HTTP 500). Please try again.'
      )
    })

    it('uploads a dropped file through the same start → R2 → complete path', async () => {
      mocks.request
        .mockResolvedValueOnce({ data: uploadSession, error: null })
        .mockResolvedValueOnce({
          data: {
            object: 'file',
            id: 'file_new',
            status: 'ready',
            url: newLogoUrl,
          },
          error: null,
        })
      mocks.putDirectToStorage.mockResolvedValue({
        ok: true,
        status: 200,
        body: '',
      })
      const { container } = renderUpload()

      const file = pngFile()
      const dropTarget =
        screen.getByLabelText('Organization logo').parentElement
      expect(dropTarget).not.toBeNull()

      fireEvent.drop(dropTarget as HTMLElement, {
        dataTransfer: { files: [file] },
      })

      await waitFor(() =>
        expect(container.querySelector('img')).toHaveAttribute(
          'src',
          newLogoUrl
        )
      )
      expect(mocks.putDirectToStorage).toHaveBeenCalledTimes(1)
      expect(mocks.refresh).toHaveBeenCalledTimes(1)
    })
  })

  describe('remove', () => {
    it('offers Remove only when the host supports it and a logo exists', () => {
      renderUpload()

      expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull()
    })

    it('hides Remove when there is no logo', () => {
      renderUpload({ logoUrl: null, remove: mocks.remove })

      expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull()
    })

    it('clears the rendered logo after the host removes it', async () => {
      const user = userEvent.setup()
      mocks.remove.mockResolvedValue({ data: { removed: true }, error: null })
      const { container } = renderUpload({ remove: mocks.remove })

      await user.click(screen.getByRole('button', { name: 'Remove' }))

      await waitFor(() => expect(container.querySelector('img')).toBeNull())
      expect(mocks.remove).toHaveBeenCalledTimes(1)
      expect(mocks.refresh).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('button', { name: 'Upload' })).toBeEnabled()
    })

    it('keeps the logo and shows the error when removal fails', async () => {
      const user = userEvent.setup()
      mocks.remove.mockResolvedValue({
        data: null,
        error: { message: 'The logo could not be removed. Try again.' },
      })
      const { container } = renderUpload({ remove: mocks.remove })

      await user.click(screen.getByRole('button', { name: 'Remove' }))

      expect(
        await screen.findByText('The logo could not be removed. Try again.')
      ).toBeVisible()
      expect(container.querySelector('img')).toHaveAttribute('src', oldLogoUrl)
      expect(mocks.refresh).not.toHaveBeenCalled()
    })

    it('disables Remove when the control is unavailable', () => {
      renderUpload({ remove: mocks.remove, disabled: true })

      expect(screen.getByRole('button', { name: 'Remove' })).toBeDisabled()
    })
  })
})
