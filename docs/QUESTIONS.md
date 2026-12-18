# Questions blocking W-03 — RESOLVED (2026-12-16)

Kedua pertanyaan di bawah sebelumnya berstatus terbuka. Kontrak final telah ditetapkan pada adapter ZAP (`src/services/security/zapAdapter.ts`) dan rute `src/app/api/security/dast-probe/route.ts`, serta diverifikasi oleh `src/__tests__/zapAdapterW03.test.ts`.

## 1. Sumber autentikasi ZAP (headers/cookies/bearer)

**Pertanyaan awal:** Sumber sesi OneSpec mana yang memasok header/cookie autentikasi ZAP? Apakah W-03 hanya mendukung cookie header, bearer token, atau keduanya?

**Resolusi:** Keduanya didukung, tetapi hanya melalui input eksplisit per-permintaan (opt-in), bukan diturunkan diam-diam dari `SystemIR` maupun disimpan permanen:

- `POST /api/security/dast-probe` dengan `adapter: "zap"` menerima field opsional:
  - `authHeaders?: Record<string, string>` — header kustom eksplisit.
  - `cookieHeader?: string` — nilai header `Cookie` (mis. hasil sesi yang diotorisasi pemilik).
  - `bearerToken?: string` — diubah menjadi `Authorization: Bearer <token>`.
- Jika salah satu auth diberikan, hasil ZAP diberi `authenticated: true` dan `coverageLabel: "AUTHENTICATED_SCAN"`; tanpa auth diberi `UNAUTHENTICATED_SCAN`.
- Material autentikasi **tidak pernah dikembalikan** dalam respons JSON dan tidak dipersist ke vault/artifact. Pengujian `zapAdapterW03.test.ts` memverifikasi bearer token tidak muncul di respons rute.
- `crawlCookies` pada DAST-lite tidak dipetakan otomatis ke ZAP; pemanggil yang telah mengotorisasi harus mengirim `cookieHeader`/`bearerToken` secara eksplisit.

## 2. Kontrak host allowlist ZAP

**Pertanyaan awal:** Apa allowlist host otoritatif untuk ZAP? Apakah kesamaan origin persis dengan `targetUrl` cukup, termasuk endpoint same-origin yang teramati?

**Resolusi:**

- `allowedHosts?: string[]` pada `POST /api/security/dast-probe` (`adapter: "zap"`) dan opsi `runZapOpenApi` menentukan allowlist eksplisit; pencocokan dilakukan pada `host` (termasuk port) secara exact-case-insensitive terhadap setiap entri (`origin`, `host`, atau `hostname` tanpa skema).
- Bila `allowedHosts` tidak diberikan atau array kosong, allowlist default adalah **origin persis dari `ir.targetUrl`** (bukan blanket allow).
- Target yang tidak cocok mengembalikan `status: "BLOCKED_ALLOWLIST"` dengan `provenance: "NOT_RUN"` sebelum binary ZAP dijalankan.
- Guard non-produksi tetap berlaku setelah allowlist: hanya host `localhost`/`127.0.0.1`/`::1` atau hostname yang mengandung `staging`/`sandbox`/`test`/`dev` yang boleh dipindai aktif (`BLOCKED_PRODUCTION_GUARD`).

**Bukti uji:** `src/__tests__/zapAdapterW03.test.ts` (allowlist cocok, allowlist ditolak → `BLOCKED_ALLOWLIST`, default/empty allowlist → origin target, rute menolak `systemIr` kosong dengan HTTP 400, token tidak bocor di respons).


---

## Pertanyaan Terbuka Pengerasan Enterprise (2026-12-17)

Pertanyaan berikut sengaja dicatat sebagai **blocker/decision record**, bukan dijawab dengan asumsi:

