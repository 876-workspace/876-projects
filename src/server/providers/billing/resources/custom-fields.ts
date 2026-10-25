import { Request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { RequestOptions } from '@876/projects/shared/billing/types/index'
import type {
  CustomField,
  CustomFieldCreateParams,
  CustomFieldRecordValues,
  CustomFieldReorderParams,
  CustomFieldResource,
  CustomFieldUpdateParams,
  CustomFieldValuesUpdateParams,
  DeletedCustomField,
} from '@876/projects/shared/billing/types/custom-field'
import {
  customFieldListSchema,
  customFieldRecordValuesSchema,
  customFieldSchema,
  deletedCustomFieldSchema,
  type CustomFieldList,
} from '@876/projects/shared/billing/types/custom-field.schema'

function customFieldPath(id: string) {
  return `/api/v1/custom-fields/${encodeURIComponent(id)}`
}

/** `billing.customFields.*` - organization-wide custom field definitions. */
export function createCustomFieldsResource(runtime: Runtime) {
  return {
    /** Lists a resource's custom fields in display order, inactive included. */
    list(params: { resource: CustomFieldResource }, options?: RequestOptions) {
      return Request<CustomFieldList>(
        runtime,
        {
          method: 'GET',
          path: '/api/v1/custom-fields',
          query: { resource: params.resource },
          signal: options?.signal,
        },
        customFieldListSchema
      )
    },
    create(params: CustomFieldCreateParams, options?: RequestOptions) {
      return Request<CustomField>(
        runtime,
        {
          method: 'POST',
          path: '/api/v1/custom-fields',
          body: params,
          signal: options?.signal,
        },
        customFieldSchema
      )
    },
    retrieve(id: string, options?: RequestOptions) {
      return Request<CustomField>(
        runtime,
        { method: 'GET', path: customFieldPath(id), signal: options?.signal },
        customFieldSchema
      )
    },
    update(
      id: string,
      params: CustomFieldUpdateParams,
      options?: RequestOptions
    ) {
      return Request<CustomField>(
        runtime,
        {
          method: 'PATCH',
          path: customFieldPath(id),
          body: params,
          signal: options?.signal,
        },
        customFieldSchema
      )
    },
    /** Soft-deletes the definition; recorded values are retained. */
    delete(id: string, options?: RequestOptions) {
      return Request<DeletedCustomField>(
        runtime,
        {
          method: 'DELETE',
          path: customFieldPath(id),
          signal: options?.signal,
        },
        deletedCustomFieldSchema
      )
    },
    reorder(params: CustomFieldReorderParams, options?: RequestOptions) {
      return Request<CustomFieldList>(
        runtime,
        {
          method: 'POST',
          path: '/api/v1/custom-fields/reorder',
          body: params,
          signal: options?.signal,
        },
        customFieldListSchema
      )
    },
  }
}

/** `billing.customFieldValues.*` - custom field values of one record. */
export function createCustomFieldValuesResource(runtime: Runtime) {
  return {
    list(
      params: { resource: CustomFieldResource; recordId: string },
      options?: RequestOptions
    ) {
      return Request<CustomFieldRecordValues>(
        runtime,
        {
          method: 'GET',
          path: '/api/v1/custom-field-values',
          query: { resource: params.resource, recordId: params.recordId },
          signal: options?.signal,
        },
        customFieldRecordValuesSchema
      )
    },
    update(params: CustomFieldValuesUpdateParams, options?: RequestOptions) {
      return Request<CustomFieldRecordValues>(
        runtime,
        {
          method: 'PUT',
          path: '/api/v1/custom-field-values',
          body: params,
          signal: options?.signal,
        },
        customFieldRecordValuesSchema
      )
    },
  }
}
