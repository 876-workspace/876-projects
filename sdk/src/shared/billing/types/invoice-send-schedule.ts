export type InvoiceSendScheduleInput = { sendAt: number; timezone: string }
export type InvoiceSendScheduleOptions = {
  signal?: AbortSignal
  idempotencyKey?: string
}

export type InvoiceSendSchedule = {
  object: 'invoice-send-schedule'
  id: string
  tenantId: string
  invoiceId: string
  sendAt: number
  timezone: string
  status: string
  revision: number
  createdBy: string | null
  cancelledAt: number | null
  createdAt: number
  updatedAt: number
}
