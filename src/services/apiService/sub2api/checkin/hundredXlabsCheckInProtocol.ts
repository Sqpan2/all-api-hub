export const HUNDRED_XLABS_CHECK_IN_ENDPOINT = "/api/v1/check-in"
export const HUNDRED_XLABS_CHECK_IN_STATUS_ENDPOINT = "/api/v1/check-in/status"

/** Match the deployed console's timezone-aware, read-only status request. */
export function createHundredXlabsCheckInStatusEndpoint(
  timezone: string,
): string {
  return `${HUNDRED_XLABS_CHECK_IN_STATUS_ENDPOINT}?timezone=${encodeURIComponent(timezone)}`
}

/** Use the browser's native day context without guessing the server's timezone. */
export function resolveHundredXlabsCheckInTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
  } catch {
    return "UTC"
  }
}
