import { executeAuthenticatedSub2ApiRequest } from "~/services/apiService/sub2api/auth/authLifecycle"
import { createCheckInCodeEnvelopeParser } from "~/services/apiService/sub2api/checkin/codeEnvelope"
import {
  createHundredXlabsCheckInStatusEndpoint,
  HUNDRED_XLABS_CHECK_IN_ENDPOINT,
  HUNDRED_XLABS_CHECK_IN_STATUS_ENDPOINT,
  resolveHundredXlabsCheckInTimezone,
} from "~/services/apiService/sub2api/checkin/hundredXlabsCheckInProtocol"
import {
  executeSub2ApiCheckInWithRecovery,
  SUB2API_CHECK_IN_RECOVERY_REASONS,
  Sub2ApiCheckInRecoveryBlockedError,
  type Sub2ApiCheckInRecoveryOptions,
} from "~/services/apiService/sub2api/checkin/unauthorizedRecovery"
import { fetchApiResponse } from "~/services/apiTransport/request"
import type {
  ApiServiceRequest,
  ApiTransportResponse,
} from "~/services/apiTransport/type"
import { readDayStableCheckInObservation } from "~/services/checkin/statusObservation"

const { parseEnvelopeData, invalidResponse } =
  createCheckInCodeEnvelopeParser("100xLabs")

interface HundredXlabsCheckInOptions extends Sub2ApiCheckInRecoveryOptions {
  submitWithTurnstile: (
    request: ApiServiceRequest,
  ) => Promise<ApiTransportResponse<unknown>>
}

/** Validate eligibility separately from the login page's global CAPTCHA setting. */
function parseStatus(data: Record<string, unknown>) {
  if (
    typeof data.enabled !== "boolean" ||
    typeof data.checked_in_today !== "boolean" ||
    (data.enabled &&
      !data.checked_in_today &&
      (typeof data.turnstile_required !== "boolean" ||
        (data.turnstile_required &&
          (typeof data.turnstile_site_key !== "string" ||
            !data.turnstile_site_key.trim()))))
  ) {
    throw invalidResponse(HUNDRED_XLABS_CHECK_IN_STATUS_ENDPOINT)
  }
  return {
    enabled: data.enabled,
    checkedInToday: data.checked_in_today,
    turnstileRequired: data.turnstile_required === true,
  }
}

/** Discovery and readback never renew credentials or count GETs as mutation dispatch. */
export async function fetchHundredXlabsDailyCheckInStatus(
  request: ApiServiceRequest,
) {
  return executeAuthenticatedSub2ApiRequest(
    { ...request, observer: undefined },
    HUNDRED_XLABS_CHECK_IN_STATUS_ENDPOINT,
    async (authenticatedRequest) => {
      const response = await fetchApiResponse<unknown>(authenticatedRequest, {
        endpoint: createHundredXlabsCheckInStatusEndpoint(
          resolveHundredXlabsCheckInTimezone(),
        ),
        options: { method: "GET", cache: "no-store" },
      })
      return parseStatus(
        parseEnvelopeData(response, HUNDRED_XLABS_CHECK_IN_STATUS_ENDPOINT),
      )
    },
    {
      proactiveRefresh: false,
      recoverMissingAccessToken: false,
      recoverUnauthorized: false,
    },
  )
}

/** Keep optional grant facts separate from confirmation by authoritative status readback. */
function parseMutationResponse(response: ApiTransportResponse<unknown>) {
  const data = parseEnvelopeData(response, HUNDRED_XLABS_CHECK_IN_ENDPOINT)
  if (
    typeof data.already_checked_in !== "boolean" &&
    data.checked_in_today !== true
  ) {
    throw invalidResponse(HUNDRED_XLABS_CHECK_IN_ENDPOINT)
  }
  const pool =
    data.today_pool === "free" || data.today_pool === "paid"
      ? data.today_pool
      : undefined
  const rewardAmount =
    data.already_checked_in === false &&
    pool !== undefined &&
    typeof data.reward_amount === "number" &&
    Number.isFinite(data.reward_amount) &&
    data.reward_amount >= 0
      ? data.reward_amount
      : undefined
  return {
    alreadyChecked: data.already_checked_in === true,
    rewardAmount,
    pool,
  }
}

/** Recheck native eligibility after authentication, then submit once through the required channel. */
export async function performHundredXlabsDailyCheckIn(
  request: ApiServiceRequest,
  options: HundredXlabsCheckInOptions,
) {
  return executeSub2ApiCheckInWithRecovery(
    request,
    HUNDRED_XLABS_CHECK_IN_ENDPOINT,
    async (authenticatedRequest) => {
      const read = await readDayStableCheckInObservation(() =>
        fetchHundredXlabsDailyCheckInStatus(authenticatedRequest),
      )
      if (!read) {
        throw new Sub2ApiCheckInRecoveryBlockedError(
          SUB2API_CHECK_IN_RECOVERY_REASONS.StatusUnavailable,
        )
      }
      if (read.observation.checkedInToday) {
        throw new Sub2ApiCheckInRecoveryBlockedError(
          SUB2API_CHECK_IN_RECOVERY_REASONS.AlreadyChecked,
          {
            ...read,
            siteUrl: authenticatedRequest.baseUrl,
            userId: String(authenticatedRequest.auth.userId),
          },
        )
      }
      if (!read.observation.enabled) {
        throw new Sub2ApiCheckInRecoveryBlockedError(
          SUB2API_CHECK_IN_RECOVERY_REASONS.Disabled,
        )
      }
      if (
        options.beforeRecoveredMutation &&
        !(await options.beforeRecoveredMutation())
      ) {
        throw new Sub2ApiCheckInRecoveryBlockedError(
          SUB2API_CHECK_IN_RECOVERY_REASONS.PreconditionFailed,
        )
      }
      const response = read.observation.turnstileRequired
        ? await options.submitWithTurnstile(authenticatedRequest)
        : await fetchApiResponse<unknown>(authenticatedRequest, {
            endpoint: HUNDRED_XLABS_CHECK_IN_ENDPOINT,
            options: {
              method: "POST",
              cache: "no-store",
              body: JSON.stringify({ turnstile_token: "" }),
            },
          })
      return parseMutationResponse(response)
    },
    fetchHundredXlabsDailyCheckInStatus,
    options,
  )
}
