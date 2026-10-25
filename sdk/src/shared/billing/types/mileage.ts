export type DistanceUnit = 'KM' | 'MILE'
export type MileageCalculationMethod = 'DISTANCE' | 'ODOMETER'
export interface Vehicle {
  object: 'vehicle'
  id: string
  name: string
  registrationNumber: string | null
  make: string | null
  model: string | null
  year: number | null
  isPrimary: boolean
  isActive: boolean
  createdAt: number
  updatedAt: number
}
export interface VehicleCreateParams {
  name: string
  registrationNumber?: string | null
  make?: string | null
  model?: string | null
  year?: number | null
  isPrimary?: boolean
}
export type VehicleUpdateParams = Partial<VehicleCreateParams> & {
  isActive?: boolean
}
export interface MileageRate {
  object: 'mileage-rate'
  id: string
  vehicleId: string | null
  unit: DistanceUnit
  rate: string
  currency: string
  effectiveFrom: number
  effectiveTo: number | null
  isActive: boolean
  createdAt: number
  updatedAt: number
}
export interface MileageRateCreateParams {
  vehicleId?: string | null
  unit: DistanceUnit
  rate: string
  currency: string
  effectiveFrom: number
  effectiveTo?: number | null
}
export type MileageRateUpdateParams = Partial<
  Pick<
    MileageRate,
    'rate' | 'currency' | 'effectiveFrom' | 'effectiveTo' | 'isActive'
  >
>
export interface MileageEntry {
  object: 'mileage-entry'
  id: string
  employeeId: string | null
  vehicleId: string | null
  tripDate: number
  calculationMethod: MileageCalculationMethod
  startOdometer: string | null
  endOdometer: string | null
  distance: string
  distanceUnit: DistanceUnit
  mileageRateId: string | null
  rateSnapshot: string
  currency: string
  amount: string
  customerId: string | null
  projectId: string | null
  billable: boolean
  purpose: string | null
  startLocation: string | null
  endLocation: string | null
  expenseId: string | null
  createdBy: string | null
  createdAt: number
  updatedAt: number
}
export interface MileageEntryCreateParams {
  employeeId?: string | null
  vehicleId?: string | null
  tripDate: number
  calculationMethod: MileageCalculationMethod
  distance?: string
  startOdometer?: string
  endOdometer?: string
  distanceUnit: DistanceUnit
  currency: string
  customerId?: string | null
  projectId?: string | null
  billable?: boolean
  purpose?: string | null
  startLocation?: string | null
  endLocation?: string | null
  paymentAccountId?: string
  draftOnly?: boolean
  createdBy?: string
}
export type MileageEntryUpdateParams = Partial<
  Omit<MileageEntryCreateParams, 'draftOnly' | 'createdBy'>
>
export interface DeletedMileageResource {
  id: string
  deleted: true
  object: 'vehicle' | 'mileage-rate' | 'mileage-entry'
}
