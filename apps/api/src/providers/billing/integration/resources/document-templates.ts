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
} from '../../schemas.js'
import { IntegrationFileRequest, IntegrationRequest } from '../request.js'
import {
  createdDocumentShareLinkSchema,
  documentShareLinkListSchema,
  documentShareLinkSchema,
} from '@876/projects/shared/billing/types/document-share-link.schema'
import type { IntegrationRuntime } from '../runtime.js'
import type {
  DeletedDocumentTemplate,
  DocumentTemplate,
  DocumentTemplateCloneParams,
  DocumentTemplateCreateParams,
  DocumentTemplateList,
  DocumentTemplateListParams,
  DocumentTemplateUpdateParams,
  ResolvedDocumentTemplate,
  DocumentTemplateVersion,
  ResolvedDocumentTemplateParams,
} from '@876/projects/shared/billing/types/index'

function collectionPath(organizationId: string) {
  return `/api/v1/integrations/organizations/${encodeURIComponent(organizationId)}/document-templates`
}

export function createIntegrationDocumentTemplateSelectionsResource(
  runtime: IntegrationRuntime
) {
  const path = (
    organizationId: string,
    documentType: string,
    resourceId: string
  ) =>
    `/api/v1/integrations/organizations/${encodeURIComponent(organizationId)}/document-template-selections/${encodeURIComponent(documentType)}/${encodeURIComponent(resourceId)}`
  return {
    retrieve(organizationId: string, documentType: string, resourceId: string) {
      return IntegrationRequest(
        runtime,
        { method: 'GET', path: path(organizationId, documentType, resourceId) },
        documentTemplateSelectionSchema
      )
    },
    update(
      organizationId: string,
      documentType: string,
      resourceId: string,
      templateId: string
    ) {
      return IntegrationRequest(
        runtime,
        {
          method: 'PUT',
          path: path(organizationId, documentType, resourceId),
          body: { templateId },
        },
        documentTemplateSelectionSchema
      )
    },
    delete(organizationId: string, documentType: string, resourceId: string) {
      return IntegrationRequest(
        runtime,
        {
          method: 'DELETE',
          path: path(organizationId, documentType, resourceId),
        },
        documentTemplateSelectionSchema
      )
    },
  }
}

