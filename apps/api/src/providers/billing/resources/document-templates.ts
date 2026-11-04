import { FileRequest, Request } from '../request.js'
import {
  createdDocumentShareLinkSchema,
  documentShareLinkListSchema,
  documentShareLinkSchema,
} from '@876/projects/shared/billing/types/document-share-link.schema'
import type { Runtime } from '../runtime.js'
import {
  deletedDocumentTemplateSchema,
  documentTemplateListSchema,
  documentTemplateSchema,
  resolvedDocumentTemplateSchema,
  documentTemplateVersionSchema,
  documentTemplateVersionListSchema,
  documentTemplateSelectionSchema,
  documentSnapshotSchema,
  documentPresentationSchema,
  documentSnapshotListSchema,
} from '../schemas.js'
import type {
  DeletedDocumentTemplate,
  DocumentTemplate,
  DocumentTemplateCloneParams,
  DocumentTemplateCreateParams,
  DocumentTemplateList,
  DocumentTemplateListParams,
  DocumentTemplateUpdateParams,
  RequestOptions,
  ResolvedDocumentTemplate,
  DocumentTemplateVersion,
  ResolvedDocumentTemplateParams,
} from '@876/projects/shared/billing/types/index'

const collectionPath = '/api/v1/document-templates'
function resourcePath(templateId: string) {
  return `${collectionPath}/${encodeURIComponent(templateId)}`
}

export function createDocumentTemplatesResource(runtime: Runtime) {
  return {
    list(params: DocumentTemplateListParams = {}, options?: RequestOptions) {
      return Request<DocumentTemplateList>(
        runtime,
        {
          method: 'GET',
          path: collectionPath,
          query: params,
          signal: options?.signal,
        },
        documentTemplateListSchema
      )
    },
    create(params: DocumentTemplateCreateParams, options?: RequestOptions) {
      return Request<DocumentTemplate>(
        runtime,
        {
          method: 'POST',
          path: collectionPath,
          body: params,
          signal: options?.signal,
        },
        documentTemplateSchema
      )
    },
    retrieve(templateId: string, options?: RequestOptions) {
      return Request<DocumentTemplate>(
        runtime,
        {
          method: 'GET',
          path: resourcePath(templateId),
          signal: options?.signal,
        },
        documentTemplateSchema
      )
    },
    update(
      templateId: string,
      params: DocumentTemplateUpdateParams,
      options?: RequestOptions
    ) {
      return Request<DocumentTemplate>(
        runtime,
        {
          method: 'PATCH',
          path: resourcePath(templateId),
          body: params,
          signal: options?.signal,
        },
        documentTemplateSchema
      )
    },
    delete(templateId: string, options?: RequestOptions) {
      return Request<DeletedDocumentTemplate>(
        runtime,
        {
          method: 'DELETE',
          path: resourcePath(templateId),
          signal: options?.signal,
        },
        deletedDocumentTemplateSchema
      )
    },
    clone(
      templateId: string,
      params: DocumentTemplateCloneParams = {},
      options?: RequestOptions
    ) {
      return Request<DocumentTemplate>(
        runtime,
        {
          method: 'POST',
          path: `${resourcePath(templateId)}/clone`,
          body: params,
          signal: options?.signal,
        },
        documentTemplateSchema
      )
    },
    setStatus(
      templateId: string,
      status: DocumentTemplate['status'],
      options?: RequestOptions
    ) {
      return Request<DocumentTemplate>(
        runtime,
        {
          method: 'PATCH',
          path: resourcePath(templateId),
          body: { status },
          signal: options?.signal,
        },
        documentTemplateSchema
      )
    },
    setDefault(templateId: string, options?: RequestOptions) {
      return Request<DocumentTemplate>(
        runtime,
        {
          method: 'POST',
          path: `${resourcePath(templateId)}/set-default`,
          body: {},
          signal: options?.signal,
        },
        documentTemplateSchema
      )
    },
    resolve(
      documentType: DocumentTemplate['documentType'],
      templateId?: string,
      options?: RequestOptions,
      target?: Pick<ResolvedDocumentTemplateParams, 'resourceId' | 'customerId'>
    ) {
      return Request<ResolvedDocumentTemplate>(
        runtime,
        {
          method: 'GET',
          path: `${collectionPath}/resolved`,
          query: {
            documentType,
            ...(templateId ? { templateId } : {}),
            ...target,
          },
          signal: options?.signal,
        },
        resolvedDocumentTemplateSchema
      )
    },
    versions: {
      list(templateId: string, options?: RequestOptions) {
        return Request(
          runtime,
          {
            method: 'GET',
            path: `${resourcePath(templateId)}/versions`,
            signal: options?.signal,
          },
          documentTemplateVersionListSchema
        )
      },
      retrieve(
        templateId: string,
        versionId: string,
        options?: RequestOptions
      ) {
        return Request<DocumentTemplateVersion>(
          runtime,
          {
            method: 'GET',
            path: `${resourcePath(templateId)}/versions/${encodeURIComponent(versionId)}`,
            signal: options?.signal,
          },
          documentTemplateVersionSchema
        )
      },
      restore(templateId: string, versionId: string, options?: RequestOptions) {
        return Request<DocumentTemplate>(
          runtime,
          {
            method: 'POST',
            path: `${resourcePath(templateId)}/versions/${encodeURIComponent(versionId)}/restore`,
            signal: options?.signal,
          },
          documentTemplateSchema
        )
      },
    },
  }
}

