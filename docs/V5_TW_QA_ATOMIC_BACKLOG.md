# OneSpec SDLC Studio — V5 Atomic Backlog (Fokus Technical Writer & QA)

> **Status implementasi (2026-12-16):** Seluruh batch `P0-A..C`, `P1-01..04`, `P2-01..03`, dan `P3-01..03` telah diimplementasikan penuh (types → service → API route → UI → i18n → unit/integration test) dan diverifikasi oleh suite unit (`pnpm test:unit`), `pnpm build`, dan `pnpm test:e2e` 8/8.
>
> | Batch | Tiket | Bukti uji utama |
> |---|---|---|
> | Batch 0 | `P0-A`, `P0-B`, `P0-C` | `noFabrication.test.ts`, `e2e/onespec-enterprise-gate.spec.ts` (Test 6) |
> | Batch 1A | `P1-01`, `P1-04` | `journeyRecorder.test.ts`, `gherkinToPlaywright.test.ts` |
> | Batch 1B | `P1-02`, `P1-03` | `widgetBehaviorAndVisualW07.test.ts`, `visualBaselineApproval.test.ts` |
> | Batch 2 | `P2-01`, `P2-02`, `P2-03` | `curationAndPinStudio.test.ts`, `dataDrivenMatrix.test.ts`, `schemathesisAdapter.test.ts` |
> | Batch 3 | `P3-01`, `P3-02`, `P3-03` | `zapAdapterW03.test.ts`, `repoSecurityAdapters.test.ts`, `structurizrExporterW05.test.ts` |

Dokumen ini berisi daftar tiket atomik pasca-commit `d964e33` (V4-P0), dirancang khusus untuk dieksekusi oleh **Antigravity — Gemini 4 Hydrogen (`xhigh`)**.

Berbeda dari pemecahan mikro untuk model ringan, dengan kapasitas penalaran mendalam dan konteks luas pada **`xhigh`**, tiket-tiket yang saling terhubung dikelompokkan ke dalam **Execution Batches (*Vertical Slice*)** agar kontrak tipe, layanan backend, API route, UI, i18n, serta unit & E2E test langsung tersambung utuh dalam satu siklus tanpa terputus—namun tetap mempertahankan ID tiket atomik dan *atomic commit* per tiket agar mudah diaudit.

---

## Protokol Eksekusi Agent (`Gemini 4 Hydrogen xhigh`)

Sebelum menulis baris kode pertama pada setiap batch, agen wajib mengikuti urutan berikut:

1. **Read-First & Contract-First:** Baca seluruh file target, `src/types/sdlc.ts`, `src/types/systemIr.ts`, `src/types/provenance.ts`, dan `src/__tests__/forbiddenPatterns.json` terlebih dahulu sebelum mendesain perubahan.
2. **Zero Fabrication Invariant:**
   - Dilarang menambahkan metrik simulasi, fallback sintetis, batas bawah buatan, atau `Math.random()`.
   - Setiap tool eksternal (Schemathesis, OWASP ZAP, Semgrep, Gitleaks, OSV-Scanner) wajib mengembalikan status jujur `TOOL_NOT_INSTALLED` / `NOT_RUN` apabila binary atau Docker image tidak tersedia di host.
   - Setiap mutasi data pengujian pada target web/API wajib melewati guard `src/lib/environmentDetector.ts` (hanya diizinkan pada *sandbox/staging/local*, diblokir keras pada produksi).
3. **Full-Stack Consistency:** Setiap fitur baru wajib tuntas lintas lapisan (*Types → Service → Vault/Persistence → API Route → UI Component → i18n EN/ID → Unit/Integration Tests*).
4. **Verification Gate Wajib per Batch:**
   ```bash
   pnpm exec tsc --noEmit && pnpm run test:unit && pnpm exec tsx scripts/check-i18n.ts && pnpm test:screenshot-guard && pnpm build
   ```
   Untuk batch yang menyentuh UI (`Batch 0`, `Batch 1B`, `Batch 2`), wajib tambahkan `pnpm run test:e2e`.

