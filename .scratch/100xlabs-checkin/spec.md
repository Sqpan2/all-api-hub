# 100xLabs Sub2API daily check-in

## Scope and decision

- Request: support `https://sub.100xlabs.space` daily check-in in the Chrome extension, on `dev/sub2api-100xlabs-checkin`.
- Baseline: `0fca8d82203ad847e7b2c1a377619d55dd87295e`; remote main checked before implementation.
- Keep the existing `sub2api` site type and account identity/credential lifecycle. Add one deployment-specific method (`100xlabs:daily-checkin`), initially restricted to the verified HTTPS origin. No additional equivalent console/API domains have been established.
- DaiGua uses `/api/v1/checkin` and different eligibility fields; NexaVlinks uses a different GET contract and puzzle verification. Neither is interchangeable with this deployment.
- Reuse code-envelope parsing, authenticated Sub2API recovery, read-only detection, temporary-window Turnstile, mutation lifecycle tracking, strict status readback, and existing reward rendering. Do not create an authentication flow, scheduler, or new site type.
- The user explicitly requested no new UnitTest; run existing focused tests, type/lint checks and actual Chrome packaging instead of the skill's default TDD requirement.

## Public evidence (2026-11-26)

Deployment reports version `0.1.165`. Evidence is public deployed frontend/source, not an authenticated successful check-in trace:

- `https://sub.100xlabs.space/assets/index-rqrJh3z9.js`
- `https://sub.100xlabs.space/assets/CheckInView-lS40Ytbc.js`
- `https://sub.100xlabs.space/assets/LoginView-MHlGwlfQ.js`
- `https://sub.100xlabs.space/api/v1/settings/public`
- Anonymous `GET /api/v1/check-in/status` returned HTTP 401 with `{"code":"UNAUTHORIZED","message":"Authorization header is required"}`.

| Role | Observed frontend contract |
| --- | --- |
| Native page | `/check-in` |
| Read status | `GET /api/v1/check-in/status?timezone=<browser IANA timezone>` |
| Mutation | `POST /api/v1/check-in`, JSON `{"turnstile_token":"<token or empty>"}` |
| Authentication | Same-origin console Bearer access token; native refresh-token endpoint is `/api/v1/auth/refresh` |
| Envelope | `{code:0,message:"success",data:...}`; HTTP or nonzero/string error codes remain failures |
| Status fields | `enabled`, `checked_in_today`, `check_in_date`, `turnstile_required`, `turnstile_site_key`, `today_reward`, `today_pool` |
| Mutation consumers | `already_checked_in`, `reward_amount`, `today_pool`; complete data replaces the page's status object. No successful authenticated response was available to prove every field mandatory. |
| Widget | Status requiring Turnstile plus site key and not-yet-checked state mounts the widget directly, without clicking the native check-in button. |

The native login's global Turnstile setting does not establish the daily check-in requirement. Read the daily status independently. No alternate-origin credential fallback is allowed.

### Retained public source excerpts

Retrieved again on 2026-11-26 from the versioned asset URLs above. These are exact bounded excerpts from public JavaScript, not account data or successful API response fixtures.

From `index-rqrJh3z9.js` (native request methods and GET interceptor):

```js
async function sp(){const{data:e}=await n.get("/check-in/status");return e}async function cp(e){const{data:t}=await n.post("/check-in",{turnstile_token:e||""});return t}
```

```js
const Na=()=>{try{return Intl.DateTimeFormat().resolvedOptions().timeZone}catch{return"UTC"}}
```

```js
e.method==="get"&&(e.params||(e.params={}),e.params.timezone=Na())
```

From `CheckInView-lS40Ytbc.js` (status-controlled widget and response consumer):

```js
o.value.turnstile_required&&o.value.turnstile_site_key&&!o.value.checked_in_today
```

```js
const u=await C.checkIn(E.value);u.already_checked_in?g.showSuccess(t("checkIn.alreadyDone")):(n=u.lottery_grant)!=null&&n.enabled?k.value={rewardAmount:u.reward_amount,pool:u.today_pool||"free",lotteryGranted:u.lottery_draws_granted||0,daysToNext:u.lottery_grant.days_to_next??0}:g.showSuccess(t("checkIn.success",{amount:p(u.reward_amount)})),o.value=u
```

The frontend defaults missing pool to free for its own modal; the adapter deliberately does not infer a pool or reward from a missing field. Reproduce source inspection with read-only GETs to the two versioned assets and search for the exact excerpts above. Their presence establishes frontend usage, not server duplicate guarantees.

## Authentication and adaptation