export function createDocumentTemplateSelectionsResource(runtime: Runtime) {
  const path = (documentType: string, resourceId: string) =>
    `/api/v1/document-template-selections/${encodeURIComponent(documentType)}/${encodeURIComponent(resourceId)}`
  return {
    retrieve(
      documentType: string,
      resourceId: string,
      options?: RequestOptions
    ) {
      return Request(
        runtime,
        {
          method: 'GET',
          path: path(documentType, resourceId),
          signal: options?.signal,
        },
        documentTemplateSelectionSchema
      )
    },
    update(
      documentType: string,
      resourceId: string,
      templateId: string,
      options?: RequestOptions
    ) {
      return Request(
        runtime,
        {
          method: 'PUT',
          path: path(documentType, resourceId),
          body: { templateId },
          signal: options?.signal,
        },
        documentTemplateSelectionSchema
      )
    },
    delete(documentType: string, resourceId: string, options?: RequestOptions) {
      return Request(
        runtime,
        {
          method: 'DELETE',
          path: path(documentType, resourceId),
          signal: options?.signal,
        },
        documentTemplateSelectionSchema
      )
    },
  }
}

export function createDocumentSnapshotsResource(runtime: Runtime) {
  return {
    list(documentType: string, resourceId: string, options?: RequestOptions) {
      return Request(
        runtime,
        {
          method: 'GET',
          path: '/api/v1/document-snapshots',
          query: { documentType, resourceId },
          signal: options?.signal,
        },
        documentSnapshotListSchema
      )
    },
    retrieve(snapshotId: string, options?: RequestOptions) {
      return Request(
        runtime,
        {
          method: 'GET',
          path: `/api/v1/document-snapshots/${encodeURIComponent(snapshotId)}`,
          signal: options?.signal,
        },
        documentSnapshotSchema
      )
    },
  }
}

export function createDocumentsResource(runtime: Runtime) {
  const path = (documentType: string, resourceId: string) =>
    `/api/v1/documents/${encodeURIComponent(documentType)}/${encodeURIComponent(resourceId)}`
  return {
    statements: {
      presentation(
        customerId: string,
        params: { from?: string; to?: string; kind?: 'ledger' | 'unpaid' } = {}
      ) {
        return Request(
          runtime,
          {
            method: 'GET',
            path: `/api/v1/customers/${encodeURIComponent(customerId)}/statement/presentation`,
            query: params,
          },
          documentPresentationSchema
        )
      },
      pdf(
        customerId: string,
        params: {
          from?: string
          to?: string
          kind?: 'ledger' | 'unpaid'
          disposition?: 'inline' | 'attachment'
        } = {}
      ) {
        return FileRequest(runtime, {
          method: 'GET',
          path: `/api/v1/customers/${encodeURIComponent(customerId)}/statement/pdf`,
          query: params,
        })
      },
    },
    shareLinks: {
      create(
        documentType: string,
        resourceId: string,
        params: { expiresAt?: number } = {}
      ) {
        return Request(
          runtime,
          {
            method: 'POST',
            path: `${path(documentType, resourceId)}/share-links`,
            body: params,
          },
          createdDocumentShareLinkSchema
        )
      },
      list(documentType: string, resourceId: string) {
        return Request(
          runtime,
          {
            method: 'GET',
            path: `${path(documentType, resourceId)}/share-links`,
          },
          documentShareLinkListSchema
        )
      },
      revoke(documentType: string, resourceId: string, id: string) {
        return Request(
          runtime,
          {
            method: 'DELETE',
            path: `${path(documentType, resourceId)}/share-links/${encodeURIComponent(id)}`,
          },
          documentShareLinkSchema
        )
      },
    },
    publicPdf: {
      retrieve(token: string) {
        return FileRequest(runtime, {
          method: 'GET',
          path: `/api/v1/public/documents/${encodeURIComponent(token)}/pdf`,
        })
      },
    },
    publicPresentation: {
      retrieve(token: string) {
        return Request(
          runtime,
          {
            method: 'GET',
            path: `/api/v1/public/documents/${encodeURIComponent(token)}/presentation`,
          },
          documentPresentationSchema
        )
      },
    },
    presentation: {
      /** What the document looks like; issued documents come from their snapshot. */
      retrieve(
        documentType: string,
        resourceId: string,
        params: { templateId?: string } = {},
        options?: RequestOptions
      ) {
        return Request(
          runtime,
          {
            method: 'GET',
            path: `${path(documentType, resourceId)}/presentation`,
            query: params.templateId ? { templateId: params.templateId } : {},
            signal: options?.signal,
          },
          documentPresentationSchema
        )
      },
    },
    pdf: {
      /**
       * The document as PDF bytes. `templateId` previews a draft only; an
       * issued document always renders with its locked template version.
       */
      retrieve(
        documentType: string,
        resourceId: string,
        params: {
          disposition?: 'inline' | 'attachment'
          templateId?: string
        } = {},
        options?: RequestOptions
      ) {
        return FileRequest(runtime, {
          method: 'GET',
          path: `${path(documentType, resourceId)}/pdf`,
          query: {
            disposition: params.disposition,
            templateId: params.templateId,
          },
          signal: options?.signal,
        })
      },
      /** Up to 25 documents of one type as one combined PDF or a ZIP. */
      batch(
        params: {
          documentType: string
          resourceIds: string[]
          mode: 'combined' | 'zip'
        },
        options?: RequestOptions
      ) {
        return FileRequest(runtime, {
          method: 'POST',
          path: '/api/v1/documents/pdf/batch',
          body: params,
          signal: options?.signal,
        })
      },
    },
    /** Appends a snapshot revision so the issued document reflects the record again. */
    reissue(
      documentType: string,
      resourceId: string,
      options?: RequestOptions
    ) {
      return Request(
        runtime,
        {
          method: 'POST',
          path: `${path(documentType, resourceId)}/reissue`,
          signal: options?.signal,
        },
        documentSnapshotSchema
      )
    },
  }
}