---

## BATCH 0 — P0-POLISH (Hardening Pasca-V4-P0)

*Eksekusi seluruh tiket Batch 0 dalam 1 sesi prompt untuk menutup sisa celah teknis kecil pada V4-P0.*

### Tiket `P0-A`: Normalisasi Dimensi & Channel Buffer `sharp` pada Pixel Diff
- **Latar Belakang:** Perbandingan RGBA per piksel via `sharp` di `liveMultiToolExecutorService.ts` berisiko melempar error atau menghasilkan diff palsu ketika dua screenshot memiliki tinggi halaman (*full-page height*) atau jumlah channel (RGB vs RGBA) berbeda.
- **Target File:** `src/services/liveMultiToolExecutorService.ts`, `src/__tests__/noFabrication.test.ts`
- **Spesifikasi Teknis:**
  1. Pastikan kedua buffer gambar dikonversi seragam ke `ensureAlpha().raw()` sebelum perbandingan piksel.
  2. Jika dimensi `(w1, h1)` dan `(w2, h2)` berbeda, potong ke irisan bersama (`targetW = Math.min(w1, w2)`, `targetH = Math.min(h1, h2)`) dengan titik asal `(0, 0)` dan catat metadata `dimensionDelta: { baseline: { width: w1, height: h1 }, current: { width: w2, height: h2 }, widthDiff: Math.abs(w1 - w2), heightDiff: Math.abs(h1 - h2) }`.
  3. Tangani kegagalan decode gambar korup secara bersih (kembalikan `status: 'FAILED'`, `visualParity: null`, pesan error eksplisit—jangan pernah fallback ke angka buatan).
- **Acceptance Criteria:**
  - Unit test di `noFabrication.test.ts` menguji perbandingan dua PNG berbeda tinggi dan PNG RGB vs RGBA tanpa *throw*, dengan skor deterministik `0`–`100` dan `provenance: 'MEASURED_PIXEL_DIFF'`.

### Tiket `P0-B`: Pagar Regresi Tipografi `font-mono`
- **Latar Belakang:** Pembersihan `font-mono` pada V4-P0 perlu dikunci secara otomatis agar tidak kembali masuk ke judul atau paragraf di iterasi mendatang.
- **Target File:** `src/__tests__/noFabrication.test.ts`
- **Spesifikasi Teknis:**
  1. Tambahkan tes statis yang memindai seluruh berkas di `src/components/` dan `src/app/page.tsx`.
  2. Fail test apabila tag `<h1`, `<h2`, `<h3`, `<h4`, atau `<p` membawa kelas `font-mono` di atribut `className`-nya, kecuali elemen tersebut memiliki penanda eksplisit `data-mono-allowed="true"` (khusus cuplikan kode/log/ID).
- **Acceptance Criteria:**
  - Seluruh komponen saat ini lulus pagar regresi dan pelanggaran sintetis terdeteksi oleh `pnpm run test:unit`.

### Tiket `P0-C`: Sinkronisasi E2E Pasca-V4-P0 & Hygiene `.gitignore`
- **Target File:** `e2e/onespec-enterprise-gate.spec.ts`, `.gitignore`
- **Spesifikasi Teknis:**
  1. Pastikan `test-results/`, `playwright-report/`, dan `.onespec-vault/` tercatat di `.gitignore`.
  2. Tambahkan asersi di `e2e/onespec-enterprise-gate.spec.ts` yang memverifikasi Step 07 menampilkan status jujur (`NOT_RUN` atau `MEASURED_PIXEL_DIFF`) pada Engine 03 serta label `Unvalidated Template` / `Templat Belum Divalidasi` untuk skrip non-Playwright.
- **Acceptance Criteria:**
  - `pnpm run test:e2e` lulus 100% dengan 0 `console.error` dan 0 pelanggaran WCAG 2.2 AA (`critical`/`serious`).

---

## BATCH 1A — P1 CORE WORKFLOW: Journey Recorder & UAT Berbasis Notulen