1. **Testaccino**: sumber dan lisensi belum dapat diverifikasi dari repositori ini. Keputusan saat ini: hanya menerima artefak `.spec.ts`, `.feature`, dan `.csv` yang diekspor pengguna; tidak ada embed kode, biner, atau arsip sumber. Pemilik lisensi perlu mengonfirmasi izin sebelum integrasi lebih dalam.
2. **PerformanceTest**: metadata paket/artefak sebelumnya menunjukkan kemungkinan ketidaksesuaian MIT vs GPL. Keputusan saat ini: hanya ekspor preset k6 dan impor ringkasan metrik; belum ada redistribusi atau embed. Perlu review lisensi sebelum penggunaan lebih lanjut.
3. **Pengecualian weak-copyleft**: `elkjs` memilih EPL-2.0 dan `@axe-core/playwright` (dev/test) MPL-2.0 tercatat di `docs/license-exceptions.json`. Keduanya **belum** disetujui legal counsel; jangan mengklaim kepatuhan lisensi final sebelum review selesai.
4. **Bukti validasi produksi**: siapa pemilik target uji nyata, penanda tangan UAT, dan vendor pentest? Sampai bukti terdaftar lewat `/api/platform/validation-evidence`, status produksi tetap `BLOCKED_EXTERNAL_EVIDENCE`.
5. **Eksekusi scanner/SOC eksternal**: perlu allowlist host, otorisasi tertulis, dan keputusan operator untuk mengaktifkan `ONESPEC_ENABLE_EXTERNAL_LAB=true`. Default tetap dry-run/diblokir.
6. **HA multi-node**: arsitektur saat ini SQLite single-writer + volume lokal. Keputusan migration ke PostgreSQL/object storage/KMS dan target RPO/RTO belum ditetapkan; lihat `docs/DEPLOYMENT_HA.md`.
7. **Docker/Compose**: aset deployment sudah tersedia tetapi belum di-build/diuji pada lingkungan ini; verifikasi image dan restore drill perlu dilakukan di CI/staging sebelum klaim deployment siap produksi.
8. **OIDC/SCIM**: issuer, audience, JWKS, role mapping, dan token SCIM harus diisi operator; tanpa itu adapter hanya berstatus siap-konfigurasi.


---

## Keputusan & Bukti Lokal (2026-12-18)

### 1. Identitas Organisasi & Integrasi Provisioning
- **WSO2 Identity Server** adalah kandidat IdP utama yang akan dihubungkan melalui adapter OIDC (`src/services/platform/authFederationService.ts`), tetapi issuer/audience/JWKS/role mapping tetap **belum diisi** dan wajib berasal dari operator.
- **Integrasi SCIM/CM (change management) ditahan (on hold)** sampai keputusan arsitektur dan kredensial operator tersedia. OneSpec tidak melakukan auto-provisioning atau sinkronisasi user diam-diam; adapter tetap `ADAPTER_READY_ENV_NOT_CONFIGURED` dan tidak diklaim aktif.

### 2. Burp Suite / Pentest: Kebijakan External Process & Import/Export
- Integrasi Burp/pentest diimplementasikan sebagai **import/export laporan dan perencanaan yang digerbangi kebijakan** melalui `src/services/security/burpPentestService.ts` dan rute terautentikasi `src/app/api/integrations/pentest-burp/route.ts`.
- Didukung impor laporan `BURP_XML` / `BURP_JSON` (path/URL eksternal yang diotorisasi) serta ekspor draf pekerjaan yang dapat ditinjau. Ekspor selalu berlabel `executionStatus: "NOT_RUN_BY_ONESPEC"`; OneSpec tidak mengklaim menjalankan Burp.
- **Tidak ada biner, source, atau lisensi pihak ketiga Burp yang di-embed / didistribusikan.**
- Rencana eksekusi eksternal default-nya `BLOCKED_BY_POLICY` (dry-run) dan hanya mengembalikan command bila seluruh syarat terpenuhi:
  1. `ONESPEC_ENABLE_BURP_EXTERNAL=true` (default `false`),
  2. host target ada di allowlist eksplisit,
  3. otorisasi tertulis (`authorizationReference`) dicatat,
  4. persetujuan operator (`operatorApproved`) dicatat.
