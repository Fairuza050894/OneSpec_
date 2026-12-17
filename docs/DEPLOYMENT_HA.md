# OneSpec SDLC Studio — Deployment, Backup, Retention & HA Posture

## 1. Single-Node Production Topology (Delivered)

- `Dockerfile` builds a Node 22.19 image with pnpm, Prisma client, Next.js production build, and Chromium for exports/E2E.
- `docker-compose.yml` runs the app with persistent volumes for `.onespec-vault` and `.onespec-backups`, a readiness healthcheck, and an optional `backup` profile job.
- `scripts/backup-vault.ts` creates timestamped `tar.gz` archives, optional AES-256-GCM encryption (`ONESPEC_BACKUP_ENCRYPTION_KEY`), SHA-256 manifest, and retention pruning (`--retention-days`, default 30).
- `scripts/restore-vault.ts` verifies manifest/archive integrity, decrypts when required, refuses non-empty target directories, and extracts to the target.

### Backup Schedule Example

```bash
ONESPEC_BACKUP_ENCRYPTION_KEY="$(openssl rand -hex 32)" \
  pnpm backup:vault --source .onespec-vault --out .onespec-backups --retention-days 30
```

Restore into an empty directory, validate, then switch the volume:

```bash
ONESPEC_BACKUP_ENCRYPTION_KEY="..." \
  pnpm restore:vault --manifest .onespec-backups/manifest-<id>.json --target /tmp/onespec-restore
```

## 2. High Availability Status (Honest Gap)

The control plane and workspace vault currently use local SQLite/files. A single-writer volume cannot safely run active-active replicas. **HA is therefore not claimed as delivered.** For HA, the required architecture is:

1. Move platform control plane tables (`organizations`, `tenant_members`, `tenant_artifacts`, `tenant_secrets`, `execution_jobs`, `audit_ledger`) and collaboration tables to PostgreSQL with row-level tenant scoping.
2. Move `.onespec-vault` artifacts to object storage with per-tenant encryption keys (KMS/HSM) and versioning.
3. Replace local in-process metrics with Prometheus/OTel collector and centralized logs.
4. Run stateless Next.js/Fastify replicas behind a load balancer; sticky sessions are not required once storage is external.
5. Test failover/restore in a staging environment with RPO/RTO objectives.

Until then, operate one app replica per volume (`replicas: 1`), take scheduled backups, and test restore quarterly.

## 3. Security & Configuration Checklist

- Set `ONESPEC_MASTER_KEY` to at least 32 random bytes; never commit `.env`.
- Terminate TLS at a reverse proxy; set `ONESPEC_CORS_ORIGINS` to the public origin.
- Enable `ONESPEC_REQUIRE_PLATFORM_AUTH=true` only after creating an organization/owner API key, exchanging it at `POST /api/platform/auth/session`, and configuring OIDC/SCIM if SSO is required.
- Keep `.onespec-vault` and backups encrypted at rest at the volume/platform layer in addition to application encryption.
- Run `pnpm audit --prod --audit-level=high`, `pnpm license:register`, and `pnpm onespec:doctor` during release checks.
- Do not expose `.onespec-vault` or backup volumes to the public network.
