# Production Checklist

## Before Deploy

- Confirm all production environment variables are present.
- Confirm `JWT_SECRET`, `CSRF_SECRET`, `REGISTRATION_OTP_SECRET`, `SMS_OTP_SECRET`, `PASSWORD_RESET_SECRET`, `ORDER_ACCESS_TOKEN_SECRET`, `STOREFRONT_PROXY_SECRET`, Cloudinary secrets, mail provider keys, and courier credentials are present and not committed.
- Configure `EMAIL_USER=confirmation@scaleup.codes` with `EMAIL_PASS` (or a verified Resend sender) for registration confirmations.
- Configure `SUPER_ADMIN_EMAIL` so new-shop registrations and subscription payment submissions notify the platform owner.
- Confirm `ADMIN_APP_URL` and `PLATFORM_ROOT_DOMAIN` generate the correct links in vendor welcome email/SMS messages.
- Run backend tests.
- Run admin lint/build.
- Run storefront lint/build.
- Confirm MongoDB backups are enabled.
- Confirm Cloudinary account access and billing are healthy.

## First Super Admin on a fresh database

Open an interactive terminal in the deployed backend service and run `npm run bootstrap:super-admin` from the backend package directory. The command displays the connected database host and name. Check that target before entering the administrator's email, full name, and a new password of at least 12 characters. Password entry is hidden. The command uses the backend's MongoDB connection and requires transaction support.

Sign in on the production admin site's `/login` page. To add another administrator, use **Roles & Permissions → Invite a Super Admin**. The bootstrap command stops if a Super Admin already exists, including a suspended or legacy Super Admin.

## Health Checks

- API: `GET /api/health`
- Admin app loads and can log in.
- Storefront loads for an active tenant.
- Store Builder saves and storefront reflects changes.
- Checkout creates an order.
- Mail provider can send OTP and order emails.
- Pathao sync worker is running if courier sync is enabled.

## Runtime Processes

- Web API: `npm start`
- Worker: `npm run worker`
- Analytics rollup: `npm run rollup:analytics`

## Rollback

- Keep the last known good deployment available.
- Roll back app code first.
- Roll back database migrations only with a tested restore plan.
- Do not delete legacy NID URLs automatically; private NID migration is lazy and reversible.