export function createIntegrationDocumentSnapshotsResource(
  runtime: IntegrationRuntime
) {
  const base = (organizationId: string) =>
    `/api/v1/integrations/organizations/${encodeURIComponent(organizationId)}/document-snapshots`
  return {
    list(organizationId: string, documentType: string, resourceId: string) {
      return IntegrationRequest(
        runtime,
        {
          method: 'GET',
          path: base(organizationId),
          query: { documentType, resourceId },
        },
        documentSnapshotListSchema
      )
    },
    retrieve(organizationId: string, snapshotId: string) {
      return IntegrationRequest(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/${encodeURIComponent(snapshotId)}`,
        },
        documentSnapshotSchema
      )
    },
  }
}
function resourcePath(organizationId: string, templateId: string) {
  return `${collectionPath(organizationId)}/${encodeURIComponent(templateId)}`
}

export function createIntegrationDocumentTemplatesResource(
  runtime: IntegrationRuntime
) {
  return {
    list(organizationId: string, params: DocumentTemplateListParams = {}) {
      return IntegrationRequest<DocumentTemplateList>(
        runtime,
        { method: 'GET', path: collectionPath(organizationId), query: params },
        documentTemplateListSchema
      )
    },
    create(organizationId: string, params: DocumentTemplateCreateParams) {
      return IntegrationRequest<DocumentTemplate>(
        runtime,
        { method: 'POST', path: collectionPath(organizationId), body: params },
        documentTemplateSchema
      )
    },
    retrieve(organizationId: string, templateId: string) {
      return IntegrationRequest<DocumentTemplate>(
        runtime,
        { method: 'GET', path: resourcePath(organizationId, templateId) },
        documentTemplateSchema
      )
    },
    update(
      organizationId: string,
      templateId: string,
      params: DocumentTemplateUpdateParams
    ) {
      return IntegrationRequest<DocumentTemplate>(
        runtime,
        {
          method: 'PATCH',
          path: resourcePath(organizationId, templateId),
          body: params,
        },
        documentTemplateSchema
      )
    },
    delete(organizationId: string, templateId: string) {
      return IntegrationRequest<DeletedDocumentTemplate>(
        runtime,
        { method: 'DELETE', path: resourcePath(organizationId, templateId) },
        deletedDocumentTemplateSchema
      )
    },
    clone(
      organizationId: string,
      templateId: string,
      params: DocumentTemplateCloneParams = {}
    ) {
      return IntegrationRequest<DocumentTemplate>(
        runtime,
        {
          method: 'POST',
          path: `${resourcePath(organizationId, templateId)}/clone`,
          body: params,
        },
        documentTemplateSchema
      )
    },
    setStatus(
      organizationId: string,
      templateId: string,
      status: DocumentTemplate['status']
    ) {
      return IntegrationRequest<DocumentTemplate>(
        runtime,
        {
          method: 'PATCH',
          path: resourcePath(organizationId, templateId),
          body: { status },
        },
        documentTemplateSchema
      )
    },
    setDefault(organizationId: string, templateId: string) {
      return IntegrationRequest<DocumentTemplate>(
        runtime,
        {
          method: 'POST',
          path: `${resourcePath(organizationId, templateId)}/set-default`,
          body: {},
        },
        documentTemplateSchema
      )
    },
    resolve(
      organizationId: string,
      documentType: DocumentTemplate['documentType'],
      templateId?: string,
      target?: Pick<ResolvedDocumentTemplateParams, 'resourceId' | 'customerId'>
    ) {
      return IntegrationRequest<ResolvedDocumentTemplate>(
        runtime,
        {
          method: 'GET',
          path: `${collectionPath(organizationId)}/resolved`,
          query: {
            documentType,
            ...(templateId ? { templateId } : {}),
            ...target,
          },
        },
        resolvedDocumentTemplateSchema
      )
    },
    versions: {
      list(organizationId: string, templateId: string) {
        return IntegrationRequest(
          runtime,
          {
            method: 'GET',
            path: `${resourcePath(organizationId, templateId)}/versions`,
          },
          documentTemplateVersionListSchema
        )
      },
      retrieve(organizationId: string, templateId: string, versionId: string) {
        return IntegrationRequest<DocumentTemplateVersion>(
          runtime,
          {
            method: 'GET',
            path: `${resourcePath(organizationId, templateId)}/versions/${encodeURIComponent(versionId)}`,
          },
          documentTemplateVersionSchema
        )
      },
      restore(organizationId: string, templateId: string, versionId: string) {
        return IntegrationRequest<DocumentTemplate>(
          runtime,
          {
            method: 'POST',
            path: `${resourcePath(organizationId, templateId)}/versions/${encodeURIComponent(versionId)}/restore`,
          },
          documentTemplateSchema
        )
      },
    },
  }
}

export function createIntegrationDocumentsResource(
  runtime: IntegrationRuntime
) {
  const path = (
    organizationId: string,
    documentType: string,
    resourceId: string
  ) =>
    `/api/v1/integrations/organizations/${encodeURIComponent(organizationId)}/documents/${encodeURIComponent(documentType)}/${encodeURIComponent(resourceId)}`
  return {
    shareLinks: {
      create(
        organizationId: string,
        documentType: string,
        resourceId: string,
        params: { expiresAt?: number } = {}
      ) {
        return IntegrationRequest(
          runtime,
          {
            method: 'POST',
            path: `${path(organizationId, documentType, resourceId)}/share-links`,
            body: params,
          },
          createdDocumentShareLinkSchema
        )
      },
      list(organizationId: string, documentType: string, resourceId: string) {
        return IntegrationRequest(
          runtime,
          {
            method: 'GET',
            path: `${path(organizationId, documentType, resourceId)}/share-links`,
          },
          documentShareLinkListSchema
        )
      },
      revoke(
        organizationId: string,
        documentType: string,
        resourceId: string,
        id: string
      ) {
        return IntegrationRequest(
          runtime,
          {
            method: 'DELETE',
            path: `${path(organizationId, documentType, resourceId)}/share-links/${encodeURIComponent(id)}`,
          },
          documentShareLinkSchema
        )
      },
    },
    presentation: {
      retrieve(
        organizationId: string,
        documentType: string,
        resourceId: string,
        params: { templateId?: string } = {}
      ) {
        return IntegrationRequest(
          runtime,
          {
            method: 'GET',
            path: `${path(organizationId, documentType, resourceId)}/presentation`,
            query: params.templateId ? { templateId: params.templateId } : {},
          },
          documentPresentationSchema
        )
      },
    },
    pdf: {
      retrieve(
        organizationId: string,
        documentType: string,
        resourceId: string,
        params: {
          disposition?: 'inline' | 'attachment'
          templateId?: string
        } = {}
      ) {
        return IntegrationFileRequest(runtime, {
          method: 'GET',
          path: `${path(organizationId, documentType, resourceId)}/pdf`,
          query: {
            disposition: params.disposition,
            templateId: params.templateId,
          },
        })
      },
      batch(
        organizationId: string,
        params: {
          documentType: string
          resourceIds: string[]
          mode: 'combined' | 'zip'
        }
      ) {
        return IntegrationFileRequest(runtime, {
          method: 'POST',
          path: `/api/v1/integrations/organizations/${encodeURIComponent(organizationId)}/documents/pdf/batch`,
          body: params,
        })
      },
    },
    reissue(organizationId: string, documentType: string, resourceId: string) {
      return IntegrationRequest(
        runtime,
        {
          method: 'POST',
          path: `${path(organizationId, documentType, resourceId)}/reissue`,
        },
        documentSnapshotSchema
      )
    },
  }
}
