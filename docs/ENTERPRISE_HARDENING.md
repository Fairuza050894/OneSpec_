# OneSpec SDLC Studio — Laporan Pengerasan Enterprise (17 Desember 2026)

> Dokumen ini merangkum implementasi, bukti verifikasi lokal, dan batas eksternal yang **belum** terpenuhi. Tidak ada skor produksi, sertifikasi, atau eksekusi scanner eksternal yang diklaim tanpa bukti terukur.

## 1. Ruang Lingkup 14 Temuan Kritis

| # | Area temuan | Implementasi lokal | Status batas |
|---|---|---|---|
| 1 | Autentikasi global belum ditegakkan | `src/proxy.ts` (Next.js 16 Node runtime) dengan `ONESPEC_REQUIRE_PLATFORM_AUTH`, JWT HS256, cookie HttpOnly, penolakan API key langsung (`API_KEY_EXCHANGE_REQUIRED`), pertahanan path traversal | Default lokal tetap `false`; produksi wajib mengaktifkan env dan konfigurasi HTTPS |
| 2 | RBAC dan isolasi tenant | `EnterprisePlatformService` + `WRITE_WORKSPACE`/`READ_ARTIFACTS`/`RUN_TESTS`/`CURATE_DOCS`; validasi member aktif; scoping `orgId` pada workspace vault dan rute terkait | SQLite single-writer; belum HA multi-node |
| 3 | Rahasia/artefak tenant tidak terenkripsi | Artefak AES-256-GCM per-tenant (HKDF), AAD `orgId:artifactId`, SHA-256 integrity; signing secret terenkripsi | Kunci master tetap dikelola operator; belum KMS/HSM eksternal |
| 4 | SSO/OIDC dan lifecycle user | `authFederationService.ts`, `/api/platform/auth/oidc` (RS256/ES256, issuer/audience/exp, JWKS HTTPS/localhost), `/api/platform/scim/v2/[...path]` CRUD + PATCH deactivate | OIDC/SCIM tidak aktif sampai env IdP diisi; auto-provisioning tidak dilakukan (wajib pre-provision SCIM) |
| 5 | Observability/SLO tidak terukur | `src/lib/observability.ts`, Fastify `/metrics` + `/health/ready`, Next `/api/platform/observability`, request ID + W3C traceparent, redaksi rahasia, `docs/SLO.md` | Baseline SLO, bukan pengukuran produksi; agregasi butuh Prometheus/OTel collector |
| 6 | Gerbang validasi produksi dapat lolos tanpa bukti | `ValidationEvidenceService` + `/api/platform/validation-evidence` mewajibkan run target nyata, UAT sign-off, pentest; temuan critical/high membuka blokir | Status default `BLOCKED_EXTERNAL_EVIDENCE` sampai bukti sah didaftarkan |
| 7 | Backup/restore dan retensi belum dapat diuji | `backupService.ts`, `scripts/backup-vault.ts`, `scripts/restore-vault.ts`, manifest SHA-256, AES-256-GCM opsional, prune retensi, restore hanya ke direktori kosong | Belum ada bukti restore drill di staging/produksi nyata |
| 8 | Postur deployment/HA tidak jujur | `Dockerfile`, `docker-compose.yml`, `.dockerignore`, `docs/DEPLOYMENT_HA.md` menyatakan single-node/SQLite dan syarat HA eksternal | Image/Docker Compose belum di-build/diuji di lingkungan ini; HA belum diimplementasikan |
| 9 | Matriks browser dan toolchain tidak transparan | `crossBrowserRunner.ts`, `/api/runner/cross-browser`, `toolCapabilityRegistry.ts`, `scripts/toolchain-doctor.ts`; Playwright opsional chromium/firefox/webkit | Browser non-Chromium dan tool eksternal hanya `AVAILABLE` bila probe lokal menemukannya; default E2E tetap Chromium |
| 10 | Ekspor dokumen belum ramah aksesibilitas | `pdfAccessibilityService.ts`, opsi PDF tagged/outline di `/api/export/document`, preflight HTML + header `NOT_CERTIFIED` | Bukan sertifikasi PDF/UA; temuan preflight dilaporkan apa adanya |
| 11 | Tata kelola keputusan dan manfaat tidak terdokumentasi | `decisionGovernanceService.ts`, `/api/governance/decisions`: ADR Markdown, skor kelayakan berbobot, rencana manfaat | Nilai manfaat aktual `NOT_MEASURED` sampai diukur |
| 12 | Kolaborasi, defect/TMS, dan terjemahan belum terkelola | `CollaborationService` + `/api/collaboration`: komentar/resolusi, defect lifecycle dengan external key, workflow terjemahan | SQLite lokal; integrasi TMS eksternal belum ada |
| 13 | Integrasi QA/ekosistem terbatas dan berisiko lisensi | QA Force YAML/results, Testaccino import artefak ekspor (`.spec.ts`/`.feature`/`.csv`), PerformanceTest k6 preset/summary, notifikasi webhook bertanda tangan dengan guard SSRF, external security lab dry-run + import SARIF/JSON | Testaccino tanpa lisensi/sumber jelas (hanya impor buatan pengguna); PerformanceTest MIT vs GPL belum diselesaikan; eksekusi scanner diblokir default (`ONESPEC_ENABLE_EXTERNAL_LAB=false`) |
| 14 | Repo hygiene, circular dependency, dan lisensi pihak ketiga | Pemisahan tipe netral (`src/types/*`), graph dependensi 0 siklus, generator register lisensi + `docs/license-exceptions.json` | 38 entri, 2 pengecualian weak-copyleft (`elkjs` EPL-2.0, `@axe-core/playwright` MPL-2.0) menunggu review hukum; bukan persetujuan counsel |

