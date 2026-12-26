# Railway backend deployment

**Production BLOCKED.** Apply the [release checklist](production-checklist.md) before any rollout. A local synthetic rehearsal cannot establish the deployed DNS, TLS, proxy behavior, quota capacity, database grants or worker health.

The backend uses the local `@scaleup/storefront-theme` package. Railway must
therefore build from the repository root instead of isolating
`ecommerce-backend/backend`.

## Backend API service

Configure the Railway backend API service as follows:

- Root Directory: repository root (`/`) or empty
- Builder: Dockerfile
- Dockerfile Path: `/ecommerce-backend/backend/Dockerfile`
- Config File Path: `/ecommerce-backend/backend/railway.json`
- Custom Build Command: empty
- Custom Start Command: empty
- Healthcheck Path: `/api/health` (same readiness handler as `/api/ready`)

Remove `RAILPACK_INSTALL_CMD` and any manually configured npm install command.
The Dockerfile runs `npm ci --omit=dev` from the backend directory and includes
the shared theme package before dependency installation.

Use a clean build during authorized qualification after a builder change.

If the Railway UI still invokes Railpack, add this service variable:

```text
RAILWAY_DOCKERFILE_PATH=/ecommerce-backend/backend/Dockerfile
```

The build log must contain `Using detected Dockerfile`. If it still says
`railpack process exited`, the service is not reading the backend config or the
Dockerfile changes have not been pushed to the deployed Git branch.

## Worker service

Use the same repository root, candidate digest and Dockerfile with a **separate**
service configured from `/ecommerce-backend/backend/railway.worker.json`. This
descriptor starts `node workers/index.js` in `/app/ecommerce-backend/backend`
and checks `/ready`. The API descriptor uses a different health path. Keep
`WORKER_HEALTH_PORT` unset when the service assigns `PORT`. Keep the worker
probe private. The root `railway.json` contains only the shared build settings.

Set `NODE_ENV=production` separately for each service. Use separate restricted
`MONGO_URI` logins targeting the same explicit database. Never install migration
credentials on a runtime. Against an authorized replica, `npm run worker:check`
checks startup, schema and port binding without claiming jobs. Check queue
history and isolate unresolved actions before starting a full worker. Verify
its `/ready` and the API's `/api/worker-ready` heartbeat as well as successful
end-to-end jobs. The `/live` and `/api/live` probes only indicate liveness.

## Ingress and shared quotas

- Set exact public hostnames in `API_HOSTS`. Use the HTTPS API base ending in
  `/api` for backend `PUBLIC_API_URL`, Next `API_URL` and admin `VITE_API_URL`.
  Set the admin HTTPS origin in `ADMIN_APP_URL` and `NEXT_PUBLIC_ADMIN_URL`,
  and its login page in `NEXT_PUBLIC_ADMIN_PANEL_URL`. Restrict `CORS_ORIGINS`
  to approved additional HTTPS origins.
- Keep `PLATFORM_ROOT_DOMAIN`, `STOREFRONT_DOMAIN`, `VITE_API_DOMAIN`,
  `NEXT_PUBLIC_PLATFORM_DOMAIN` and `NEXT_PUBLIC_BASE_DOMAIN` aligned on the bare
  storefront root. Align `CUSTOM_DOMAIN_DNS_TARGET` and `VITE_CUSTOM_DOMAIN_DNS_TARGET`.
  Verify DNS, TLS, tenant routing and cache separation with the actual build.
- Verify trusted immediate proxy IP addresses before setting `TRUSTED_PROXY_IPS`.
  Check the effective Host, HTTPS protocol and forwarding headers for both
  application requests and health probes. Stop if the platform cannot preserve
  the required host and TLS identity. Never weaken the host checks to pass a probe.
- The production API requires `SFA_RATE_LIMIT_REDIS_URL` with authenticated TLS
  (`rediss://`), script permissions and separate service capacity, endpoint and
  credentials from the optional cache. Confirm shared counters across replicas,
  loss of readiness on outage, recovery and [client attribution](storefront-quota-attribution.md).

## Optional Redis cache

Set `REDIS_URL` in the backend API and worker service environments to the actual
connection URL for the same Redis service. Local development reads it from
`ecommerce-backend/backend/.env`. Do not put Redis credentials in Admin or storefront
public environment variables. The repository does not provision a Redis server.

An empty/missing value selects the backend's per-process memory cache. A configured
but unavailable Redis server produces cache misses; it does not start Redis or switch
to a separate local cache. API readiness checks MongoDB and shared rate-limit
operations. It does not check the optional cache.

Run this command inside each service's environment, from the backend directory:

```sh
npm run check:redis
```

Exit 0 confirms a successful connection and read-only PING/PONG check. Exit 1 means
Redis is unconfigured, unreachable, or incorrectly configured. The command does not
print the URL/credentials and does not write or delete cache entries. Restart the API
and workers after changing their environment variables. A local check does not prove
that a deployed process has the same configuration.