*Fokus: Menjembatani pekerjaan Technical Writer, QA Manual, dan QA Automation untuk alur E2E lintas layar.*

### Tiket `P1-01`: Interactive Journey Recorder (1x Rekam → SOP + Bukti UAT + Playwright POM)
- **Tujuan:** Mempromosikan rekaman *Guided Browser Session* (alur nyata *Login → Buat → Simpan → Verifikasi Tabel → Edit/Hapus*) menjadi 3 artefak terverifikasi yang saling sinkron.
- **Target File:**
  - `src/types/journey.ts` *(baru)*
  - `src/services/crawler/journeyRecorder.ts` *(baru)*
  - `src/services/testing/pomGenerator.ts` *(baru)*
  - `src/app/api/discovery/interactive-session/route.ts`
  - `src/services/iso26514UserManualService.ts`
  - `src/services/unifiedReportGenerator.ts`
  - `src/components/ingestion/Step01IngestionWorkbench.tsx`
  - `src/lib/i18n.tsx`
  - `src/__tests__/journeyRecorder.test.ts` *(baru)*
- **Spesifikasi Teknis:**
  1. Definisikan kontrak `RecordedJourney` & `JourneyStep`:
     - Setiap langkah merekam: `stepIndex`, `action` (`navigate | click | fill | select | check | submit`), `url`, `locatorCandidates` (prioritas: `getByTestId` → `getByRole` → `getByLabel` → CSS unik terverifikasi `count === 1`), `boundingBox`, `inputValueMasked` (field sensitif/password wajib dimask), `screenshotAssetUrl` (via `assetStoreService.ts`), dan `triggeredApis` (respons HTTP dalam jendela 1500ms pasca-aksi, header auth/cookie di-redact).
  2. Bangun **3-in-1 Artifact Generator** dari `RecordedJourney`:
     - **SOP Step-by-Step (ISO 26514):** langkah bernomor siap baca + *screenshot* dengan kotak sorotan (*highlight bounding box* via SVG overlay/sharp) di elemen target.
     - **UAT Execution Evidence:** tabel terstruktur `Step | Action | Input (Masked) | Expected UI/API | Actual | Screenshot Ref | Timestamp | Verdict` yang masuk ke ekspor DOCX/XLSX.
     - **Playwright Page Object Model (`pomGenerator.ts`):** menghasilkan `pages/<moduleSlug>.page.ts` + `tests/<journeySlug>.spec.ts` lengkap dengan *assertion* status HTTP API yang tertangkap, siap dijalankan langsung oleh `playwrightRealRunner.ts`.
  3. Tambahkan provenance `'EMPIRICAL_JOURNEY_RECORDING'` pada `src/types/provenance.ts` dan `EvidenceChip.tsx`.
- **Acceptance Criteria:**
  - Unit & integration test memverifikasi rekaman journey menghasilkan JSON `RecordedJourney` valid, tidak membocorkan password/token, menghasilkan kode POM + `.spec.ts` yang lulus typecheck (`tsc --noEmit`), dan terhubung ke generator User Manual + UAT Report.

### Tiket `P1-04`: Eksekusi UAT dari Notulen Pemangku Kepentingan (Gherkin → Playwright)
- **Tujuan:** Menghilangkan ketergantungan validasi sirkular dengan mengonversi kriteria penerimaan manusia (Tab *Human Stakeholder Notes*) menjadi skenario UAT & E2E terukur.
- **Target File:**
  - `src/services/testing/gherkinToPlaywright.ts` *(baru)*
  - `src/services/sdlcCompiler.ts`
  - `src/components/rtm/RtmSpreadsheetGrid.tsx`
  - `src/__tests__/gherkinToPlaywright.test.ts` *(baru)*