- Kredensial/query rahasia pada path impor dan draf HTTP request diekspor dalam bentuk teredaksi; tidak ada token yang dipersist di artefak uji.
- Bukti uji: `src/__tests__/burpPentestWorkflow.test.ts` (impor/ekspor tanpa kredensial, status tidak dijalankan, serta rencana eksekusi tetap diblokir tanpa seluruh gerbang kebijakan).

### 3. Kejujuran Bukti (Evidence Honesty) — Keputusan Produk
- **Gap auditor**: kecocokan lemah/leksikal berstatus `CANDIDATE_MATCH` dan **dikeluarkan dari pembilang maupun penyebut** tingkat kepatuhan (`totalAudited - candidateMatchCount`); status `VERIFIED_MATCH` hanya untuk bukti yang valid.
- **QA/architecture/OpenAPI/BPMN**: metrik dan status yang tidak terukur tidak boleh diisi default sukses. AST-only multi-viewport QA berstatus `DETERMINISTIC_AST_TELEMETRY` dengan rute `NOT_RUN` dan render timing nol; probe BVA `NOT_EXECUTED`; guardrail tak terukur `NOT_MEASURED`; status respons OpenAPI yang tak teramati memakai respons `default` dengan label `NOT_OBSERVED`.
- **Skenario domain & laporan**: skenario yang disintesis dari struktur DOM/AST tanpa eksekusi berstatus `NOT_RUN` (kecuali anomali yang benar-benar teramati saat crawl), dan keluaran JUnit menandainya `skipped` dengan waktu terukur `0.000` tanpa status/latency karangan.
- **Sandbox mirror**: permintaan POST/non-GET tanpa fixture rekaman mengembalikan `404 not-recorded`; login tanpa fixture tidak lagi memalsukan sesi/token sukses. Fallback GET kosong tetap diberi label eksplisit `_onespecFallback`/header `X-OneSpec-Mirror-Fallback` untuk mempertahankan kontrak pengujian yang ada.
- **PII/rahasia**: masking hanya untuk field sensitif (password, token, email, nomor kartu/rekening, dsb.); nama dan jabatan biasa tetap dapat digunakan untuk fixture resmi. Redaksi URL/OAuth/Bearer dan contoh payload berlaku pada screenshot/network/report/OpenAPI.
- **StageNav**: Step 4 dengan RTM `UNLINKED` berstatus `PARTIAL`; Step 8 dengan kontrol non-compliant/action-required berstatus `BLOCKED` (bukan lolos).
- Bukti uji lokal: `src/__tests__/evidenceHonestyP0.test.ts`, `src/__tests__/burpPentestWorkflow.test.ts`, `src/__tests__/sandboxMirror.test.ts`, dan seluruh `pnpm test:unit` (297 lulus) serta `pnpm test:types` lulus.

### 4. Blocker Eksternal yang Masih Terbuka
- Push Git ke remote (`ssh.github.com:443`) masih gagal karena koneksi SSH ditolak dari lingkungan ini; commit lokal tersimpan.
- Validasi eksternal, UAT sign-off, dan bukti pentest nyata tetap `BLOCKED_EXTERNAL_EVIDENCE` sampai pemilik target/penanda tangan/vendor mendaftarkan bukti sah melalui `/api/platform/validation-evidence`.
- Eksekusi scanner/SOC/Burp eksternal tetap diblokir sampai env kebijakan diaktifkan, allowlist diisi, otorisasi tertulis dan persetujuan operator dicatat.
- Testaccino (sumber/lisensi) dan PerformanceTest (MIT vs GPL) tetap belum selesai untuk redistribusi; hanya impor/preset yang tersedia.
- Docker image/Compose, HA multi-node, Firefox/WebKit, dan verifikasi toolchain penuh belum terverifikasi di lingkungan lokal ini.
