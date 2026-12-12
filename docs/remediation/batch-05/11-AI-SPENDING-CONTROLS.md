# AI spending and request identity

**Paid AI remains disabled for this release.** No operator-approved monetary ceiling, provider price guarantee or production credentials were supplied. All checks used synthetic inputs, isolated MongoDB and SDK doubles. No remote model, research tool or billable call was used.

## Controls

PL-25 updates the request hash contract. The normalized body includes image URLs and explicit ordering, and the fingerprint records the actor, feature and ordered SHA-256 content digests and MIME types of both image upload fields and the single-file fallback. A different input under the same operation ID returns AI_REQUEST_INPUT_CONFLICT. The provider adapter additionally records a digest of the effective prompt, images, schema, model and generation settings. A prior incompatible hash cannot grant a new dispatch. Existing operation storage and successful replay retention remain bounded. A replay reads the original accepted result, without fetching remote image bytes again.

PL-26 separates strict preflight from runtime availability. Run node scripts/checkAiConfig.cjs with the approved deployment environment injected. It exits nonzero on invalid configuration or accounting v2 without credentials and explicit spending policy. At runtime malformed optional settings disable AI. They cannot take unrelated commerce services or worker timers down. The platform health signal distinguishes invalid configuration, a disabled budget, unconfigured credentials and unmet cutover requirements.

PL-27 keeps the weekly successful-generation credit contract independent from spending. The [admission service](../../../ecommerce-backend/backend/services/ai/spendBudget.js) writes the platform and tenant counters and the fenced attempt ledger in a single snapshot transaction with majority acknowledgement. It updates platform first, then tenant, then attempt, with no parallel work on the session. Limits apply even if the commercial plan allows unlimited success credits. A rejected or ambiguously acknowledged admission never authorizes an SDK call.

|Event|Successful-generation credit|Cost exposure and concurrency|
|---|---|---|
|Before admission|Existing per-operation reservation|No provider work without configured limits and a ledger claim|
|Research, draft or repair|One shared operation credit|Charge a separate worst-case ceiling per phase before starting it. Enforce both in-flight limits.|
|Accepted complete provider result|Consume the credit once|Keep all admitted charges. Release a slot only on durable settlement of that attempt.|
|Mixed output, deterministic result, refused or failed attempt|Release according to existing policy|No spending refund. Missing or incoherent usage cannot authorize repair or another phase.|
|Timeout, uncertain completion, missing acknowledgement or worker interruption|Recover the operation and quota receipt under the original deadline and fence|Keep the charge and unresolved slot. Retain the unresolved attempt for controlled review. No automatic replay or timer-based capacity release.|

## Configuration and operations

AI_ACCOUNTING_VERSION defaults to 0. Leave AI_SPENDING_POLICY empty and omit OPENAI_API_KEY until separately qualified. A future paid configuration requires an explicit policy object with approved set to true and model exactly matching OPENAI_MODEL. All numeric values are positive safe integers.

|Field|Meaning|
|---|---|
|tenantMicros, platformMicros|Cumulative limits in millionths of one USD, with tenant no greater than platform|
|tenantConcurrency, platformConcurrency|Maximum simultaneous or unresolved attempts. Tenant maximum 16, platform maximum 256, tenant no greater than platform. Existing operation limits still apply.|
|researchMicros, draftMicros, repairMicros|Separate approved worst-case amounts covering the entire attempt, including provider input, images, output, research tools and relevant fees|

No implicit renewal or rolling reset exists. The counters survive a process restart, quota-period rollover, billing upgrade and expiry of old successful results. A policy edit changes the ceiling without erasing exposure. Do not clear counters to increase capacity. The provider's actual invoice remains unknown. Compare the operator view of cumulative exposure, unresolved attempts and reported token counts to authorized provider billing records before changing limits. Reconcile the original operation and provider acknowledgement before any separately approved manual resolution. No force-release endpoint was added.

The [008 migration](../../../ecommerce-backend/backend/migrations/008-capacity.json) adds the AiSpendBudget collection and updatedAt index. Production adoption requires an inventory of earlier unresolved attempts and costs, an approved opening exposure for both scopes, separate secret custody, compatible backups, signed-off worst-case pricing for all effective model inputs and a provider-side hard stop. The application cannot establish a remote price guarantee. No historical data was changed. Use zero paid traffic until those steps are complete.

## Evidence

The [integration cases](../../../ecommerce-backend/backend/tests/integration/ai-attempt-budget.integration.test.js) cover actual multipart replay and conflicts, cumulative tenant and platform exhaustion, concurrent admission, unknown outcomes, rollback, missing usage, failed responses, three separate phases and zero-dispatch denial. The [unit cases](../../../ecommerce-backend/backend/tests/worker-runtime.test.js) cover actor and file identity and malformed optional configuration. Prior accounting, preference, HTTP and SDK adapter suites remain in the [full regression record](12-REGRESSION-VERIFICATION.md). Synthetic ceilings in fixtures are test data only. Independent review, production policy and provider verification remain outstanding.