- **Spesifikasi Teknis:**
  1. Parse blok Gherkin bilingual (`Feature/Fitur`, `Scenario/Skenario`, `Given/Diberikan`, `When/Ketika`, `Then/Maka`, `And/Dan`) dari `humanStakeholderNotes` menjadi `UatAcceptanceScenario[]` bertag `provenance: 'SOURCE_REQUIREMENT'`.
  2. Cocokkan tiap langkah ke rute, kontrol DOM, dan *verified locator* di `SystemIR`.
  3. Untuk skenario yang seluruh langkahnya terpetakan, hasilkan skrip Playwright E2E dengan *test data prefix* `ONESPEC_TEST_` dan hook `afterEach` pembersihan (*teardown*).
  4. Untuk langkah yang tidak memiliki kecocokan locator/rute di `SystemIR`, tandai jujur sebagai `status: 'BLOCKED_UNMAPPED'` disertai alasan (dilarang meloloskan secara otomatis).
- **Acceptance Criteria:**
  - Skenario dari notulen manusia tampil dengan tag `SOURCE_REQUIREMENT` di RTM, terpisah jelas dari skenario hasil *as-built discovery*, dan kasus unmapped selalu berstatus `BLOCKED_UNMAPPED`.

---

## BATCH 1B — P1 FUNCTIONAL UI & VISUAL REGRESSION GOVERNANCE

*Fokus: Menaikkan kualitas pengujian visual & fungsional widget (tabel, sortir, filter, paginasi, form) dari smoke ke asersi fungsional nyata.*

### Tiket `P1-02`: Functional UI Widget Verifier (`widgetBehaviorRunner.ts`)
- **Target File:**
  - `src/services/testing/widgetBehaviorRunner.ts` *(baru)*
  - `src/services/testing/playwrightRealRunner.ts`
  - `src/app/api/runner/execute/route.ts`
  - `src/__tests__/widgetBehaviorRunner.test.ts` *(baru)*
- **Spesifikasi Teknis:**
  1. Bangun verifikator perilaku widget nyata untuk modul yang mengandung tabel atau form:
     - **Table Sort:** deteksi header kolom interaktif (`th button, th[aria-sort], th[role="columnheader"]`), klik 1x → verifikasi urutan baris pertama/kumpulan teks baris berubah secara nyata (`beforeOrder !== afterOrder`).
     - **Table Search & Reset:** ambil cuplikan teks nyata dari baris pertama tabel → isi input pencarian → verifikasi jumlah baris tersaring (`filteredCount > 0 && filteredCount <= initialCount`) → bersihkan input / klik Reset → verifikasi jumlah baris kembali ke `initialCount`.
     - **Pagination:** jika kontrol *Next Page* aktif (`enabled`), klik → verifikasi isi baris halaman berubah dan tidak terjadi error konsol.
     - **Empty Form Validation (Sandbox/Staging Only):** hanya jika `environmentDetector.ts` mengizinkan lingkungan non-produksi, klik tombol Submit saat form kosong → verifikasi muncul pesan validasi inline (`[aria-invalid="true"]`, `[role="alert"]`, HTML5 `:invalid`) atau respons HTTP `400/422` (jika terjadi `500` atau crash halaman, tandai `FAILED`).
  2. Setiap hasil pengujian wajib mencatat `assertionLevel: 'FUNCTIONAL'` dan `provenance: 'EMPIRICAL_PLAYWRIGHT'`.
- **Acceptance Criteria:**
  - Integration test dengan server HTML lokal (`127.0.0.1:0`) membuktikan keempat perilaku widget menghasilkan `PASSED` pada halaman normal dan `FAILED` pada halaman yang sengaja dirusak (sort tidak berubah, reset gagal, atau submit kosong memicu 500).

### Tiket `P1-03`: Visual Regression Diff Image & Baseline Approval Flow
- **Target File:**
  - `src/services/liveMultiToolExecutorService.ts`
  - `src/services/workspaceVaultService.ts`
  - `src/app/api/workspace/vault/route.ts`
  - `src/components/runner/RunnerTelemetryTab.tsx`
  - `src/lib/i18n.tsx`
  - `src/__tests__/visualBaselineApproval.test.ts` *(baru)*