Use the already saved per-account Sub2API Bearer credentials and existing refresh/recovery mechanism. A browser session is needed only for the native Turnstile page or existing explicit re-login recovery, not as an alternative cookie authentication for this POST. Discovery does not refresh, recover, persist credentials, or submit a claim. An expired saved session may require logging in to the matching origin again. Refresh lifetime/rotation behavior is inherited from the existing Sub2API lifecycle; this deployment's authenticated renewal remains unverified.

The native workflow is login → open check-in → inspect status → complete any verification → submit. The extension reduces routine navigation with its existing manual/automatic scheduler, keeps status verification before mutation, and opens the native page only when required. Missing verification produces an actionable `/check-in` link. It does not click the site's native claim button.

## Rewards

| Deployment / evidence | Identity / field | Asset / scale | Role / restrictions | Mapping / example | Consumers / limits |
| --- | --- | --- | --- | --- | --- |
| 100xLabs frontend | Account / mutation `reward_amount` and `today_pool` | USD-denominated service credit; 1 native unit = USD 1, displayed with `$` and two decimals | Granted to free or paid balance pool; expiry and usable model scope unverified | Preserve pool in result, award ID and `scope.walletId`; 0.25 → USD 0.25, no quota conversion | Existing confirmed-award UI; unknown scope/expiry remain unknown. No inferred top-up, balance-delta reward, or zero for missing amount. |

Only an explicit fresh-grant response with a finite nonnegative amount and recognized pool produces an award. Duplicate/status-only observations do not create a new reward. History/calendar, streak/activity statistics and lottery draws are native adjacent features, outside this daily-claim scope; lottery draws are never converted to money.

## Acceptance inventory

| Scenario / capability | Adaptation | Validation status |
| --- | --- | --- |
| Correct deployment candidate, selection and feedback GET | Origin-scoped registry, existing method/source UI | Existing registry/feedback/analytics/locale tests passed; independent source review passed; target UI unverified |
| Unsupported other Sub2API installation | No new candidate outside verified origin | Existing registry/feedback tests passed; source review confirms exact origin scope |
| Enabled, disabled, already checked | Strict boolean status parser, no POST without enabled/not-checked proof | Code review; authenticated branches unverified |
| Unknown/malformed status, missing credentials, 401/403/404 | Existing error classification; no mutation or credential writes in discovery | Existing shared recovery/transport tests passed; new parser source-reviewed; target live authenticated states unavailable |
| No Turnstile | POST explicit empty token body | Source-verified; live claim unavailable |
| Turnstile required | Existing temporary-window token channel, explicit saved-account bearer, credentials omitted | Source-verified; live widget/claim and blocked-browser states unavailable |
| Verification unavailable | Manual verification guidance only when transport confirms no dispatch | Independent review and existing Turnstile/remote lifecycle tests passed; live unavailable |
| Successful/duplicate response | Parse native result, strict authoritative readback, no invented amount | Independent review found and resolved missing final GET; existing confirmation tests passed; live grant/duplicate unavailable |
| Response lost/network failure | Preserve possible dispatch evidence; read back, never automatically replay uncertain claim | Shared lifecycle/recovery tests passed; target live unavailable |
| Middleware 401 recovery | Existing credential lifecycle with status and current-intent guards | Existing shared recovery tests passed; target live renewal unavailable |
| Day rollover | Existing day-stable observation; native browser timezone; final readback | Existing shared confirmation/recovery tests passed; target live boundary unavailable |
| Cancellation/account change | Existing discovery signals and before-mutation account-intent guard | Shared behavior/source review; target live unavailable |
| Manual and automatic execution/result UI | Existing consumers and strict-readback analytics registration | Chrome build and existing consumer tests passed; site-specific CDP unavailable without authenticated account |
| Packaging | Chrome MV3 unpacked build and zip | Production build passed; archive result recorded in local acceptance report |

No target account credentials or authenticated native session have been supplied/confirmed. Public frontend code is deployment-specific and the server fork source is unknown; provisioning generic upstream Sub2API would not establish this fork's write contract. Do not describe source/code validation as live acceptance. Keep final local evidence and independent-review findings in `acceptance.md` (excluded from Git).

The final confirmation GET runs outside the mutation's authentication-retry closure. A readback 401 or an unreadable/not-checked result stays unconfirmed and cannot retry the POST or report an award. The small shared Turnstile change records explicit no-dispatch evidence before the native fetch is reached, enabling manual-verification guidance without guessing whether a claim was submitted.

Retention: preserve this spec and its sanitized source excerpts in Git. Keep `acceptance.md` locally for the pending authenticated checks and `.output/chrome-mv3` plus the generated Chrome zip as user deliverables. No target account/browser state was created or changed; no task-owned files were deleted.
