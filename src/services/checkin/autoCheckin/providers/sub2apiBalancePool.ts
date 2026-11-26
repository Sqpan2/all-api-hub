import {
  CHECK_IN_METHOD_AVAILABILITIES,
  CHECK_IN_METHOD_TODAY_STATUSES,
} from "~/constants/checkIn"
import { TURNSTILE_DEFAULT_WAIT_TIMEOUT_MS } from "~/constants/turnstile"
import {
  fetchBalancePoolDailyCheckInStatus,
  performBalancePoolDailyCheckIn,
} from "~/services/apiService/sub2api/checkin/balancePoolCheckIn"
import { BALANCE_POOL_CHECK_IN_ENDPOINT } from "~/services/apiService/sub2api/checkin/balancePoolCheckInProtocol"
import {
  API_ERROR_CODES,
  isTempWindowUnsupportedErrorCode,
} from "~/services/apiTransport/errors"
import { observeRemoteFetchLifecycle } from "~/services/apiTransport/remoteLifecycle"
import { notifyApiTransportObserver } from "~/services/apiTransport/request"
import type {
  ApiServiceRequest,
  ApiTransportResponse,
} from "~/services/apiTransport/type"
import {
  CHECK_IN_CONFIRMATION_KINDS,
  createUnconfirmedCheckInResult,
  withCheckInConfirmation,
} from "~/services/checkin/autoCheckin/confirmation"
import { detectWithStatusReadback } from "~/services/checkin/autoCheckin/providers/detection"
import { AUTO_CHECKIN_PROVIDER_FALLBACK_MESSAGE_KEYS } from "~/services/checkin/autoCheckin/providers/shared"
import { readDayStableCheckInObservation } from "~/services/checkin/statusObservation"
import { AuthTypeEnum, type SiteAccount } from "~/types"
import {
  AUTO_CHECKIN_SKIP_REASON,
  CHECKIN_RESULT_STATUS,
} from "~/types/autoCheckin"
import { TEMP_WINDOW_TURNSTILE_STATUSES } from "~/types/tempWindowFetch"
import { tempWindowTurnstileFetch } from "~/utils/browser/tempWindowFetch"
import { safeRandomUUID } from "~/utils/core/identifier"

import type {
  AutoCheckinProvider,
  AutoCheckinProviderContext,
  AutoCheckinProviderReadContext,
} from "./contracts"
import {
  createSub2ApiCheckInMutationRequest,
  createSub2ApiCheckInReadRequest,
  failedSub2ApiCheckIn,
  getSub2ApiCheckInReadiness,
  mapSub2ApiCheckInMutationError,
  readUsdAwards,
  toSub2ApiCheckInStatus,
} from "./sub2apiShared"

/** A missing widget/token is actionable only when the remote fetch did not dispatch. */
class BalancePoolVerificationRequiredError extends Error {
  /** Keep verification failures separate from retryable authentication failures. */
  constructor() {
    super("Sub2API balance-pool check-in requires native page verification")
    this.name = "BalancePoolVerificationRequiredError"
  }
}

/** Adapt the native status without starting login, renewal, or a claim. */
async function readStatus(context: AutoCheckinProviderReadContext) {
  return toSub2ApiCheckInStatus(
    await fetchBalancePoolDailyCheckInStatus(
      createSub2ApiCheckInReadRequest(context),
    ),
    context.observedAt,
  )
}

