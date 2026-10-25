import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import * as contracts from '../host-contracts/storage.js'
import { contextHeaders, type HostContext } from './host-context.js'

export function createStorageOperations(
  runtime: Runtime,
  context: HostContext = {}
): contracts.StorageOperations {
  return {
    files: {
      retrieve: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/storage/files/retrieve',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.filesRetrieveDataSchema
        ),
      createReadUrl: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/storage/files/create-read-url',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.filesCreateReadUrlDataSchema
        ),
      delete: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/storage/files/delete',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.filesDeleteDataSchema
        ),
    },
    uploads: {
      create: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/storage/uploads/create',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.uploadsCreateDataSchema
        ),
      complete: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/storage/uploads/complete',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.uploadsCompleteDataSchema
        ),
    },
    resourceLinks: {
      list: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/storage/resource-links/list',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.resourceLinksListDataSchema
        ),
      create: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/storage/resource-links/create',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.resourceLinksCreateDataSchema
        ),
      delete: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/storage/resource-links/delete',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.resourceLinksDeleteDataSchema
        ),
    },
  }
}
