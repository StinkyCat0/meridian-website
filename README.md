# Meridian Website

[![CI](https://github.com/StinkyCat0/meridian-website/actions/workflows/ci.yml/badge.svg)](https://github.com/StinkyCat0/meridian-website/actions/workflows/ci.yml)
[![CodeQL](https://github.com/StinkyCat0/meridian-website/actions/workflows/codeql.yml/badge.svg)](https://github.com/StinkyCat0/meridian-website/actions/workflows/codeql.yml)
[![PR review](https://github.com/StinkyCat0/meridian-website/actions/workflows/pr-review.yml/badge.svg)](https://github.com/StinkyCat0/meridian-website/actions/workflows/pr-review.yml)

The public Meridian Studios site and the customer-facing API behind it. The marketing site, demo
sites, account login, password reset, contact form, and support chat live here. Staff operations
live in [`meridiancrm`](https://github.com/StinkyCat0/meridiancrm); the two repositories talk over a
small, documented HTTP contract instead of sharing a database or source tree.

| Package    | Purpose                                                                |
| ---------- | ---------------------------------------------------------------------- |
| `apps/web` | React 18 + Vite + Tailwind single-page site.                           |
| `apps/api` | Express 5 + MongoDB API: auth, email verification, contact, live chat. |
| `docs`     | Architecture, integration contract, deployment, and review standards.  |

## Quickstart

Requirements: Node.js 22+ and MongoDB running locally.

```bash
npm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
# edit apps/api/.env: set MONGO_URI, a 32+ character JWT_SECRET, and PORT=2100
# (port 2000 belongs to the PM2 production API)
# also set in apps/web/.env.local:
#   VITE_API_PROXY_TARGET=http://127.0.0.1:2100
npm run dev
```

- Web: http://localhost:5173
- API: http://localhost:2100/api
- Health: http://localhost:2100/api/health
- Tests: `npm test` (uses `TEST_MONGO_URI`, defaults to a disposable local database)

**Port 2000 is reserved for the PM2-managed production API.** A local Mongo-backed dev process must
never bind it. `apps/api/server.js` refuses to start when `NODE_ENV` is not `production`, `PORT` is
2000 and `MONGO_URI` points at a local MongoDB (`ALLOW_LOCAL_PORT_2000=1` overrides, and should not
be used on a host that also serves production). Run the local API on `PORT=2100` and point Vite at
it with `VITE_API_PROXY_TARGET=http://127.0.0.1:2100`.

Vite proxies `/api`, `/socket.io`, and `/uploads` to the API in development (target overridable via
`VITE_API_PROXY_TARGET`). Production serves the built SPA from nginx and proxies the same paths to
the API, so the browser uses same-origin URLs and no CORS or API host needs to be configured.
nginx returns `404` for the public `/api/studio` path: the Studio service API is server-to-server
only and is called by the CRM over loopback.

## The login boundary

The MongoDB `User` schema in `apps/api/models/User.js` remains the identity record for public and
customer accounts. It is the schema that already exists in production; this repository preserves its
fields and adds only the methods the routes need.

The CRM keeps its own workspace members and roles in its own database. Integration is opt-in:

- **Website leads:** the API can forward contact submissions to the CRM lead pipeline with a shared
  server-to-server secret (`CRM_INTAKE_URL`, `CRM_INTAKE_SECRET`).
- **Staff SSO:** a verified website user explicitly granted `access.canAccessCrm` receives a JWT
  that the CRM can exchange for a CRM session (`WEBSITE_JWT_SECRET`). CRM roles are always read from
  the CRM database; the website token never grants a role.

Neither bridge is required to run the site. See [docs/INTEGRATION.md](docs/INTEGRATION.md).

## Website login

`/login` remains the Meridian website identity form: it posts to `POST /api/auth/login`, so MongoDB
users, bcrypt hashes, JWT expiry, lockouts, and verification work exactly as before. After a
successful sign-in, a verified account with `access.canAccessCrm` is redirected through the
one-time CRM handoff; customers continue to `/dashboard`. This is the only CRM sign-in page.

For local development, `npm run seed:demo -w @meridian/website-api` creates
`demo@meridian.studio` / `Meridian2026!` (admin, CRM access) and `member@meridian.studio` /
`Meridian2026!` (staff, CRM access). Set `VITE_DEV_LOGIN_EMAIL` and `VITE_DEV_LOGIN_PASSWORD` in
`apps/web/.env.local` to render the development-only **Use dev account** button.

## CRM Studio service API

The CRM's Studio admin surfaces call this API server-to-server under `/api/studio/*` with an
`x-meridian-studio-token` header. Set `STUDIO_API_TOKEN` (32+ characters) and `CRM_URL` in
`apps/api/.env`; the routes answer `503` until the token is configured, and the one-time login
handoff is `POST /api/auth/crm-handoff`. Public demo visit counters live at `/api/demos`.

For local demo data (users, rooms, messages, inquiries, and visit counts):

```bash
npm run seed:demo
```

The seed is idempotent and refuses `NODE_ENV=production` or a non-local MongoDB unless
`SEED_DEMO_ALLOW_REMOTE=1`.

Production must use a managed MongoDB URI with TLS, a dedicated `readWrite` user on the `meridian_studio`
database, and a provider IP allowlist. Set it without echoing it or writing shell history:

```bash
scripts/set-mongo-uri.sh   # prompts with hidden input, rewrites apps/api/.env mode 600
```

The script replaces only the `MONGO_URI` line. Never paste the URI into chat, an issue, a commit, or
a command line. Allowlist the host's current egress IP (`66.253.149.97` at the time of writing; check
`curl -fsS https://api.ipify.org`) in the database provider. Verify without printing the URI:

```bash
NODE_ENV=production npm run verify:mongo -w @meridian/website-api
```

The script rejects localhost and non-TLS production URIs, then pings the database. Take a provider
snapshot before the first write. Do not run the demo seed against production.

## Commands

| Command                | Use                                              |
| ---------------------- | ------------------------------------------------ |
| `npm run dev`          | API and Vite in watch mode.                      |
| `npm run build`        | Production web build in `apps/web/dist`.         |
| `npm start`            | Start the API from `apps/api`.                   |
| `npm test`             | API tests against a disposable MongoDB database. |
| `npm run seed:demo`    | Local-only idempotent demo data for Studio.      |
| `npm run verify:mongo` | Safe production Mongo host/auth/TLS/ping check.  |
| `npm run lint`         | ESLint over the web app.                         |
| `npm run verify`       | Lint, API tests, and the web build in one gate.  |
| `npm run deploy`       | Build, publish to nginx, restart the API.        |

## Safety

- Never commit `.env` files. `.gitignore` excludes them; `.env.example` holds placeholders only.
- Passwords are bcrypt hashes; tokens are scoped, expiring JWTs; auth and contact endpoints are
  rate limited. Report vulnerabilities per [SECURITY.md](SECURITY.md).
- The web build is static. The API is the only process that reads MongoDB or sends email.

## Live topology and collaboration

The repository `main` branch is the source of the live services:

| Piece       | Live value                                                                                    |
| ----------- | --------------------------------------------------------------------------------------------- |
| Public site | `https://meridianstudios.org` (Cloudflare Tunnel -> nginx)                                    |
| Web root    | `/usr/share/nginx/meridianstudios.org`                                                        |
| API         | PM2 `meridian-backend`, `/home/ssourin/meridian-project/apps/api/server.js`, loopback `:2000` |
| Database    | MongoDB Atlas database `meridian_studio` (credentials only in host `.env`)                    |
| Email       | Zoho SMTP; `EMAIL_ENABLED=true` only in the host `.env`                                       |
| CRM         | `https://crm.meridianstudios.org`                                                             |

Secrets and production data are intentionally not in Git. Copy `.env.example` for local work, use a
disposable local MongoDB (`npm run seed:demo` refuses production), and never point a dev process at
port 2000 or the production database. The live host paths above are documented for operators; a
collaborator only needs the repo, Node 22, and local MongoDB to develop.

`main` requires a pull request, the `Web lint and build`, `API tests`, CodeQL, and `PR review`
checks, and resolved conversations. `KevMarin1` has a pending write invitation. Do not merge a PR
with failing checks; use `scripts/push-workflow-branch.sh` for changes under `.github/workflows`
because the maintainer PAT lacks the workflow scope.

The CRM calls `POST /api/studio/mfa-email` to deliver email MFA codes; see
[`docs/INTEGRATION.md`](docs/INTEGRATION.md). nginx/PM2 templates are under [`deploy/`](deploy/) and
must be applied on the host manually with `nginx -t` (see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)).

## License

Proprietary. See [LICENSE](LICENSE).