/** Acquire the page's existing widget token and submit with the saved account's bearer. */
async function submitWithTurnstile(
  account: SiteAccount,
  context: AutoCheckinProviderContext,
  request: ApiServiceRequest,
): Promise<ApiTransportResponse<unknown>> {
  const requestId = safeRandomUUID()
  let dispatchObserved = false
  const lifecycle = observeRemoteFetchLifecycle(requestId, {
    onDispatch: () => {
      dispatchObserved = true
      notifyApiTransportObserver(request.observer, "onDispatch")
    },
    onResponse: () =>
      notifyApiTransportObserver(request.observer, "onResponse"),
  })
  try {
    const response = await tempWindowTurnstileFetch({
      originUrl: account.site_url,
      pageUrl: new URL("/check-in", account.site_url).href,
      fetchUrl: new URL(BALANCE_POOL_CHECK_IN_ENDPOINT, account.site_url).href,
      fetchOptions: {
        method: "POST",
        cache: "no-store",
        credentials: "omit",
        headers: {
          Authorization: `Bearer ${request.auth.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ turnstile_token: "" }),
      },
      requestId,
      accountId: account.id,
      authType: AuthTypeEnum.AccessToken,
      responseType: "json",
      turnstileParamName: "turnstile_token",
      turnstileTokenPlacement: "json-body",
      turnstileTimeoutMs: TURNSTILE_DEFAULT_WAIT_TIMEOUT_MS,
      tempWindowRequestSource: context.tempWindowRequestSource,
      protectionBypassExecution: context.protectionBypassExecution,
    }).catch((error: unknown) => {
      // A lost cross-context reply cannot establish that the claim was not sent.
      lifecycle.markPossiblyDispatched()
      throw error
    })
    const evidence = lifecycle.applyResultEvidence(response)
    const policyBlocked =
      !evidence.hasTransportLifecycle &&
      (response.code === API_ERROR_CODES.TEMP_WINDOW_DISABLED ||
        response.code === API_ERROR_CODES.TEMP_WINDOW_PERMISSION_REQUIRED ||
        response.code === API_ERROR_CODES.TEMP_WINDOW_POLICY_CONTEXT_INVALID ||
        isTempWindowUnsupportedErrorCode(response.code))
    const notDispatched =
      !dispatchObserved &&
      response.success === false &&
      (evidence.affirmativePreDispatch || policyBlocked)
    if (!notDispatched) {
      lifecycle.markPossiblyDispatched()
    }
    if (
      notDispatched &&
      response.turnstile?.status !==
        TEMP_WINDOW_TURNSTILE_STATUSES.TokenObtained
    ) {
      throw new BalancePoolVerificationRequiredError()
    }
    return {
      ok: response.success,
      status: response.status ?? (response.success ? 200 : 500),
      headers: response.headers ?? {},
      body: response.data,
    }
  } finally {
    lifecycle.dispose()
  }
}

/** Share verified free/paid credit claims while the registry owns deployment identities. */
export const sub2apiBalancePoolProvider: AutoCheckinProvider = {
  requiresAuthoritativeStatusBeforeMutation: true,
  getReadiness: getSub2ApiCheckInReadiness,
  /** Discover only through the verified read-only status route. */
  detect(context) {
    return detectWithStatusReadback(context, readStatus)
  },
  getStatus: readStatus,
  /** Use strict readback for completion and preserve uncertain dispatch without replay. */
  async checkIn(account, context) {
    if (
      context.statusProof?.availability !==
        CHECK_IN_METHOD_AVAILABILITIES.Enabled ||
      context.statusProof.today !== CHECK_IN_METHOD_TODAY_STATUSES.NotChecked
    ) {
      return failedSub2ApiCheckIn(AUTO_CHECKIN_SKIP_REASON.STATUS_UNAVAILABLE)
    }
    const siteAccount = account as SiteAccount
    try {
      const result = await performBalancePoolDailyCheckIn(
        createSub2ApiCheckInMutationRequest(siteAccount, context),
        {
          beforeRecoveredMutation: context.beforeRecoveredMutation,
          submitWithTurnstile: (request) =>
            submitWithTurnstile(siteAccount, context, request),
        },
      )
      // The mutation's USD grant remains authoritative if final readback fails.
      // Preserve its free/paid wallet while completion stays unconfirmed.
      const awards = readUsdAwards(siteAccount, result.rewardAmount, {
        operation: BALANCE_POOL_CHECK_IN_ENDPOINT,
        field: "reward_amount",
      })?.map((award) => ({
        ...award,
        id: `${award.id}:${result.pool}`,
        scope: { ...award.scope, walletId: result.pool },
      }))
      // Keep final GET failures outside the mutation's authentication retry loop.
      const observation = await readDayStableCheckInObservation(() =>
        fetchBalancePoolDailyCheckInStatus(
          createSub2ApiCheckInReadRequest({
            account: siteAccount,
            observedAt: Date.now(),
          }),
        ),
      ).catch(() => undefined)
      if (!observation?.observation.checkedInToday) {
        return {
          ...createUnconfirmedCheckInResult(siteAccount, { data: result }),
          awards,
        }
      }
      return withCheckInConfirmation(
        siteAccount,
        {
          status: result.alreadyChecked
            ? CHECKIN_RESULT_STATUS.ALREADY_CHECKED
            : CHECKIN_RESULT_STATUS.SUCCESS,
          messageKey: result.alreadyChecked
            ? AUTO_CHECKIN_PROVIDER_FALLBACK_MESSAGE_KEYS.alreadyCheckedToday
            : AUTO_CHECKIN_PROVIDER_FALLBACK_MESSAGE_KEYS.checkinSuccessful,
          awards,
          data: result,
        },
        {
          kind: CHECK_IN_CONFIRMATION_KINDS.Observed,
          status: toSub2ApiCheckInStatus(
            observation.observation,
            observation.observedAt,
          ),
        },
      )
    } catch (error) {
      if (error instanceof BalancePoolVerificationRequiredError) {
        return {
          status: CHECKIN_RESULT_STATUS.FAILED,
          reasonCode: AUTO_CHECKIN_SKIP_REASON.MANUAL_VERIFICATION_REQUIRED,
          messageKey:
            AUTO_CHECKIN_PROVIDER_FALLBACK_MESSAGE_KEYS.nativePageVerificationRequired,
          messageParams: {
            checkInUrl: new URL("/check-in", siteAccount.site_url).href,
          },
        }
      }
      return mapSub2ApiCheckInMutationError(error, context, siteAccount)
    }
  },
}
