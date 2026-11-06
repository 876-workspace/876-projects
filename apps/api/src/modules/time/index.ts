/**
 * Projects-owned time persistence and business rules. The local Time provider
 * adapts the host contract to this service without an external Time API.
 *
 * Hosted mode uses the shared Time service. Keep its records separate from
 * these local tables; selecting a provider does not migrate historical data.
 */
export * from './time.routes.js'
export * from './time.service.js'
export * from './time.schemas.js'
export * from './time.serializers.js'
