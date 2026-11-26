// Verified on 100xLabs and Linxi: daily credit goes to a free or paid pool.
// Registration limits this wire contract to the verified deployment origins.
export const BALANCE_POOL_CHECK_IN_ENDPOINT = "/api/v1/check-in"
export const BALANCE_POOL_CHECK_IN_STATUS_ENDPOINT = "/api/v1/check-in/status"

/** Match the deployed console's timezone-aware, read-only status request. */
export function createBalancePoolCheckInStatusEndpoint(
  timezone: string,
): string {
  return `${BALANCE_POOL_CHECK_IN_STATUS_ENDPOINT}?timezone=${encodeURIComponent(timezone)}`
}

/** Use the browser's native day context without guessing the server's timezone. */
export function resolveBalancePoolCheckInTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
  } catch {
    return "UTC"
  }
}
