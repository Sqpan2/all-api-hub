# Linxi daily check-in

Status: ready-for-agent

## Scope and decisions

- Requested on 2026-11-26: add daily check-in for both
  `https://k40.shengqainbang.cn` and `https://test-sub2api.shengqainbang.cn`,
  preserving the existing 100xLabs integration on `dev/sub2api-100xlabs-checkin`.
- Baseline: `3664cc6`. User excludes new unit tests; run existing regression
  checks, type/lint/build checks and bounded read-only deployment checks instead.
- Keep the existing Sub2API site type and saved-origin identity. Both native
  consoles show the same daily-check-in experience but different balances;
  account/token equivalence is unverified. Never share credentials, migrate
  accounts, or automatically fall back between these origins.
- Only daily check-in is in scope. Paid makeup check-ins, lottery, activity
  exchange, balance transfer, account CRUD and unrelated capabilities are excluded.
- Native baseline: open the saved origin's `/check-in`, inspect eligibility,
  optionally complete native verification, and claim once daily. Both pages
  currently show today's claim already completed and an Asia/Shanghai day rule.
  The extension should reduce daily effort through existing discovery, scheduling,
  status/reconciliation and result UI without claiming preview rewards as grants.
- Use `web-read` only for visible native content. No browser credentials, cookies,
  storage or request headers are read. Public frontend sources are inspected
  separately for protocol evidence. No live claim or credential renewal is run.

## Evidence index

- `native-ui-01`: both supplied screenshots and read-only native Chrome inspection
  on 2026-11-26 show `/check-in`, disabled 今日已签到, free/paid USD-denominated
  credit and a separate paid makeup-calendar flow. Temporary viewing tabs closed.
- `public-html-01`: both public `/check-in` documents load
  `/assets/index-D1XBJqRx.js`; config declares `server_timezone: Asia/Shanghai`,
  empty `api_base_url`, no custom endpoints and no docs URL. Backend version is
  blank; asset hash is a frontend build identity, not a backend version.
- Raw public sources and check outputs: local ignored `artifacts/`.
- Reviewer entry point: local ignored [acceptance.md](acceptance.md), including
  exact executed checks and remaining site-specific acceptance scenarios.

## Verified contract and adaptation choice

- Both deployments serve byte-identical `index-D1XBJqRx.js` (SHA256
  `b3fce96acb3e2e5c787b600cd9228fceb32db4da76f026abbe3ee6933705e03e`)
  and `CheckInView-_T1lWPgr.js` (SHA256
  `032f582702522617d17a5bdfc4ae24346f9533799d9325e11ea8ea51dfc3cdea`).
  Raw source: `artifacts/{k40,test}-{index,checkin}.js`.
- Public source excerpts: `n.get("/check-in/status")` and
  `n.post("/check-in",{turnstile_token:e||""})`, on base `/api/v1`.
  GET adds the browser's IANA `timezone`. Success unwraps numeric `code: 0`
  and `data`; errors use `message`. Anonymous GETs return
  `{"code":"UNAUTHORIZED","message":"Authorization header is required"}`;
  raw headers and bodies remain in `artifacts/{k40,test}-status.*`.
- Native eligibility uses `enabled`, `checked_in_today`, `turnstile_required`
  and `turnstile_site_key`. The widget mounts for required verification on an
  unchecked day without clicking claim. Mutations use `already_checked_in`,
  `reward_amount` and `today_pool` (`free`/`paid`). Native currency display is
  USD-denominated credit. Only the actual grant field is an award; `today_reward`
  is a preview, and lottery/activity amounts are excluded.
- Authentication choice: reuse saved per-account Sub2API Bearer with the existing
  identity-checked refresh lifecycle. Public source attaches `auth_token` and
  renews via `/auth/refresh` with `refresh_token`, storing `access_token`,
  `refresh_token`, `expires_in`. Expiry is variable, not permanent. No durable
  PAT or cookie-only console alternative was verified; no new acquisition path
  or ambient-session fallback is introduced. Re-login remains necessary when
  existing safe refresh/recovery cannot restore the saved identity.
- Reuse choice before implementation: rename the existing 100xLabs adapter,
  protocol and provider to the shared Sub2API balance-pool check-in owner; wire
  both existing `100xlabs:daily-checkin` and new `linxi:daily-checkin` to it.
  The concrete contracts match, so duplicating the full transport/verification/
  confirmation implementation would create divergence. Registry labels and
  exact HTTPS origin allowlists remain independent; do not widen support to all
  Sub2API installations. No new site type or credential migration is needed.
