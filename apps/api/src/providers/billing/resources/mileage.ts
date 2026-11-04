import { Request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  DeletedMileageResourceSchema,
  MileageEntryListSchema,
  MileageEntrySchema,
  MileageRateListSchema,
  MileageRateSchema,
  VehicleListSchema,
  VehicleSchema,
} from '@876/projects/shared/billing/types/mileage.schema'
import type {
  DeletedMileageResource,
  MileageEntry,
  MileageEntryCreateParams,
  MileageEntryUpdateParams,
  MileageRate,
  MileageRateCreateParams,
  MileageRateUpdateParams,
  RequestOptions,
  Vehicle,
  VehicleCreateParams,
  VehicleUpdateParams,
  List,
} from '@876/projects/shared/billing/types/index'

const path = (base: string, id?: string) =>
  id ? `${base}/${encodeURIComponent(id)}` : base
export function createMileageResources(runtime: Runtime) {
  return {
    mileage: {
      list(options?: RequestOptions) {
        return Request<List<MileageEntry>>(
          runtime,
          { method: 'GET', path: '/api/v1/mileage', signal: options?.signal },
          MileageEntryListSchema
        )
      },
      create(params: MileageEntryCreateParams, options?: RequestOptions) {
        return Request<MileageEntry>(
          runtime,
          {
            method: 'POST',
            path: '/api/v1/mileage',
            body: params,
            signal: options?.signal,
          },
          MileageEntrySchema
        )
      },
      retrieve(id: string, options?: RequestOptions) {
        return Request<MileageEntry>(
          runtime,
          {
            method: 'GET',
            path: path('/api/v1/mileage', id),
            signal: options?.signal,
          },
          MileageEntrySchema
        )
      },
      update(
        id: string,
        params: MileageEntryUpdateParams,
        options?: RequestOptions
      ) {
        return Request<MileageEntry>(
          runtime,
          {
            method: 'PATCH',
            path: path('/api/v1/mileage', id),
            body: params,
            signal: options?.signal,
          },
          MileageEntrySchema
        )
      },
      del(id: string, options?: RequestOptions) {
        return Request<DeletedMileageResource>(
          runtime,
          {
            method: 'DELETE',
            path: path('/api/v1/mileage', id),
            signal: options?.signal,
          },
          DeletedMileageResourceSchema
        )
      },
    },
    vehicles: {
      list(options?: RequestOptions) {
        return Request<List<Vehicle>>(
          runtime,
          { method: 'GET', path: '/api/v1/vehicles', signal: options?.signal },
          VehicleListSchema
        )
      },
      create(params: VehicleCreateParams, options?: RequestOptions) {
        return Request<Vehicle>(
          runtime,
          {
            method: 'POST',
            path: '/api/v1/vehicles',
            body: params,
            signal: options?.signal,
          },
          VehicleSchema
        )
      },
      retrieve(id: string, options?: RequestOptions) {
        return Request<Vehicle>(
          runtime,
          {
            method: 'GET',
            path: path('/api/v1/vehicles', id),
            signal: options?.signal,
          },
          VehicleSchema
        )
      },
      update(
        id: string,
        params: VehicleUpdateParams,
        options?: RequestOptions
      ) {
        return Request<Vehicle>(
          runtime,
          {
            method: 'PATCH',
            path: path('/api/v1/vehicles', id),
            body: params,
            signal: options?.signal,
          },
          VehicleSchema
        )
      },
      del(id: string, options?: RequestOptions) {
        return Request<DeletedMileageResource>(
          runtime,
          {
            method: 'DELETE',
            path: path('/api/v1/vehicles', id),
            signal: options?.signal,
          },
          DeletedMileageResourceSchema
        )
      },
    },
    mileageRates: {
      list(options?: RequestOptions) {
        return Request<List<MileageRate>>(
          runtime,
          {
            method: 'GET',
            path: '/api/v1/mileage-rates',
            signal: options?.signal,
          },
          MileageRateListSchema
        )
      },
      create(params: MileageRateCreateParams, options?: RequestOptions) {
        return Request<MileageRate>(
          runtime,
          {
            method: 'POST',
            path: '/api/v1/mileage-rates',
            body: params,
            signal: options?.signal,
          },
          MileageRateSchema
        )
      },
      update(
        id: string,
        params: MileageRateUpdateParams,
        options?: RequestOptions
      ) {
        return Request<MileageRate>(
          runtime,
          {
            method: 'PATCH',
            path: path('/api/v1/mileage-rates', id),
            body: params,
            signal: options?.signal,
          },
          MileageRateSchema
        )
      },
      del(id: string, options?: RequestOptions) {
        return Request<DeletedMileageResource>(
          runtime,
          {
            method: 'DELETE',
            path: path('/api/v1/mileage-rates', id),
            signal: options?.signal,
          },
          DeletedMileageResourceSchema
        )
      },
    },
  }
}