- **Spesifikasi Teknis:**
  1. Ketika `MEASURED_PIXEL_DIFF` mendeteksi perubahan piksel (`visualParity < 100`), buat buffer gambar *visual diff* (piksel berubah diwarnai sorotan merah kontras tinggi via `sharp`) dan simpan ke `assetStoreService.ts` sehingga dapat dirender di UI.
  2. Pada panel Engine 03 (`RunnerTelemetryTab.tsx`), tampilkan perbandingan 3 kolom (**Baseline | Current | Diff Overlay**) lengkap dengan metrik `diffPixelCount`, `totalPixels`, `visualParity`, dan `dimensionDelta`.
  3. Tambahkan endpoint aksi `action: 'approve-visual-baseline'` di `POST /api/workspace/vault`:
     - Memperbarui baseline secara terisolasi hanya untuk pasangan `(projectId, routePath)` aktif.
     - Mencatat jejak audit persetujuan (`approvedBy`, `role`, `approvedAt`, `previousAssetHash`, `newAssetHash`) dari `userProfile.ts`.
- **Acceptance Criteria:**
  - Menyetujui baseline hanya mengubah `projectId` aktif, menyimpan audit trail, dan eksekusi ulang terhadap gambar yang sama langsung menghasilkan `100% Parity`.

---

## BATCH 2 — P2 TECHNICAL WRITER STUDIO & DATA-DRIVEN / CONTRACT TESTING

*Fokus: Menjadikan dokumen hasil OneSpec langsung siap kirim ke klien/manajemen tanpa edit ulang manual di Word/Excel, sekaligus memperkuat uji API.*

### Tiket `P2-01`: Technical Writer Inline Editor & Pin Studio (`HUMAN_VERIFIED` Lock)
- **Target File:**
  - `src/types/sdlc.ts`
  - `src/services/workspaceVaultService.ts`
  - `src/app/api/workspace/vault/route.ts`
  - `src/components/portal/SingleProductDeepReader.tsx`
  - `src/components/shared/ModuleScreenshot.tsx`
  - `src/services/docs/documentQualityGate.ts`
  - `src/services/modernDocumentExporter.ts`
  - `src/lib/i18n.tsx`
  - `src/__tests__/humanVerifiedOverrides.test.ts` *(baru)*
- **Spesifikasi Teknis:**
  1. Tambahkan struktur `manualOverrides` per `moduleId` pada state Vault:
     - `sopSteps`, `controlDescriptions`, `prerequisites`, `businessNotes`, dan `pinOverrides` (`{ pinId, xPercent, yPercent, hidden, customLabel }`).
     - Setiap override menyimpan metadata `{ provenance: 'HUMAN_VERIFIED', verifiedBy, verifiedAt }`.
  2. Di `SingleProductDeepReader.tsx` & `ModuleScreenshot.tsx`, sediakan mode **Edit Doc & Pins**:
     - Technical Writer dapat menyunting teks SOP/deskripsi tombol secara *inline*, menggeser koordinat pin (*drag/adjust*), atau menyembunyikan pin yang tidak relevan, lalu menyimpannya ke Vault.
  3. Pada `workspaceVaultService.ts`, saat proyek di-*crawl* ulang, seluruh field berstatus `HUMAN_VERIFIED` **wajib dipertahankan** (tidak tertimpa hasil crawl otomatis) dan otomatis menjadi sumber utama pada `documentQualityGate.ts` serta ekspor `.docx` / `.html`.
- **Acceptance Criteria:**
  - Unit test membuktikan override `HUMAN_VERIFIED` bertahan melintasi siklus *re-crawl* dan muncul persis di output DOCX/HTML.

### Tiket `P2-02`: Data-Driven Testing (DDT) Matrix (Import CSV/JSON → Run → Export Excel QA)
- **Target File:**
  - `src/services/testing/ddtMatrixRunner.ts` *(baru)*
  - `src/components/rtm/Step04RtmWorkbench.tsx`
  - `src/services/unifiedReportGenerator.ts`
  - `src/lib/i18n.tsx`
  - `src/__tests__/ddtMatrixRunner.test.ts` *(baru)*