- Preserve native timezone query and existing day-stable observation behavior.
  The native page advertises the Beijing daily boundary; the server's current
  status remains authoritative, not a locally predicted eligibility flag.
- Independent review identified an inherited grant-loss path: a successful POST
  followed by failed final GET previously dropped reward facts. Build awards
  before readback and retain the explicit mutation amount and free/paid wallet
  on the uncertain result. Completion still requires readback; no automatic
  replay is introduced. Missing/preview/duplicate rewards remain excluded.
- No new extension permission or browser API is introduced. Existing shared
  Turnstile transport owns browser-specific handling; this delivery targets Chrome.
- Validation choice: existing regression suites and actual Chrome build. No
  dedicated CDP profiles or debug browsers exist (`browser:cdp -- --list`), so
  authenticated extension detection, fresh grant, CAPTCHA and refresh remain
  explicitly unverified. Native Chrome UI readback and public sources do not
  substitute for them. A stock self-hosted Sub2API cannot establish this fork's
  check-in behavior; no matching backend source/version was disclosed.

## Capability and acceptance inventory

| Scope / group | Item | Outcome / evidence / remaining prerequisite |
| --- | --- | --- |
| Shared setup | Type, family, domains | Keep Sub2API; two independent saved origins; no proven alias relationship |
| Shared setup | Authentication | Native Bearer/refresh source confirmed; existing per-origin, per-account lifecycle reused; live renewal unverified |
| Shared setup | Native capability survey | Daily check-in only; adjacent grant/exchange actions explicitly excluded |
| Discovery/status | Candidate and read-only detection | `linxi:daily-checkin` registered only for both HTTPS origins; GET status, no discovery renewal; registry/discovery/feedback regressions passed |
| Discovery/status | Enabled, disabled, checked, unchecked, auth, unknown | Shared strict boolean parser and readback preserve outcomes; native fields source-confirmed; authenticated target responses unverified |
| Discovery/status | Day boundary | Native page/config: Asia/Shanghai; status query uses browser IANA timezone; actual midnight boundary unverified |
| Execution/rewards | Direct and verification-required claim | Shared balance-pool provider uses native DTOs; unknown blocks POST; fresh grant and CAPTCHA unverified live |
| Execution/rewards | Duplicate, uncertain, cancellation, stale intent | Shared strict-readback/non-repeat and intent guard reused; existing lifecycle/retry/discovery regressions passed |
| Execution/rewards | Reward amount and wallet | Only finite actual `reward_amount` with explicit new grant; free/paid preserved even if final GET fails; preview/points excluded; live award unverified |
| Controls/feedback | Detect/select/readiness/manual/scheduled/result/feedback | Registry/provider map/strict-readback analytics and GET feedback wired; existing UI/locale regressions passed; live controls unverified |
| Delivery | Checks | Initial 16 existing test files / 490 tests passed; after review fix, 8 existing files / 141 tests passed; compile, ESLint, rebuilt Chrome ZIP and integrity passed; no new UnitTest |
| Delivery | Hosted and extension UI acceptance | Native read-only UI and public source observed; extension detect/save/reopen, schedule controls, first grant, CAPTCHA and renewal remain to verify in authenticated dev browser |
| Delivery | Independent acceptance | Reviewer identified grant-loss P2; fixed and locally checked; targeted independent recheck unavailable (review service 503), so final independent closure remains unverified |
| Delivery | Docs/evidence/cleanup | Sync scoped usage guide across zh/en/ja; retain spec and local evidence; no public catalog type addition |

## Delivery and retention

- Implementation owners: shared `balancePoolCheckIn{,Protocol}.ts` and
  `sub2apiBalancePool.ts`; independent method metadata in `providers/registry.ts`.
  Existing 100xLabs ID and origin are preserved. No account storage change.
- Chrome build `.output/chrome-mv3` and distributable
  `.output/all-api-hub-4.11.0-chrome.zip` were regenerated. SHA256:
  `06b6210c3643e879ca48cc338274aa0e5ced0e07e827285aeae5f83388b7bc94`.
  Build completed with unrelated duplicate-import/dependency-directive warnings.
- Preserve this sanitized spec and scoped `.gitignore` in Git. Keep the eight
  public source/anonymous-response artifacts and `acceptance.md` local for review
  and future authenticated acceptance. Build outputs stay ignored. No material
  deletion, browser profile transfer, live claim or credential rotation occurred;
  native task-owned viewing tabs were closed. No remote push is performed.