## 2. Bukti Verifikasi Lokal

Angka final dihasilkan ulang sebelum commit terakhir; lihat `benchmarks/results/coverage-summary.json`, `benchmarks/results/perf-smoke.json`, dan `docs/THIRD_PARTY_LICENSE_REGISTER.md`.

- TypeScript strict (`pnpm test:types`): lulus, 0 error.
- Lint (`pnpm lint`): lulus.
- i18n (`pnpm run check:i18n`): 0 literal UI tak ter-internasionalisasi.
- Unit test (`pnpm test:unit`): seluruh suite lulus (termasuk 18 test baru pengerasan enterprise + 1 test route auth/SCIM/OIDC (total 19 test baru)).
- Coverage (`pnpm test:coverage`): lihat `benchmarks/results/coverage-summary.json`; ambang kelulusan 70% line.
- Performa smoke lokal (`pnpm perf:smoke`): Fastify `inject` 100 request `/health`; **bukan** uji beban atau SLO produksi.
- Lisensi (`pnpm license:register`): 38 entri, 2 pengecualian terdokumentasi, 0 pelanggaran kebijakan.
- E2E Playwright (`pnpm test:e2e`): termasuk tab Enterprise Readiness, unduhan QA Force, impor Testaccino, audit axe WCAG 2.2 AA, dan pemeriksaan overflow horizontal.
- Dependency audit (`pnpm audit --prod --audit-level=high`): tidak ada high/critical.

## 3. Batas yang Sengaja Tidak Diklaim

1. **Validasi eksternal**: run target nyata, UAT sign-off, dan pentest belum ada; gate sengaja memblokir tinjauan produksi.
2. **Eksekusi scanner/SOC**: hanya perencanaan dry-run dan impor laporan; eksekusi butuh allowlist, otorisasi, dan env lab.
3. **Lisensi pihak ketiga**: dua pengecualian weak-copyleft masih menunggu review hukum; Testaccino tidak di-embed; PerformanceTest hanya preset/summary.
4. **Deployment**: Dockerfile/Compose belum diuji build/run; HA multi-node tidak tersedia di arsitektur SQLite saat ini.
5. **Standar**: output ISO tetap draf selaras struktur, membutuhkan review manusia; PDF belum tersertifikasi PDF/UA; skor checklist readiness bukan sertifikasi.

## 4. Peran Pengguna dan Dampak

- **Technical Writer**: impor artefak Testaccino hasil ekspor, PDF tagged/outline + preflight aksesibilitas, komentar/resolusi dan alur terjemahan, backup vault, serta checklist kesiapan di Step 12.
- **QA Automation Tester**: ekspor QA Force YAML, impor hasil JSON/JUnit, preset/summary PerformanceTest, cross-browser runner opsional, toolchain doctor, bukti run target nyata di gerbang validasi.
- **Business Analyst / Systems Analyst**: ADR + skor kelayakan + rencana manfaat, definisi persyaratan dan RTM tetap terhubung ke bukti eksekusi, gerbang keputusan berbasis bukti, dan scoping tenant untuk kolaborasi lintas peran.


## 5. Pembaruan 18 Desember 2026 — Kejujuran Bukti & Integrasi Burp Bergerbang

- **Burp/pentest**: ditambahkan layanan `src/services/security/burpPentestService.ts` dan rute terautentikasi `/api/integrations/pentest-burp` untuk impor laporan `BURP_XML`/`BURP_JSON`, ekspor draf pekerjaan (`executionStatus: NOT_RUN_BY_ONESPEC`), dan rencana eksekusi eksternal yang default-nya `BLOCKED_BY_POLICY`. Eksekusi hanya direncanakan bila `ONESPEC_ENABLE_BURP_EXTERNAL=true`, host ada di allowlist, otorisasi tertulis dicatat, dan operator memberi persetujuan; tidak ada biner/source Burp yang dibundel. Lihat `docs/QUESTIONS.md` bagian Keputusan 18 Desember 2026.
- **Evidence honesty P0**: menghapus fallback metrik/status/latency/demo yang tidak terukur pada layanan QA, discovery, compiler, report, OpenAPI/BPMN, sandbox mirror, dan UI terkait; menambahkan provenance/nullable handling pada scorecard SRE/CTO serta laporan terpadu.
- **Gap auditor**: `CANDIDATE_MATCH` tidak lagi dihitung sebagai compliant dan dikeluarkan dari penyebut compliance rate; StageNav Step 4/8 mengikuti status bukti nyata (`PARTIAL`/`BLOCKED`).
- **Verifikasi lokal**: `pnpm test:types` lulus; `pnpm test:unit` 297 test lulus; `scripts/check-i18n.ts` 0 literal UI tak ter-internasionalisasi.
- **Batasan tetap**: seluruh butir blocker eksternal di Bagian 3 dan `docs/QUESTIONS.md` masih berlaku; tidak ada klaim validasi eksternal, sign-off UAT, sertifikasi, atau eksekusi Burp/scanner yang telah dilakukan.
