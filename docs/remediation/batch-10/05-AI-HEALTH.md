# AI usage review after the reporting window

**Production BLOCKED. Staging BLOCKED. PL-27 remains IN_PROGRESS.** No paid pilot, provider request, budget change or release of held capacity is authorized by this report.

## What changed

The [intake review](01-HOLD-REVIEW.md) identified a gap between two reporting periods. The provider attempt summary covers operations created within 24 hours. A request can leave that window while [the platform budget](../../../ecommerce-backend/backend/services/ai/spendBudget.js) still holds its slot. The previous health state could report no recent attempts or a later successful response without flagging that hold.

The [health service](../../../ecommerce-backend/backend/services/ai/aiHealthService.js) now checks the existing platform budget read independently of provider activity and overdue operations. It keeps the same four reads, each with a two-second query limit. [Platform Settings](../../../ecommerce-admin/src/pages/superadmin/SuperAdminPlatform.jsx) displays the state and four separate counts under the existing `platform.settings.manage` permission.

| Signal | Interpretation |
| --- | --- |
| In progress or held | Number of occupied platform slots. This includes normal work in progress and can include a handoff whose final outcome was never recorded. |
| Recorded unknown outcomes | Cumulative count of attempts recorded with an uncertain outcome in the platform budget. |
| Overdue operations | All version 2 operations past their deadline that are still reserving, in progress or awaiting settlement. A reservation may stop before any spending is authorized. |
| Unknown outcomes in the last 24 hours | Uncertain provider attempts on operations created in the recent window. The summary is limited to the configured provider. |
| `spending.reviewRequired` | Any of the four counts is positive. This sets `needs_attention` when configured. Invalid configuration, missing credentials, disabled budget or incomplete accounting cutover retain their own state while the review flag remains visible. |

The counts can overlap. Never add them together. Refresh after current requests finish. Escalate remaining holds or overdue operations to the AI and finance owners. Keep uncertain requests on hold. Missing token reports in the 24-hour summary and cumulative exposure alone cannot establish a provider charge. Provider cost stays unknown. No attempt identifiers appear in the response.

The budget is initialized on first use. A missing row retains the previous zero-count behavior. Malformed counters or a failed read produce unavailable telemetry. The reads do not share one snapshot. Neither an empty view nor unavailable telemetry establishes that historical charges have been reconciled. Owners still need independent evidence for billed usage, model, tools, images and approved ceilings before considering a paid pilot.

## Local verification

The [seven synthetic tests](../../../ecommerce-backend/backend/tests/ai-health-holds.test.js) cover a retained unknown, an unclosed slot alongside a later response, a disabled budget with a hold, a disabled budget with an overdue operation before spend admission, a recent unknown with empty durable counts, settled exposure and malformed telemetry.

The [isolated integration fixture](../../../ecommerce-backend/backend/tests/integration/ai-attempt-budget.integration.test.js) seeds a 25-hour-old unknown attempt and checks that a platform operator sees the hold, a vendor receives a denial, the recent counters stay empty and the budget row stays unchanged. Run these commands from the isolated backend directory with the approved disposable MongoDB binary available to the second command.

```sh
node --require ../../scripts/verification/local-only.cjs --test tests/ai-health-holds.test.js
node scripts/runIsolatedMongo.cjs ai-attempt-budget.integration.test.js ai-http.integration.test.js
```
