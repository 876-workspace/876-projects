import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import * as contracts from '../host-contracts/platform.js'
import { contextHeaders, type HostContext } from './host-context.js'

export function createPlatformOperations(
  runtime: Runtime,
  context: HostContext = {}
): contracts.PlatformOperations {
  return {
    users: {
      retrieve: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/platform/users/retrieve',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.usersRetrieveDataSchema
        ),
    },
    memberships: {
      listRouting: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/platform/memberships/list-routing',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.membershipsListRoutingDataSchema
        ),
    },
    subscriptions: {
      retrieve: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/platform/subscriptions/retrieve',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.subscriptionsRetrieveDataSchema
        ),
      create: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/platform/subscriptions/create',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.subscriptionsCreateDataSchema
        ),
    },
    organizations: {
      create: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/platform/organizations/create',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.organizationsCreateDataSchema
        ),
    },
    provisioning: {
      retrievePublished: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/platform/provisioning/retrieve-published',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.provisioningRetrievePublishedDataSchema
        ),
    },
    features: {
      evaluate: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/platform/features/evaluate',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.featuresEvaluateDataSchema
        ),
      evaluateDetails: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/platform/features/evaluate-details',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.featuresEvaluateDetailsDataSchema
        ),
    },
  }
}
