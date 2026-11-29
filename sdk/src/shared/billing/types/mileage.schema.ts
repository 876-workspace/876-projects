import { z } from 'zod'
import { listSchema } from './common.schema.js'
const unit = z.enum(['KM', 'MILE'])
export const VehicleSchema = z.object({
  object: z.literal('vehicle'),
  id: z.string(),
  name: z.string(),
  registrationNumber: z.string().nullable(),
  make: z.string().nullable(),
  model: z.string().nullable(),
  year: z.number().int().nullable(),
  isPrimary: z.boolean(),
  isActive: z.boolean(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})
export const MileageRateSchema = z.object({
  object: z.literal('mileage-rate'),
  id: z.string(),
  vehicleId: z.string().nullable(),
  unit,
  rate: z.string(),
  currency: z.string(),
  effectiveFrom: z.number().int(),
  effectiveTo: z.number().int().nullable(),
  isActive: z.boolean(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})
export const MileageEntrySchema = z.object({
  object: z.literal('mileage-entry'),
  id: z.string(),
  employeeId: z.string().nullable(),
  vehicleId: z.string().nullable(),
  tripDate: z.number().int(),
  calculationMethod: z.enum(['DISTANCE', 'ODOMETER']),
  startOdometer: z.string().nullable(),
  endOdometer: z.string().nullable(),
  distance: z.string(),
  distanceUnit: unit,
  mileageRateId: z.string().nullable(),
  rateSnapshot: z.string(),
  currency: z.string(),
  amount: z.string(),
  customerId: z.string().nullable(),
  projectId: z.string().nullable(),
  billable: z.boolean(),
  purpose: z.string().nullable(),
  startLocation: z.string().nullable(),
  endLocation: z.string().nullable(),
  expenseId: z.string().nullable(),
  createdBy: z.string().nullable(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})
export const VehicleListSchema = listSchema(VehicleSchema)
export const MileageRateListSchema = listSchema(MileageRateSchema)
export const MileageEntryListSchema = listSchema(MileageEntrySchema)
export const DeletedMileageResourceSchema = z.object({
  object: z.enum(['vehicle', 'mileage-rate', 'mileage-entry']),
  id: z.string(),
  deleted: z.literal(true),
})
