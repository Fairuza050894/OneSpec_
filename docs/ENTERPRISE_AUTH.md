# OneSpec SDLC Studio — Enterprise Authentication, SCIM & Tenant Isolation

## 1. Modes

- **Local mode default (`ONESPEC_REQUIRE_PLATFORM_AUTH` unset/false):** existing single-user behavior with origin/CSRF checks and path-traversal defense in `src/proxy.ts`.
- **Enterprise enforcement (`ONESPEC_REQUIRE_PLATFORM_AUTH=true`):** Next.js 16 Node-runtime proxy (`src/proxy.ts`) requires a valid platform HS256 JWT or `onespec_session` cookie on all `/api/*` routes except health, session exchange, OIDC exchange, and SCIM endpoints. Fastify independently enforces platform credentials on `/api/*` in this mode.
- Public paths still enforce their own controls: SCIM requires a separate bearer token (`ONESPEC_SCIM_TOKEN`, min 16 chars); session/OIDC routes validate credentials/tokens before issuing a session cookie.

## 2. Browser/API Key Session Exchange

1. Create an organization + owner via governance API or provision member with `provisionMemberWithApiKey`.
2. Exchange API key for a short-lived JWT and HttpOnly cookie:
   ```http
   POST /api/platform/auth/session
   Content-Type: application/json
   { "apiKey": "ospk_...", "orgId": "org_..." }
   ```
3. Use the returned JWT as `Authorization: Bearer ...` for API clients, or rely on the `onespec_session` cookie in the browser.
4. TTL is configured by `ONESPEC_SESSION_TTL_SECONDS` (clamped 300–3600 seconds).
5. Sign out with `DELETE /api/platform/auth/session` (clears cookie).

API keys are not accepted directly by the global proxy; exchange is required so revocation (`tenant_members.active = 0`) takes effect at exchange time. JWT revocation is bounded by the short TTL.

## 3. OIDC / SSO Federation

Configure:
- `ONESPEC_OIDC_ISSUER`
- `ONESPEC_OIDC_AUDIENCE`
- `ONESPEC_OIDC_JWKS_URI` (HTTPS required; HTTP only for localhost) or `ONESPEC_OIDC_JWKS_JSON`
- Optional `ONESPEC_OIDC_ROLE_CLAIM` (default `role`), `ONESPEC_OIDC_ORG_CLAIM` (default `org_id`), `ONESPEC_OIDC_ROLE_MAP_JSON`

`POST /api/platform/auth/oidc` verifies RS256/ES256 signature, issuer, audience, exp/nbf, org/email/role claims, and requires the user to already exist and be active (provisioned via SCIM or governance API). SAML IdPs are supported through an OIDC-brokering IdP; native SAML assertion consumption is not implemented.

## 4. SCIM 2.0 Provisioning

Set `ONESPEC_SCIM_TOKEN` (>= 16 chars). Endpoints under `/api/platform/scim/v2/{orgId}/` (or `x-onespec-org-id` header with `/api/platform/scim/v2/Users`):

- `GET /ServiceProviderConfig`
- `GET /Users?filter=userName eq "user@example.com"`
- `POST /Users` (defaults new users to least-privilege `AUDITOR_READONLY` unless `roles`/extension role supplied)
- `GET /Users/{id}`, `PATCH /Users/{id}` (active + roles), `PUT /Users/{id}`, `DELETE /Users/{id}` (soft deactivate)

Deactivated members are rejected by API-key auth and session/OIDC exchange. Existing JWTs remain valid until expiry; keep TTL short.

## 5. Tenant Isolation Implemented

- Platform control plane tables are org-scoped: members, encrypted artifacts, secrets, jobs, audit ledger.
- Encrypted artifacts use per-tenant HKDF-derived AES-256-GCM keys with AAD binding `orgId:artifactId` and SHA-256 integrity checks; cross-tenant reads return not found and cross-tenant overwrites are rejected.
- Collaboration comments, defects, and translations are stored with `org_id` in every query; cross-tenant access is rejected.
- Notification signing secrets are decrypted only in the authenticated org scope.

## 6. Workspace Vault Tenant Scoping

Enterprise mode now passes the authenticated org scope (`getTenantScopeOrgId`) through the workspace vault and dependent APIs:

- `WorkspaceVaultService` persists optional `orgId` on project records and index entries, filters `listProjects`, rejects cross-org `getProject`/`deleteProject`, and namespaces newly created project IDs with an org-derived suffix to avoid slug collisions.
- Scoped routes include `/api/workspace/vault`, `/api/enterprise/library`, `/api/quality/audit`, `/api/sdlc/crawl`, `/api/sdlc/recapture-screenshots`, `/api/sdlc/automation-bundle`, `/api/sdlc/export-all-bundle`, `/api/sdlc/ci-gate`, `/api/sdlc/live-qa-executor`, `/api/integrations/qaforce`, and `/api/runner/execute` execution-run persistence.
- Local mode (`ONESPEC_REQUIRE_PLATFORM_AUTH` unset/false) preserves legacy unscoped project access for single-user workflows.

### Honest Boundary

Projects saved before enterprise enforcement lack an `orgId`; in enterprise mode they are intentionally invisible until an administrator migrates/claims them by running the save path under the owning org or performing a controlled data migration. Use HTTPS terminal proxy, per-tenant vault volumes for strict isolation, and scheduled `pnpm backup:vault` with restore drills. SQLite remains single-writer; true multi-node HA requires external DB/storage as documented in `docs/DEPLOYMENT_HA.md`.