- **Spesifikasi Teknis:**
  1. Tambahkan parser CSV/JSON yang aman (termasuk proteksi *CSV Formula Injection* untuk sel yang diawali `=`, `+`, `-`, `@`) dengan kolom baku: `scenarioId`, `caseType` (`POSITIVE | NEGATIVE | BOUNDARY`), `payloadJson`, `expectedStatus`, `expectedText`.
  2. Eksekusi seluruh baris secara deterministik melalui `apiChainRunner.ts` atau `playwrightRealRunner.ts` (dengan guard `environmentDetector.ts`).
  3. Tambahkan sheet khusus **`DDT Execution Matrix`** pada ekspor **Excel QA Workbook (`.xlsx`)** yang memuat data input (ter-masking bila sensitif), hasil aktual, durasi ms, verdict, dan *provenance*.
- **Acceptance Criteria:**
  - Integration test mengeksekusi >=3 baris data (`POSITIVE`, `NEGATIVE`, `BOUNDARY`) ke server uji lokal dan memverifikasi hasil tercatat di buffer `.xlsx` valid (`PK\x03\x04`).

### Tiket `P2-03`: Adapter Schemathesis (OpenAPI 3.1 Property-Based Fuzzing)
- **Target File:**
  - `src/services/testing/schemathesisAdapter.ts` *(baru)*
  - `src/app/api/runner/execute/route.ts`
  - `src/components/runner/RunnerIntegrationsTab.tsx`
  - `src/__tests__/schemathesisAdapter.test.ts` *(baru)*
- **Spesifikasi Teknis:**
  1. Deteksi binary `schemathesis` (`which schemathesis`) atau Docker (`docker image inspect schemathesis/schemathesis`).
  2. Jika tidak tersedia, kembalikan `{ status: 'TOOL_NOT_INSTALLED', provenance: 'NOT_RUN', installHint }`.
  3. Jika tersedia dan target lolos `environmentDetector.ts` (non-produksi), jalankan Schemathesis terhadap berkas OpenAPI 3.1 sementara dari `SystemIR`, parse laporan JSON kegagalan skema/5xx, dan beri tag `provenance: 'EMPIRICAL_SCHEMATHESIS'`.
- **Acceptance Criteria:**
  - Parser laporan Schemathesis teruji dengan fixture JSON riil dan jalur fallback `TOOL_NOT_INSTALLED` teruji saat binary absen.

---

## BATCH 3 — P3 SECURITY ADAPTERS, REPO QUALITY & STANDARD ARCHITECTURE EXPORT

*Fokus: Integrasi tool standar industri di lapisan AppSec, analisis repo .NET, dan ekspor C4 standar Structurizr.*

### Tiket `P3-01`: Adapter OWASP ZAP (Impor OpenAPI / HAR)
- **Target File:** `src/services/security/zapAdapter.ts` *(baru)*, `src/app/api/security/dast-probe/route.ts`, `src/components/security/OwaspDastWorkbench.tsx`, `src/__tests__/zapAdapter.test.ts` *(baru)*
- **Spesifikasi Teknis:**
  1. Deteksi ketersediaan `zap-api-scan.py` atau Docker image `ghcr.io/zaproxy/zaproxy:stable`.
  2. Jalankan scan pasif/API hanya pada target non-produksi dengan impor langsung OpenAPI 3.1 dari `SystemIR`.
  3. Parse output JSON ZAP (`alerts`, `riskcode`, `cweid`, `wascid`, `uri`, `solution`) ke Step 09 dengan tag `provenance: 'EMPIRICAL_ZAP'`, atau tampilkan jujur `TOOL_NOT_INSTALLED` bila tidak terpasang.

