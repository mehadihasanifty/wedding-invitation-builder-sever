# Wedding Invitation Builder API
Express 5 and TypeScript API. Requires Node.js 20+, npm, and MongoDB. Copy `.env.example` for a fresh setup; the existing `.env` is preserved. `MONGODB_URI` is required; `PORT` defaults to 5000 and `CLIENT_ORIGIN` to http://localhost:3000.

- `npm run dev` — reloadable development server
- `npm run build` — compile to `dist/`
- `npm start` — run compiled server
- `npm run typecheck` — TypeScript check
- `npm test` — Better Auth and protected API integration tests

The process connects to MongoDB before listening. Health endpoint: `GET /api/health`.

## Environment variables

| Variable | Purpose | Required |
| --- | --- | --- |
| `NODE_ENV` | `development`, `test`, or `production`; production enforces HTTPS origins and required providers/admin setup. | No; defaults to development |
| `PORT` | HTTP listen port. | No; defaults to 5000 |
| `MONGODB_URI` | Private MongoDB/Atlas connection string. | Yes |
| `CLIENT_ORIGIN` | Exact frontend origin allowed by credentialed CORS. | No; defaults to `http://localhost:3000` |
| `BETTER_AUTH_URL` | Public API origin used by Better Auth. | No; defaults to `http://localhost:5000` |
| `BETTER_AUTH_SECRET` | Private Better Auth signing/encryption secret, at least 32 characters. | Yes |
| `ADMIN_USER_IDS` | Comma-separated trusted Better Auth IDs. Required in production. | Production only |
| `TRUST_PROXY_HOPS` | Exact trusted reverse proxy count. | No; defaults to `0` |
| `COOKIE_SAME_SITE` | `lax`, `strict`, or `none`; `none` requires production HTTPS. | No; defaults to `lax` |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Server-only media provider credentials; set all or none. Production requires them. | Production only |
| `RESEND_API_KEY`, `EMAIL_FROM` | Server-only transactional email credentials/sender. Configure together. | Optional in development; production requires both |

Keep secrets in the deployment secret manager, never in `NEXT_PUBLIC_*`, source control, or logs. See [OPERATIONS.md](./OPERATIONS.md) for deployment, monitoring, backups, restore drills, incident response, and rollback steps. Production provider settings and backups are not verified by a local build.
# Authentication configuration

Better Auth is served by Express at `BETTER_AUTH_URL` (default `http://localhost:5000`). Set `BETTER_AUTH_SECRET` to a private random value of at least 32 characters. `CLIENT_ORIGIN` must match the frontend origin and the browser client sends credentials.

Transactional email uses the server-only Resend integration. Configure both `RESEND_API_KEY` and a verified-domain `EMAIL_FROM` to enable verification, password recovery, welcome/security messages, invitation lifecycle notices and RSVP owner alerts. Account recovery remains handled by Better Auth. Delivery errors are logged without recipient addresses, tokens or email content and do not roll back invitation/RSVP operations. Repeated invitation edits are deduplicated to one update notice per UTC day; Resend idempotency keys guard repeated provider requests. Account profile settings let each user opt out of invitation and RSVP notices. Automated tests disable the provider transport so they never send real email.

## Production checklist

- Set `NODE_ENV=production`, HTTPS `CLIENT_ORIGIN` and `BETTER_AUTH_URL`, a unique random `BETTER_AUTH_SECRET` (32+ characters), `MONGODB_URI`, all Cloudinary credentials, and both Resend settings. Production starts fail closed if those services or an admin ID are missing.
- Set `ADMIN_USER_IDS` to comma-separated Better Auth user IDs. Create and verify the initial account in a controlled pre-production setup, then add its immutable user ID to the production environment. Never grant admin based only on an email address.
- Set `COOKIE_SAME_SITE=none` only when the frontend and API are cross-site; HTTPS is required. Same-site deployments should keep `lax`. Set `TRUST_PROXY_HOPS` to the exact trusted reverse-proxy count when deployed behind a proxy; leave it at `0` when directly exposed.
- Authentication mutations are rate-limited. Public RSVP and view routes have separate limits. The default limiter store is process-local; use a shared rate-limit store before running multiple backend instances.
- Verify `/api/health`, registration and email verification, password recovery, invitation CRUD, publishing/unpublishing, media upload/delete, RSVP and owner-only guest/analytics routes after deployment. Configure external uptime monitoring and error monitoring for the deployment; this repository does not provision those accounts.

Admin APIs are mounted at `/api/admin` and the restricted UI is `/admin`. They provide platform counts, searchable user review, suspension/restoration, and template draft creation/editing/publish/unpublish/archive controls. User deletion is intentionally not provided by this first admin interface.

# Media uploads

Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET` in the server `.env` to enable media uploads. The API accepts authenticated multipart uploads at `/api/media/upload`; it enforces per-purpose file limits and signatures before sending files to Cloudinary through its server SDK. The Cloudinary API secret and upload signing credentials never reach the browser. Uploads are recorded in MongoDB with their owner, Cloudinary asset/public IDs, format, size and image dimensions.

Limits: JPEG, PNG and WebP images up to 10 MB (12 MB for a cover); MP3, M4A, OGG and WAV audio up to 20 MB. Audio is stored as Cloudinary `video` resources. The API returns `503` for media upload/delete operations until all three Cloudinary variables are configured.
