# Architecture and service boundaries

The repository is a multi-application project without a root workspace manifest. The deployable backend is nested under `ecommerce-backend/backend`. Documentation and UI also use the name Scaleup. Deployment, domain and cookie policies need to account for this naming. There are three application installations, two local packages and a separate worker entry point sharing the API codebase.

## Runtime map

```mermaid
flowchart LR
    Shopper[Shopper on tenant or custom domain] --> Next[Next 16 App Router]
    Owner[Merchant and staff] --> Vite[Vite 8 React 19 dashboard]
    Operator[Platform and support roles] --> Vite
    Vite -->|credentials and CSRF| API[Express 5 API]
    Next -->|SSR and same-origin API proxy| API
    Next -. optional direct browser API .-> API
    API --> Identity[JWT and live account, user, membership]
    API --> Tenant[Store host and public selectors]
    Identity --> Domains[Commerce, billing, content and support services]
    Tenant --> Domains
    Domains --> Mongo[(MongoDB via Mongoose 9)]
    Domains --> Cache[(Redis or process memory)]
    Domains --> Media[Cloudinary and Sharp]
    Domains --> AI[OpenAI]
    Mongo -->|job leases and schedules| Worker[Node worker]
    Worker --> Mongo
    Worker --> Mail[Email and SMS providers]
    Worker --> Courier[Pathao and REDX]
    Domains --> Courier
    Domains --> Mail
    Mail -->|Resend signed event| API
    Theme[storefront-theme] --> Domains
    Theme --> Renderer[storefront-renderer]
    Renderer --> Next
    Renderer --> Vite
```

```mermaid
sequenceDiagram
    participant Browser
    participant Store as Next storefront
    participant API as Express
    participant DB as MongoDB
    participant Worker
    Browser->>Store: Open tenant host
    Store->>API: Resolve store and read published revision
    API->>DB: Shop, verification, access and catalog
    API-->>Store: Published settings and effective products
    Browser->>API: Checkout via proxy or direct client
    API->>DB: Transaction for proof, stock, order, consent, receipt and logs
    DB-->>API: Commit result
    API-->>Browser: Order confirmation
    Worker->>DB: Claim durable work
    Worker->>Worker: Deliver mail or submit separately queued courier job
```

The second diagram illustrates a successful path. A courier job requires a separate merchant action. The guest and authenticated flows differ in identity, validation and replay. Notifications outside the commit are not all durable (CO-41).

## Implementation map

| Boundary | Evidence | Assessment |
|---|---|---|
| Storefront | `ecommerce-storefront/src/proxy.js`, `src/app/[subdomain]/layout.jsx`, `src/lib/storefrontServer.js`, `src/app/api/[...path]/route.js` | Host rewrite, SSR, metadata and a general proxy. Shared identity works differently with direct API and custom domains. |
| Dashboard | `ecommerce-admin/src/App.jsx`, `src/api/api.js`, `src/pages/dashboard/` | Client-side router, permissions, hooks, builder and merchant tooling. Platform roles share this app. Backend decisions must remain authoritative. |
| Theme contract | `packages/storefront-theme/index.cjs`, `effective.cjs`, `capabilities.cjs`, `prebuilt.cjs` | Common normalization, defaults, effective settings and presets across CommonJS and ESM. |
| Presentation | `packages/storefront-renderer/index.jsx`, `presentation/`, `reference/`, `normalizeProduct.js` | Shared markup and media logic. The client adapters still supply different data, actions and persistence semantics. |
| API | `app.js:107-187`, 25 router files, 44 controller files, 13 middleware files | One process serves sessions, storefront, administrative, platform and integration workloads. 24 routers are reachable. |
| Persistence | `config/db.js`, `models/`, `services/` | Shared collections, 73 exported models, embedded subdocuments and selective transactions. Scope is applied at many call sites. |
| Async execution | `workers/index.js:167-262`, `services/workers/` | Durable jobs and schedule sweeps share execution capacity. Redis is optional caching, not the job source of truth. |
| Deployment | `railway.json`, nested Dockerfile and Railway settings, both Vercel descriptors, `.github/workflows/ci.yml` | Repository-root context needed for local packages. Infrastructure outside the checkout remains unknown. |

Backend paths are relative to `ecommerce-backend/backend/` unless explicitly rooted. [Lockfile details](dependencies.md) cover five lockfiles. Two empty locks at the root and intermediate backend directory do not define deployable packages. Dependencies include React 19.2.5 in admin and 19.2.4 in storefront. Shared packages are linked by file paths. Vite explicitly aliases and deduplicates React while Next has distinct bundler aliases. Test both consumers whenever shared exports change.

## Maintainability review

The [import graph](imports.md) records three DFS back edges. Two close through verification, notification and feature or subscription resolution. Feature loading is deferred in `services/notificationService.js:27`. The third connects plan access and subscription usage, which defers its reverse lookup at `services/billing/subscriptionUsageService.js:7`. Deferred calls reduce initialization risk. No import-time failure was attributed to these edges. Extract a pure policy projection and inject it at the orchestration layer. Preserve a single source of truth for billing state.

The import review flags unused candidates such as the empty checkout model, AbandonedCart, older account and product UI, skeleton components and builder registries. A literal-import scan cannot exclude dynamic consumers. Confirm usage with release bundle coverage before deletion. The disconnected purchase-order router is verified separately (EA-22). The nested provider in EA-34 is active.

The most expensive duplication occurs where behavior diverges. Maintain one checkout service behind separate identity adapters (CO-02–06), one state-transition policy for dispatch and returns (CO-10–17), one financial definition (CO-18, CO-49), and a versioned theme publish contract (EA-17, FE-27–31). Keep the existing modular application until workload measurements justify a different deployment boundary. Split worker scheduling and slow provider workloads first. An early move to independent commerce services would complicate the existing Mongo transactions.

The API, shared database, job polling process, domain registry and optional external providers each affect multiple tenants. Classify critical dependency loss through [operations](11-PRODUCTION-READINESS.md) and [scale](09-PERFORMANCE-SCALABILITY.md). The architecture can support a limited cohort after fixes. The current code does not demonstrate a safe tenant ceiling.