### Tiket `P3-02`: Parser `.NET` & Adapter Kualitas/Keamanan Repo (Semgrep, Gitleaks, OSV, CycloneDX)
- **Target File:** `src/services/ast/regexRouteAnalyzer.ts`, `src/services/security/repoSecurityAdapters.ts` *(baru)*, `src/__tests__/repoSecurityAdapters.test.ts` *(baru)*
- **Spesifikasi Teknis:**
  1. Perluas `regexRouteAnalyzer.ts` agar mengekstrak rute ASP.NET Core / C# (`[Route("...")]`, `[HttpGet]`, `[HttpPost]`, `[HttpPut]`, `[HttpDelete]`, serta Minimal API `app.MapGet/MapPost/MapPut/MapDelete`).
  2. Tambahkan adapter opsional untuk `semgrep --json`, `gitleaks detect --report-format json`, dan `osv-scanner --format json` (masing-masing mengembalikan `TOOL_NOT_INSTALLED` bila binary tidak ada).
  3. Bangun generator **CycloneDX 1.5 SBOM JSON** deterministik langsung dari `package.json` dan `pnpm-lock.yaml` (tanpa bergantung binary eksternal).

### Tiket `P3-03`: Ekspor Structurizr DSL (C4) & SchemaSpy Metadata
- **Target File:** `src/services/architecture/structurizrExporter.ts` *(baru)*, `src/components/shared/ExportBundleDropdown.tsx`, `src/app/api/export/document/route.ts`, `src/__tests__/structurizrExporter.test.ts` *(baru)*
- **Spesifikasi Teknis:**
  1. Konversi `SystemIR` (Actors, Containers/Modules, Components/Endpoints, Data Stores) menjadi berkas **Structurizr DSL (`.dsl`)** yang valid secara sintaks C4 (`workspace { model { ... } views { ... } }`).
  2. Sertakan ekspor metadata ERD standar XML/JSON yang kompatibel untuk inspeksi lanjutan (misalnya SchemaSpy) khusus untuk tabel ber-provenance `DB_CATALOG_LIVE` / `ORM_MIGRATION_AST`.
  3. Tambahkan opsi unduh `.dsl` di `ExportBundleDropdown.tsx` beserta label i18n EN & ID.

---

## Urutan Eksekusi & Template Prompt Cepat untuk Gemini 4 Hydrogen (`xhigh`)

Urutan batch yang direkomendasikan agar dampaknya langsung terasa pada pekerjaan Technical Writer & QA:

1. **Batch 0** (`P0-A`, `P0-B`, `P0-C`) — Hardening final V4-P0
2. **Batch 1A** (`P1-01`, `P1-04`) — *Journey Recorder 3-in-1* & *UAT dari Notulen*
3. **Batch 1B** (`P1-02`, `P1-03`) — *Functional Widget Verifier* & *Visual Diff Approval Flow*
4. **Batch 2** (`P2-01`, `P2-02`, `P2-03`) — *TW Inline Editor `HUMAN_VERIFIED`*, *DDT Matrix*, & *Schemathesis*
5. **Batch 3** (`P3-01`, `P3-02`, `P3-03`) — *OWASP ZAP*, *Repo Security + .NET + SBOM*, & *Structurizr DSL*

### Template Prompt Eksekusi per Batch (Salin ke Antigravity)
```markdown
Baca `docs/V5_TW_QA_ATOMIC_BACKLOG.md` secara menyeluruh, termasuk bagian "Protokol Eksekusi Agent".
Eksekusi **[NAMA BATCH, mis. BATCH 0 atau BATCH 1A]** secara tuntas (*full-stack vertical slice*):
1. Baca seluruh file target dan kontrak tipe terkait terlebih dahulu sebelum mengubah kode.
2. Implementasikan semua tiket pada batch ini tanpa placeholder, tanpa fabrikasi metrik, dan dengan dukungan i18n EN/ID lengkap.
3. Buat unit/integration test yang diminta dan pastikan seluruh aturan di `src/__tests__/forbiddenPatterns.json` tetap terjaga.
4. Jalankan seluruh Verification Gate (`tsc --noEmit`, `test:unit`, `check-i18n`, `test:screenshot-guard`, `build`, dan `test:e2e` bila menyentuh UI) hingga 100% PASS.
5. Buat commit terpisah yang rapi per tiket, lalu laporkan ringkasan perubahan dan hasil verifikasinya.
```