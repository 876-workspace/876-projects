const join = (path: readonly string[]) =>
  path.length ? `/${path.map(encodeURIComponent).join('/')}` : ''

/** `/x/<module>[/path]` */
export function orgPageHref(
  module: string,
  path: readonly string[] = []
): string {
  return `/x/${module}${join(path)}`
}

/** `/projects/:id/x/<module>[/path]` */
export function projectPageHref(
  projectId: string,
  module: string,
  path: readonly string[] = []
): string {
  return `/projects/${encodeURIComponent(projectId)}/x/${module}${join(path)}`
}

export const CUSTOMERS_MODULE = 'customers'

/** `/x/customers[/path]` */
export function customersOrgHref(path: readonly string[] = []): string {
  return orgPageHref(CUSTOMERS_MODULE, path)
}

/** `/x/customers/<customerId>` */
export function customerDetailHref(customerId: string): string {
  return customersOrgHref([customerId])
}

/** `/x/customers/engagements` */
export function engagementsListHref(): string {
  return customersOrgHref(['engagements'])
}

/** `/x/customers/engagements/<engagementId>` */
export function engagementDetailHref(engagementId: string): string {
  return customersOrgHref(['engagements', engagementId])
}

/** `/x/customers/requests` */
export function requestsInboxHref(): string {
  return customersOrgHref(['requests'])
}

/** `/x/customers/requests/<requestId>` */
export function requestDetailHref(requestId: string): string {
  return customersOrgHref(['requests', requestId])
}

/** `/x/customers/change-orders/<changeOrderId>` */
export function changeOrderDetailHref(changeOrderId: string): string {
  return customersOrgHref(['change-orders', changeOrderId])
}

/** `/x/customers/approvals` */
export function approvalsCentreHref(): string {
  return customersOrgHref(['approvals'])
}

export function agreementsRegisterHref(): string {
  return customersOrgHref(['agreements'])
}

export function documentRegisterHref(): string {
  return customersOrgHref(['documents'])
}

/** `/x/customers/renewals` */
export function renewalsHref(): string {
  return customersOrgHref(['renewals'])
}

/** `/projects/<projectId>/x/customers[/path]` */
export function projectClientHref(
  projectId: string,
  path: readonly string[] = []
): string {
  return projectPageHref(projectId, CUSTOMERS_MODULE, path)
}
