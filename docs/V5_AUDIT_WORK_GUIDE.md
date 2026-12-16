# OneSpec V5 external audit — execution guide

Use the owner's external audit in this document as the source of truth for W-01…W-13. `docs/AUDIT_REVAMP_SPEC.md` is a different, older audit; do not substitute its T-tickets.

## Protocol

- One W-ticket per turn, in order. Finish, report, stop; wait for explicit authorization before the next ticket.
- Read every ticket-listed file and relevant contracts/tests before editing. Keep changes within ticket scope.
- Never invent findings, metrics, evidence, or test outcomes. Use `—` / `NOT_RUN` without evidence.
- Do not hardcode target-specific names, URLs, credentials, or claims. No new dependencies unless the ticket explicitly permits them.
- Every ticket needs an automated test in `src/__tests__/` included in `test:unit`.
- Run `pnpm run test:types` and `pnpm run test:unit` after each ticket. Report exact results, tool warnings, and limitations.
- External-tool adapters must report missing tools honestly, distinguish finding exit codes from operational errors, normalize results, preserve raw artifacts, redact secrets, and use fake-binary tests.
- Keep repo evidence, fixtures, and real-target evidence distinct. No UAT or 1:1 claims without execution evidence and human review.
- Commit one ticket at a time: `fix(W-XX): ...` / `feat(W-XX): ...`. Never include pre-existing user changes.
- If requirements are unclear, record a question in `docs/QUESTIONS.md` and stop.

## Ticket order

1. W-01 Repo security adapters (completed + hardened: semgrep `--error` exit 1 & gitleaks `Match` redaction)
2. W-02 Schemathesis safe defaults (completed + hardened: auth headers, rate limit, cassette, `curl` repro)
3. W-03 OWASP ZAP rich spec/authentication (completed, `54b6eb7`: rich OpenAPI 3.1 params/body/securitySchemes, host allowlist, auth headers/coverage label, OWASP Top 10 mapping, stderr surfacing)
4. W-04 Validate exported scripts (completed + hardened: TS/JS ESM/JSON/YAML/`javac`, UI warning & descriptors)
5. W-05 Honest Structurizr DSL / ERD metadata (completed + hardened: `validateStructurizrDsl`, SQL DDL export)
6. W-06 Ground-truth benchmark (completed, `509d718`: 3 local synthetic fixtures, 12 seeded defects, `pnpm benchmark`, `CoverageCard` split, CI gate)
7. W-07 Widget and visual-diff coverage (completed, `916ac7f`: 7 new widget behavior oracles — modal/dialog, tabs, dropdown/combobox, checkbox/radio/toggle, date picker, file upload, accordion; masked/anti-aliased/multi-viewport 1280/768/390 pixel-diff; `@axe-core/playwright` severity-mapped a11y audit)
8. W-08 Evidence-backed business E2E/UAT (completed, `a865e6e`: Record->Edit->Run Gherkin+POM draft, 3x flake quarantine, `ONESPEC_TEST_` prefix, named approval)
9. W-09 Repo test quality and dependency graph (completed, `93cad30`: network-isolated `projectTestRunner`, static `dependencyGraph`, unified `RepoQualityReport`)
10. W-10 Document review workflow (completed, `9f9dc27`: `DRAFT -> REVIEWED -> APPROVED` per section, SHA-256 hash invalidation, review history & benchmark appendix)
11. W-11 Scripts/CI hygiene (completed, `70784a7`: glob `test:unit`, `scripts/lint.ts`, `audit` script, CI gates, `font-mono` reduced to 213)
12. W-12 Locator verification wording (completed, `3131a4e`: removed blanket `Verified Locators`, added per-locator `verified` report)
13. W-13 Explicit non-web scope decision (completed, `c0c7ccb`: Option A — desktop/mobile apps explicitly out-of-scope in `CoverageCard` & `isoClaims.ts`)

## Important V5 findings and acceptance notes

- W-04 statuses: `SYNTAX_OK`, `SYNTAX_FAILED`, `TEMPLATE_UNVALIDATED`, `EXECUTED_OK`, `EXECUTED_FAILED`. TypeScript/JavaScript syntax may be checked; Java requires `javac` or stays unvalidated; Appium stays unvalidated unless actually executed. Only actual Playwright/k6 execution may claim `EXECUTED_*`.
- W-06 benchmark percentages require local synthetic fixtures with explicit ground truth; fixture results do not establish performance on office targets. Ask owner about fixture scope before expanding if unclear.
- Office-network crawl, authentic target validation, User Guide parity review, and UAT remain blocked until access and owner review.
- External audit's percentages are auditor estimates, not measured baselines; never present them as OneSpec benchmark results.

## Post-V5 hardening — 2026-12-16

- **E2E WCAG 2.2 AA remediation:** replaced sub-AA `text-zinc-500`/`text-zinc-600`/`text-zinc-700` text tokens in `EvidenceChip` (`NOT_RUN`) and `StageNav` (`NOT_RUN` badge, stage summary counts) with `text-zinc-400` (≥ 4.5:1 on all dark surfaces). Added unit guard `src/__tests__/wcagContrastGuard.test.ts`; `pnpm test:e2e` passes 8/8.
- **E2E server readiness:** `playwright.config.ts` now declares a `webServer` array that waits for both Fastify (`127.0.0.1:8080/health`) and Next.js (`127.0.0.1:3000`) before tests, removing the startup 500-response race.
- **W-03 open questions resolved:** explicit per-scan auth (`authHeaders` / `cookieHeader` / `bearerToken`) wired through `/api/security/dast-probe`, default allowlist is the exact `targetUrl` origin, and secrets are never echoed. See `docs/QUESTIONS.md` and `src/__tests__/zapAdapterW03.test.ts`.
- **Dependency audit:** `next` upgraded to 16.5.2 and `pnpm.overrides` added for `cross-spawn`, `ws`, `isomorphic-git`, `semver`, `glob`, `minimatch`; `pnpm audit --prod --audit-level=high` reports zero vulnerabilities at all severities. See `docs/SECURITY_EXCEPTIONS.md`.
- **Docs synced:** README badges/runtime prerequisites/verification commands updated (Next.js 16 Webpack mode, TypeScript 7, Node.js >= 22.19.0, E2E + audit gates).
- **Still externally blocked:** office-network crawl, authentic target validation, User Guide parity review, and UAT require target access and owner sign-off. They are not claimed as executed.

## Per-ticket report

```text
## Laporan W-XX: <judul>
**Status:** SELESAI | TERBLOKIR
**Commit:** <hash or —>
**File:** <changed files>
**Bukti:** <acceptance test/output>
**Verifikasi:** `pnpm run test:types`; `pnpm run test:unit` exact counts
**Target nyata:** NOT_RUN unless actually executed
**Sisa/risiko:** <brief>
```
