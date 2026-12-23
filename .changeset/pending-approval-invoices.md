---
'@876/projects': minor
---

Accept invoices waiting for approval and carry the invoice and sales receipt fields Billing now returns. Invoice line `quantity` is now a decimal string.

Sales receipt params gain `number`, `opportunityId`, `locationId`, `promotionCodes` and `applyPromotions`, `paymentModeId` is optional, a refund return line takes a decimal-string `quantity` and a bundle `component`, and `SalesReceiptUpdateParams` is new. The returned receipt names `locationId`. A document line `quantity` on create also accepts a decimal string.
