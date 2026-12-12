# Entitlement and action policy

The server starts with the current linked account and membership or a separate platform grant. A session or an admin menu cannot supply commercial eligibility. subscriptionAccessResolver evaluates the actual term and independent holds. The subscriptionFeatures registry and planAccessService compute effective features using that decision, plan settings and shop overrides. A missing subscription cannot be manufactured by a protected read. New purchases and recommendations require a live catalog definition. A historical label alone cannot authorize a new purchase.

|Surface|Required checks|Behavior on loss of eligibility|
|---|---|---|
|Guest and signed-in checkout|Validated storefront, proof, current commercial term, active plan identity, applicable sale and coupon features, eligible items and conditional writes|New orders denied. Actor-bound resolution of an accepted checkout remains available.|
|Catalog, import and scheduled publication|Vendor identity and resource grant, commercial access, catalog or publication capability, owned media and capacity|No new slots. Excluded products stay archived. Suppressed publication cannot turn an archive into Draft.|
|Inventory|Inventory permissions for operational movement and stock. Revenue also requires analytics permission and feature. Top products require inventory read, analytics permission, analytics and dashboardTopProducts. Low stock requires the alert feature.|Paid reports denied even by direct API. Movement and adjustment history remain operational views.|
|Staff invitation and reactivation|Current inviter, tenant, subscription and seat capability at acceptance or activation|An invitation is not a committed seat. Denied acceptance rolls back identity creation.|
|Admin and Store Builder|Current capability responses drive navigation. Existing backend feature and section checks remain authoritative. Admin plan cards and upgrade suggestions omit unavailable plans.|Client flags cannot authorize a save. The merchant can still inspect scoped billing recovery.|
|Custom domain|Verified mapping, current customDomain feature, shop and host policy|A disabled mapping cannot become an alternative entitlement. The platform subdomain still runs the same sale decision.|
|AI|Actor grant, plan feature, merchant generation allowance, explicit independent spending policy|No approved spending configuration means no provider admission.|
|Queued work|Active lease, tenant, action and current permissions or an accepted obligation|A renewal revision by itself cannot cancel a job. An ineligible action is held or suppressed along with applicable resource state.|
|Billing, tracking and returns|Explicit action in the [obligations matrix](07-EXISTING-ORDER-OBLIGATIONS.md) plus existing tenant, ownership and proof checks|No general commercial access through recovery. Independent restrictions continue to apply.|

The existing tier order is Beginner, Starter, Growth and Pro. Product limits in the canonical definitions are 25, 100, 500 and unlimited. Live plan configuration can supply reviewed limits. Unlimited commercial credits do not confer unlimited provider spending. The offer matrix, 45-day trial and existing grace rules remain unchanged.

Direct report, cancellation and cursor cases are in [plan-work](../../../ecommerce-backend/backend/tests/integration/plan-work.integration.test.js). Billing, seat, cross-tenant and worker tests supplement these checks. Historical plan aliases or missing links, legacy restriction adjudication, domain propagation and edge configuration remain release dependencies. This matrix does not certify every deployment or every indirect access.
