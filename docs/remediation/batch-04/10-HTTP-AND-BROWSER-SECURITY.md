# 10 · HTTP and browser security

EA-09, EA-29, EA-37 and EA-38 have local evidence. Production acceptance remains blocked. Paths under the backend refer to `ecommerce-backend/backend`.

## Ingress contract

| Boundary | Enforced behavior | Deployment verification still needed |
|---|---|---|
| API | `middlewares/httpSecurity.js` validates the Host authority, request scheme, Origin and forwarded metadata before parsing a body. In production it accepts HTTPS on port 443 for `api.<PLATFORM_ROOT_DOMAIN>` or exact `API_HOSTS` entries. | Check actual public host names, TLS termination, health probes and reverse proxy behavior. |
| Reverse proxy | Express trusts no proxy by default. `TRUSTED_PROXY_IPS` accepts explicit IPs only. A trusted final hop must replace forwarded metadata with a single value. Conflicting host, protocol, port, multiple hops and untrusted forwarding headers fail closed. | Verify source IP restrictions and header replacement at each deployment boundary. Never expose the application listener as a second public ingress. |
| Browser origins | Production credentialed CORS uses literal HTTPS origins in `CORS_ORIGINS` and `ADMIN_APP_URL`. Use canonical origins without trailing slash or paths. Wildcards, IP literals, local development hosts and LAN addresses fail production configuration. Development supports local frontend ports and explicitly configured test origins. | Review the whole list, including ownership, DNS and subdomain takeover risk. Never enumerate tenant sites as administrative origins. |
| Storefront | Browser clients use same-origin `/api`. The Next.js proxy accepts declared method and path combinations. Unsafe requests need matching Origin and host. It constructs a new header set and forwards only named cookies and request headers. No caller authorization, routing claims, redirects or arbitrary upstream cookies pass through. | Use a trusted HTTPS `API_URL` ending in `/api`. Verify the actual Next.js host and Origin mapping, CDN caching and custom-domain HTTPS routing. |
| Tenant | The forwarding MAC covers host, timestamp, method, path and query. The API accepts only fresh signatures, then checks the route and current tenant. Custom domains require current ownership, routing, plan and shop availability. | Use an independent high-entropy `STOREFRONT_PROXY_SECRET` of at least 32 bytes on both servers. Coordinate replacement. An old or missing secret interrupts forwarding and requires a coordinated rollback or update. |

A forwarded signature attests to routing. It does not grant a user role or substitute for a valid session, CSRF protection or operation-level authorization. The edge must discard client-supplied forwarding headers, cap bodies and enforce request deadlines. Merchant domains use their same-origin proxy so the browser never needs a platform-wide shared cookie.

## Browser state

- Session and CSRF cookies are host-only and HttpOnly. The production cookie policy uses Secure, SameSite=None and Partitioned. Local HTTP tests use Lax. Checkout-specific cookies retain their individual paths.
- A dedicated high-entropy `CSRF_SECRET` of at least 32 bytes signs a timestamp, nonce and session binding. A token expires after two hours. The API reuses an unexpired matching cookie across tabs and marks issuance private and non-cacheable. A key change invalidates earlier tokens.
- Both clients use `packages/http/browser.mjs`. A structured `403 INVALID_CSRF` from pre-handler middleware permits one refresh and one retry within the same session. Concurrent writes share a token request. Authorization denials, connection failures, cancellations, session changes and ambiguous results do not authorize automatic replay.
- Explicit identity changes supersede earlier session reads. A late anonymous response cannot replace a newer sign-in. A network failure leaves a visible session warning and retry option. Sign-out failure does not report success.

## Verification and residual gates

The Node 22 unit tests cover production configuration, malformed proxy metadata, proof expiry and rotation, method and header projection, and session ordering. The isolated replica test `http-security.integration.test.js` checks host, method, path, tenant and domain ownership through HTTP, including loss of verification. `http-boundary.browser.cjs` used real local Chrome on separate origins, exercised two concurrent writes after a key change, verified exactly one committed transition, and confirmed an unapproved origin could not read a token. `actor-workspaces.browser.cjs` checks cookie issuance only after workspace selection and customer suspension and reactivation.

The local browser journey uses loopback HTTP. It cannot establish production HTTPS cookie partitioning, public DNS or CDN behavior, multiple device interoperability, cross-browser privacy controls, or a deployed proxy's client-IP semantics. Rehearse with operator-approved hosts, an isolated TLS environment, verified merchant test domains, and supported browsers before release. Preserve the previous secret securely during rollback. Never restore an unreviewed wildcard policy or turn off verification to recover availability.
