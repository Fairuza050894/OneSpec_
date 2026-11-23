# ONESPEC V2: AUDIT & REVAMP SPEC (untuk dieksekusi AI)

> Dokumen ini ditulis agar **AI coding (mis. Antigravity 3.8 Flash)** bisa mengerjakan perbaikan secara berurutan, kecil, dan terverifikasi.
> Sumber: audit atas `src_1.zip` (±72 ribu baris TS/TSX) dan 17 screenshot terbaru. Aplikasi **tidak dijalankan** oleh auditor; semua temuan "VERIFIED-CODE" dibaca langsung dari kode.
> Nomor baris adalah snapshot saat audit dan bisa bergeser. **Cari dengan `grep`, jangan percaya nomor baris.**

---

## 0. ATURAN KERJA UNTUK AI (WAJIB, BACA SEBELUM MENGUBAH APA PUN)

| # | Aturan |
|---|--------|
| R1 | Kerjakan **satu tiket per giliran**, urut sesuai bagian 4. Setelah satu tiket selesai, **berhenti** dan kirim laporan (format bagian 7). Jangan lanjut sebelum diminta. |
| R2 | Sebelum mengubah, **buka dan baca** semua file yang tercantum di tiket. Gunakan `grep -rn "<kata kunci>"` untuk menemukan lokasi sebenarnya. |
| R3 | **Dilarang mengarang** data, angka, hash, hasil tes, atau referensi sertifikat. Jika sesuatu tidak bisa dihitung dari data nyata, tampilkan `N/A` atau `NOT_RUN`, bukan angka bagus. |
| R4 | **Dilarang hardcode** hal yang spesifik target: username, nama aplikasi, label menu, URL, IP. Semua harus datang dari input/konfigurasi project. |
| R5 | Setiap angka yang tampil di UI harus punya `provenance` (bagian 3). Angka tanpa provenance tidak boleh dirender. |
| R6 | **Jangan menambah dependensi** baru kecuali tiket menyebutkannya. |
| R7 | Jangan mengubah file di luar daftar tiket. Jika terpaksa, tulis alasannya di laporan. |
| R8 | Jika ada keraguan atau info kurang: tulis pertanyaan ke `docs/QUESTIONS.md`, **berhenti**, dan tunggu jawaban. Jangan berasumsi diam-diam. |
| R9 | Setelah tiap tiket jalankan: `pnpm test:types` dan perintah test yang ada di `package.json` (cari skrip yang menjalankan folder `src/__tests__`; jika belum ada skrip, tambahkan `"test": "vitest run"` **hanya jika** test sudah memakai vitest, lainnya ikuti runner yang dipakai). Tempel output ringkasnya di laporan. |
| R10 | Tambahkan/ubah **test otomatis** untuk setiap tiket di `src/__tests__/` sesuai bagian "Kriteria terima". Tiket tanpa test dianggap belum selesai. |
| R11 | Pesan commit: `fix(T-XX): <ringkasan>` atau `feat(T-XX): ...`. Satu commit per tiket. |
| R12 | Perubahan tipe data publik harus kompatibel mundur atau disertai migrasi (lihat T-13). |
| R13 | Teks UI baru wajib lewat sistem i18n (`src/lib/i18n.tsx`), bukan string langsung di komponen. |
| R14 | Jangan menyembunyikan masalah dengan mengganti warna atau label menjadi hijau. Perbaiki sumber datanya. |

---

## 1. RINGKASAN AUDIT V2

### 1.1 Kemajuan yang **terverifikasi** (pertahankan, jangan dirusak)

| Area | Bukti |
|------|-------|
| Validasi SSRF + blok metadata cloud | `src/lib/serverSecurity.ts` (`validateUrlForSsrf`), dipakai di `api/discovery/proxy-request` |
| Isolasi cookie sesi per origin | `filterSafeCookiesForTarget` di `proxy-request` |
| CORS Fastify diperketat | `src/server/index.ts` memakai allowlist, bukan `origin: true` |
| Middleware untuk request mutasi | `src/middleware.ts` (cakupan masih parsial, lihat T-02) |
| `rea-agents@latest` dihapus | komentar "Supply-Chain Lock" di `reaBridge.ts`; tidak ada lagi `@latest` di `services/` |
| k6 nyata jika terpasang, fallback diberi label `HTTP_CONCURRENCY_PROBE` | `api/runner/execute/route.ts` |
| Fabrikasi `vus × 28` dan latensi `Math.random` di runner **sudah dihapus** | idem |
| Z3 jujur di level service: `SPEC_GENERATED / NOT_SOLVED` bila Z3 tidak ada | `smtFormalVerifierService.ts` |
| Gate rilis sekarang `NO GO` saat 49/57 lulus | screenshot S7 dan `computeUnifiedQualityMetrics` |
| Test otomatis ditambahkan (3 file, 12 test) | `src/__tests__/` |
| UI: toggle Executive/Technical, Export Bundle terkonsolidasi, Mask PII, tab Stakeholder Notes jadi tab pertama, banner "AS-BUILT BASELINE" di Gap Audit, badge `RULE_BASED_HEURISTIC` | screenshot S1, S6, S8, S14 |
| `page.tsx` turun dari 5.203 ke 4.447 baris, komponen mulai dipecah | `components/ingestion`, `executive`, dsb. |

### 1.2 Temuan utama yang masih ada

1. **Auth bypass** di `verifyInternalOriginOrToken` (token apa pun ≥16 karakter lolos; cek origin pakai `startsWith`).
2. **Middleware tidak menutup** `/api/runner`, `/api/security`, `/api/workspace*`, `/api/export`, `/api/enterprise`. Rute yang menjalankan Chromium, k6, dan probe aktif tidak terlindungi.
3. **Data basi (stale) tampil dengan label baru.** Timestamp di screenshot (`2026-11-17T04:50Z`) lebih tua dari perbaikan kode. Akibatnya layar Z3 menampilkan header "Z3 Binary Not Installed" bersamaan dengan baris `UNSAT / PROVEN_CORRECT` dan "Formal Trust 100%".
4. **Segel kriptografi palsu.** "SHA256" di step 08 adalah 32 karakter hex dari hash 32-bit ditambah `Date.now()`, berlabel "ECDSA-P256-SHA256" tanpa tanda tangan.
5. **Delphi ARB hardcoded.** Stance `APPROVE/CHALLENGE` ditulis tetap per indeks; hasil "UNANIMOUSLY APPROVED 98%" muncul saat gate runner `NO GO`.
6. **Sanitizer memakai regex rusak dan overfit** ke satu aplikasi (`|id|en|` tanpa batas kata; `fairuza.restu`, `katalog`, `sales quotation` ditulis permanen).
7. Label ISO masih salah rujuk (ISO 5055 dipakai sebagai "SRE Readiness").

---

## 2. REGISTRI TEMUAN

Status: **VC** = diverifikasi di kode · **VS** = terlihat di screenshot · **H** = hipotesis, verifikasi dulu.

### 2.1 Keamanan

| ID | Sev | Temuan | Lokasi (cari dengan grep) | Status |
|----|-----|--------|---------------------------|--------|
| F-01 | Kritis | Token sesi apa pun dengan panjang ≥16 dianggap sah | `lib/serverSecurity.ts` → `if (sessionToken && sessionToken.length >= 16)` | VC |
| F-02 | Kritis | Cek origin memakai `startsWith`; `http://localhost:3000.evil.com` lolos. Cabang "no Origin + Host localhost" meloloskan klien non-browser | idem, `allowedOrigins.some(... startsWith` dan `isLocalHost` | VC |
| F-03 | Tinggi | Matcher middleware hanya `/api/sdlc/*` dan `/api/discovery/*` | `src/middleware.ts` → `config.matcher` | VC |
| F-04 | Tinggi | `validateUrlForSsrf` hanya dipakai di `proxy-request`. Belum dipakai di `runner/execute`, `security/dast-probe`, `discoveryRoutes.ts`, `blindCrawlerService`, `deepSpaHarvester`, `owaspDastService`, `liveMultiToolExecutorService`, `architectureDeconstructor` | `grep -rn "fetch(" src/app/api src/server src/services` | VC |
| F-05 | Sedang | Validator hanya memeriksa hostname: tanpa resolusi DNS, tanpa `redirect: 'manual'`, tanpa `100.64.0.0/10`, `::ffff:a.b.c.d`, dan `fc00::/7` penuh (hanya `fc00:` dan `fd00:` literal) | `lib/serverSecurity.ts` | VC |
| F-06 | Tinggi | URL disisipkan langsung ke skrip k6: `http.get('${primaryProbeUrl}'` (injeksi kode bila URL memuat `'`) | `api/runner/execute/route.ts` | VC |
| F-07 | Sedang | `Math.random` masih dipakai di `workspaceVaultService`, `architectureDeconstructor`, `selfHealingPatchService`, `triModalDiscoveryService`. Cek apakah dipakai untuk ID/sesi (screenshot S15: `Session: OP-8NKR6I`) | `grep -rn "Math.random" src/services src/lib src/app/api` | VC (pemakaian: H) |
| F-08 | Sedang | Autentikasi ke aplikasi OneSpec sendiri tidak ada (tidak ada user/role). Persetujuan rilis memakai teks bebas | Step 12, `Step12ExecutiveSummaryWorkbench.tsx` | VC |
| F-09 | Sedang | WebSocket `ws://127.0.0.1:8080/ws/runner-stream`: belum terverifikasi apakah Origin diperiksa saat upgrade | `server/index.ts`, `server/routes/*` | H |

### 2.2 Integritas bukti (paling penting untuk klaim ISO)

| ID | Sev | Temuan | Lokasi | Status |
|----|-----|--------|--------|--------|
| F-10 | Kritis | Digest "SHA256" bukan SHA-256: `Math.abs(hashNum).toString(16).padStart(16,'0') + Date.now().toString(16).padStart(16,'0')`. Berlabel `ECDSA-P256-SHA256` tanpa tanda tangan sama sekali | `services/complianceBinderService.ts` (~baris 365–390) | VC, VS (S11) |
| F-11 | Kritis | Stance Delphi ditulis tetap (`stance: 'APPROVE'` dst.), referensi bukti fiktif ("ISO 29119 Test Completion Certificate"), "98% convergence" dan "UNANIMOUSLY APPROVED" tidak dihitung dari data | `services/delphiConsensusService.ts` (±baris 120–240) | VC, VS (S14) |
| F-12 | Tinggi | `formalTrustScore` = 100 saat Z3 **tidak** terpasang | `smtFormalVerifierService.ts` → `: (totalInvariants > 0 ? 100 : 0)` | VC, VS (S13) |
| F-13 | Tinggi | Data basi: key `localStorage` `onespec_active_workspace_v2` tanpa versi skema/engine. State hasil kompilasi lama tampil di UI baru | `app/page.tsx` (`onespec_active_workspace_v2`) | VC; penyebab layar S13 = H kuat (timestamp 2026-11-17T04:50Z) |
| F-14 | Tinggi | Badge `EMPIRICAL` ditulis permanen di JSX (`text-[9px]`), tidak dibaca dari data provenance. Mode fallback `HTTP_CONCURRENCY_PROBE` tetap tampil `EMPIRICAL` dan "k6 Load Testing ... SLO PASS" | `components/runner/LiveRunnerWorkbench.tsx` (~1496–1562); `sdlcCompiler.ts` (~254) | VC, VS (S7, S10) |
| F-15 | Tinggi | UI menampilkan VU/durasi yang **diminta** (50 VU/30s), sedangkan eksekusi dibatasi `Math.min(vus,20)` / `Math.min(durationSeconds,5)`; di fallback "VU" = jumlah probe. Throughput 3 req/s di sebelah 50 VU membingungkan | `api/runner/execute/route.ts` | VC, VS (S7) |
| F-16 | Sedang | Patch `.patch` berisi `index 0000000..<random/hardcoded>` dan menarget file yang belum tentu ada; kemungkinan tidak bisa `git apply` | `services/selfHealingPatchService.ts` | VC (index); keterterapan: H |
| F-17 | Sedang | Gap Auditor mode as-built masih menghitung "28 COMPLIANT". Spesifikasi diturunkan dari kode yang sama, jadi kepatuhan tak bermakna | `services/gapAuditorService.ts`, `GapAuditorWorkbench.tsx` | VC (banner), VS (S6) |
| F-18 | Sedang | Durasi per-tes non-browser dihitung rumus (`measuredEpLat + ((idx*6)%24)`), bukan diukur | `api/runner/execute/route.ts` (~baris 362) | VC |
| F-19 | Sedang | Skor/verdict DAST ("VERIFIED SECURE", "HTTP 429 observed after threshold breach") belum terbukti berasal dari respons nyata | `services/owaspDastService.ts`, `api/security/dast-probe` | H |
| F-20 | Sedang | Persetujuan rilis aktif walau gate `NO GO` (runner) dan data stale; prasyarat adalah checkbox yang sudah tercentang manual; kolom "Operator / Approver Name" berisi jabatan | Step 12, screenshot S15 | VS |
| F-21 | Sedang | ISO 5055 dipakai sebagai "SRE Readiness Score" (ISO/IEC 5055 mengukur kualitas kode sumber otomatis) | `api/sdlc/ci-gate/route.ts` | VC |
| F-22 | Rendah | "100% (2/2 controls)" untuk ISO 27001/PCI-DSS menyiratkan kepatuhan penuh dari 2 kontrol | Step 08, screenshot S11 | VS |

### 2.3 Kualitas konten & generalisasi

| ID | Sev | Temuan | Lokasi | Status |
|----|-----|--------|--------|--------|
| F-23 | Tinggi | Regex pembersih: `.replace(/⌘k|ctrl\+k|id|en|fairuza\.restu|.../gi, '')` tanpa batas kata. Menghapus substring `id` dan `en` dari kata apa pun (mis. "identity", "endpoint", "Menu") | `services/sdlcCompiler.ts` (~baris 461) | VC |
| F-24 | Tinggi | Daftar noise berisi kata spesifik satu target: `fairuza.restu`, `admin`, `katalog`, `sales quotation`, `menu profil pengguna`. Alat akan salah menyaring di aplikasi lain | `sdlcCompiler.ts` (~115, 148), `deepSpaHarvester.ts` (~1462) | VC |
| F-25 | Sedang | Tes login memakai skenario "pencarian" dan "filter dropdown" dari dropdown domain pada `/login` | screenshot S4 (TS-MOD01-03..05) | VS |
| F-26 | Sedang | Nilai contoh salah tipe: `Table-Pagination-Rows-Per-Page` diisi `JKT-SUB-001` | screenshot S2 | VS |
| F-27 | Sedang | "Business Rules (BRD)" diturunkan dari hasil crawl (`Sign-in Surface (http://...)`), KPI standar "100.00% Functional Conformance". Ini dokumentasi as-built berlabel BRD | screenshot S3, `sdlcCompiler.ts` (~401–470) | VS |
| F-28 | Sedang | Teks BR memuat chrome UI dan PII: "⌘ K, ID, fairuza.restu" | screenshot S3, S17 (kemungkinan data basi; tetap perlu uji ulang setelah T-16) | VS |
| F-29 | Sedang | Gambar rusak (alt text saja) dan pin callout melayang tanpa screenshot | screenshot S16 | VS |
| F-30 | Rendah | `Regex(^.{6,64}$)` kurung tidak seimbang pada INV-SMT-002; ID `field-_r_d_`, `select_3` jadi nama invarian | screenshot S13 | VS (kemungkinan data basi) |
| F-31 | Rendah | `Controller Source: http://10.10.15.79:3000/:1` dan `Handler Symbol: get_root` pada mode black-box (tidak ada kode sumber) | screenshot S5 | VS |

### 2.4 UI/UX (dari screenshot)

| ID | Sev | Temuan | Layar |
|----|-----|--------|-------|
| U-01 | Tinggi | Toolbar runner: tombol "SQL Remed…" terpotong, tertimpa kontrol VUs/Dur | S7–S10 |
| U-02 | Tinggi | Seluruh UI memakai monospace termasuk paragraf; label 9–11px berwarna abu | semua |
| U-03 | Tinggi | Navigasi 4 tingkat: Studio/Library → Fase → Step (12) → Tab (3–4) → sub-tab. Beban kognitif tinggi | semua |
| U-04 | Sedang | BPMN dirender 47% sehingga teks tak terbaca; node "Persist: quotation table" berulang 4 kali; label tumpang tindih | S2 |
| U-05 | Sedang | Status warna kontradiktif: merah NO GO (runner) vs oranye "Ready with advisories 87%" vs tombol hijau "Lock Release Sign-Off" | S7, S15 |
| U-06 | Sedang | Tidak ada status per step (belum dijalankan / basi / selesai / terblokir) pada sidebar | semua |
| U-07 | Sedang | Mode Executive/Technical ada, tetapi perbedaannya belum terlihat (semua screenshot Technical) | header |
| U-08 | Rendah | Bahasa campur; toggle `ID | EN` dengan EN aktif tetapi sebagian konten tetap Indonesia | S3, S4 |
| U-09 | Rendah | Terminal strip bawah menampilkan log runner di semua layar walau tak relevan | semua |

---

## 3. STANDAR WAJIB: MODEL PROVENANCE (dipakai oleh T-06 dan seterusnya)

Buat file `src/types/provenance.ts`:

```ts
export type Provenance =
  | 'MEASURED_K6'          // k6 nyata dijalankan, summary-export dibaca
  | 'MEASURED_PLAYWRIGHT'  // Playwright nyata dijalankan
  | 'MEASURED_HTTP_PROBE'  // probe HTTP ringan (BUKAN beban k6)
  | 'STATIC_ANALYSIS'      // dari kode/AST/skema yang benar-benar dibaca
  | 'OBSERVED_TRAFFIC'     // dari HAR/crawl
  | 'INFERRED'             // kesimpulan heuristik
  | 'ESTIMATED'            // rumus/asumsi
  | 'SIMULATED'            // contoh/ilustrasi, bukan hasil sistem
  | 'NOT_RUN';             // belum dijalankan

export interface Measured<T = number> {
  value: T | null;          // null bila NOT_RUN
  unit?: string;
  provenance: Provenance;
  measuredAt?: string;      // ISO timestamp
  evidenceRef?: string;     // id artefak: run id, file path, HAR id
  note?: string;            // mis. "dibatasi 20 VU / 5 dtk oleh keamanan"
}

export const isMeasured = (p: Provenance) =>
  p === 'MEASURED_K6' || p === 'MEASURED_PLAYWRIGHT' || p === 'MEASURED_HTTP_PROBE';
```

**Aturan tampilan (berlaku untuk semua komponen):**

| Provenance | Chip | Warna (token) | Boleh dipakai untuk status PASS/GO? |
|------------|------|---------------|-------------------------------------|
| `MEASURED_K6` | `k6` | `--ev-measured` | Ya (SLO beban) |
| `MEASURED_PLAYWRIGHT` | `E2E` | `--ev-measured` | Ya (fungsional) |
| `MEASURED_HTTP_PROBE` | `Probe HTTP` | `--ev-probe` | Hanya untuk "ketersediaan/latensi dasar", **bukan** SLO beban |
| `STATIC_ANALYSIS` / `OBSERVED_TRAFFIC` | `Statik` / `Teramati` | `--ev-observed` | Tidak untuk gate |
| `INFERRED` | `Inferensi` | `--ev-inferred` | Tidak |
| `ESTIMATED` | `Estimasi` | `--ev-inferred` | Tidak |
| `SIMULATED` | `Simulasi` | `--ev-warn` | Tidak |
| `NOT_RUN` | `Belum dijalankan` | `--ev-muted` | Tidak; nilai tampil `—` |

Satu komponen tunggal `MetricValue` yang membaca `Measured<T>` (T-24). Komponen lain **dilarang** menulis chip provenance sendiri.

---

## 4. TIKET (kerjakan berurutan)

Format tiap tiket: **Tujuan · File · Perubahan tepat · Kriteria terima · Test · Jangan**.

### GELOMBANG 0: Keamanan (hari pertama)

#### T-01 — Perbaiki `verifyInternalOriginOrToken` (F-01, F-02)
- **Status:** SELESAI (`c85d015`)

#### T-02 — Perluas cakupan middleware (F-03)
- **Status:** SELESAI (`04521d4`)

#### T-03 — `guardedFetch` dan pakai di semua jalur keluar (F-04, F-05)
- **Status:** SELESAI (`6709c67`)

#### T-04 — Perbaiki injeksi skrip k6 dan laporkan parameter efektif (F-06, F-15)
- **Status:** SELESAI (`373d4fd`)

#### T-05 — Ganti `Math.random` pada jalur ID/sesi (F-07)
- **Status:** SELESAI (`489a9ad`)

### GELOMBANG 1: Integritas bukti (inti nilai "ISO enterprise")

#### T-06 — Terapkan model provenance (bagian 3)
- **Status:** SELESAI (`cfd8515`)

#### T-07 — Hapus badge hardcoded; k6 vs probe diberi nama jujur (F-14)
- **Status:** SELESAI (`ee90f0c`)

#### T-08 — Hash dan segel yang nyata (F-10)
- **Status:** SELESAI (`a5d4f8b`)

#### T-09 — Perbaiki skor kepercayaan formal (F-12)
- **Status:** SELESAI (`cafc70e`)

#### T-10 — Delphi ARB: turunkan dari data (F-11)
- **Status:** SELESAI (`7c383ab`)

#### T-11 — Patch yang jujur (F-16)
- **Status:** SELESAI (`0128847`)

#### T-12 — Semantik Gap Auditor mode as-built (F-17)
- **Status:** SELESAI (`4ad4891`)

#### T-13 — Versi cache dan deteksi data basi (F-13)
- **Status:** SELESAI (`e53c21d`)

#### T-14 — Alur persetujuan rilis yang benar (F-08, F-20)
- **Status:** SELESAI (`3791dad`)

#### T-15 — Registri klaim ISO terpusat (F-21, F-22)
- **Status:** SELESAI (`d0b81c3`)

### GELOMBANG 2: Kualitas konten dan generalisasi

#### T-16 — Tulis ulang sanitizer noise (F-23, F-24, F-28, F-30)
- **Status:** SELESAI (`adb60cc`)

#### T-17 — Tipe kontrol dan nilai contoh (F-25, F-26)
- **Status:** SELESAI (`7177ff8`)

#### T-18 — Pisahkan BRD sungguhan dari dokumentasi as-built (F-27)
- **Status:** SELESAI (`1d07953`)

#### T-19 — Bukti untuk setiap verdict keamanan (F-19)
- **Status:** SELESAI (`345e3ee`)

#### T-20 — Gambar rusak dan pin callout (F-29)
- **Status:** SELESAI (`7a22bc7`)

---

### GELOMBANG 3: Revamp UI/UX

#### T-21 — Design tokens dan tipografi (U-02)
- **Status:** SELESAI (`fix(T-21)`)
- **File:** `src/app/globals.css`, `src/app/layout.tsx`, `src/components/**`
- **Perubahan:** Token design tokens `--bg-0..2`, `--text-1..3`, `--accent`, `--fs-xs..2xl`, `--ev-*`, `--st-*` diterapkan. Teks minimum 12px (`text-xs`) menggantikan seluruh 1.012 kemunculan sub-12px (`text-[9px]`, `text-[10px]`, `text-[8px]`, dll). Kontras rasio teks normal > 15:1.
- **Kriteria terima:** `grep -rn "text-\[9px\]\|text-\[10px\]" src/components` kosong (0 hasil).

#### T-22 — Perbaiki header dan toolbar runner (U-01)
- **Status:** SELESAI (`fix(T-22)`)
- **File:** `src/components/runner/LiveRunnerWorkbench.tsx`, `src/components/Step07ExecutionRunner.tsx`
- **Perubahan:**
  1. Restrukturisasi master command toolbar runner menjadi tata letak 2 baris responsif (`flex flex-col gap-2 p-2.5`):
     - **Baris 1:** Banner status rilis (`ISO 29119-3 • ${releaseGateVerdict}`), `EvidenceChip` provenance, badge kesiapan mesin (`4/4 Mesin Siap`), dan target URL.
     - **Baris 2:** Kontrol profil beban kerja (VUs: 10, 50, 100 & Durasi: 15s, 30s, 60s), tombol toggle stream logs (`Logs (${liveStreamLogs.length})`), menu popover dropdown Aksi (`Aksi ⋯`), dan tombol utama eksekusi suite yang di-anchor di sisi kanan.
  2. Memindahkan tombol "SQL Remediation" ke dalam menu dropdown popover Aksi (`isActionsOpen`), menghilangkan tabrakan / pemotongan teks toolbar pada viewport $\le 1440\text{px}$.
  3. Mengganti semua pemakaian ukuran font sub-12px (`text-[11px]`, `text-[12px]`) di header runner dan workbench dengan design token tipografi minimum 12px (`text-xs`).
- **Kriteria terima:** Toolbar bebas tumpang tindih pada 1280px/1440px/1920px; menu Aksi menampung remediasi SQL; 47 unit test otomatis lulus tanpa error type checking.
#### T-23 — Penyederhanaan navigasi dan status per step (U-03, U-06, U-07, U-09)
- **Status:** SELESAI (`fix(T-23)`)
- **File:** `src/app/page.tsx`, `src/components/shared/StageNav.tsx`, `src/components/executive/ExecutiveOverviewCanvas.tsx`, `src/lib/i18n.tsx`
- **Perubahan:**
  1. Dibuat komponen `StageNav.tsx` yang mengelompokkan 12 step menjadi **5 tahap** (1. Sumber, 2. Kebutuhan, 3. Sistem, 4. Verifikasi, 5. Keputusan).
  2. Tiap step memiliki badge status eksplisit dengan ikon + teks (`Belum dijalankan`, `Berjalan`, `Selesai`, `Basi`, `Terblokir`). Status `Basi` muncul bila data berasal dari cache mesin lama (`isStale === true`).
  3. Dibuat komponen `ExecutiveOverviewCanvas.tsx` untuk mode Executive (`displayMode === 'EXECUTIVE'`), hanya menampilkan: Gate Rilis (ISO 29119-3), Cakupan Kebutuhan (ISO 29148), 5 Risiko Teratas Diprioritaskan, Keputusan Tata Kelola & Sign-Off, serta Tombol Ekspor Berkas. Seluruh tab teknis granular disembunyikan.
  4. Terminal strip bawah disembunyikan secara default (menghilangkan bar footer 28px permanen yang tidak relevan); tombol "Log" di header toolbar membukanya sesuai kebutuhan.
  5. Bar atas disederhanakan: hanya memuat Project, Mode Switcher, Bahasa (ID|EN), Export, Tombol Log, dan Cari (⌘K). Tombol Mask PII, Seed Data, dan Snapshot History dipindahkan ke popover dropdown menu `⋯` (`header-more-actions-btn`).
- **Kriteria terima:** Test otomatis memverifikasi status `Basi` bila `isStale`; mode Executive menyembunyikan tab teknis dan merender 5 pilar eksekutif; 48 unit test otomatis lulus tanpa error type checking.
#### T-24 — Pustaka komponen inti (F-14, U-05)
- **Status:** SELESAI (`fix(T-24)`)
- **File:** `src/components/ui/GateBanner.tsx`, `src/components/ui/StatusPill.tsx`, `src/components/ui/EmptyState.tsx`, `src/components/ui/EvidenceChip.tsx`, `src/components/ui/MetricValue.tsx`, `src/components/Step07ExecutionRunner.tsx`, `src/components/runner/LiveRunnerWorkbench.tsx`, `src/components/ontology/UniversalKnowledgeGraphWorkbench.tsx`, `src/components/executive/ExecutiveOverviewCanvas.tsx`
- **Perubahan:**
  1. Dibuat komponen `GateBanner.tsx` sebagai satu-satunya sumber tampilan release gate ISO 29119-3 di seluruh sistem (`PRODUCTION_GO`, `CONDITIONAL_GO`, `NO_GO`, `STALE`, `NOT_RUN`). Mengintegrasikan deteksi data stale otomatis sehingga data basi tidak pernah tampil sebagai GO hijau palsu (menyelesaikan U-05).
  2. Dibuat komponen `StatusPill.tsx` untuk rendering badge status terstandardisasi (ikon + teks) pada `COMPLETED`, `BLOCKED`, `WARN`, `STALE`, `RUNNING`, `NOT_RUN`.
  3. Menggantikan seluruh duplikasi markup dan logika gate di Step 07 (`Step07ExecutionRunner.tsx`, `LiveRunnerWorkbench.tsx`), Step 12 (`UniversalKnowledgeGraphWorkbench.tsx`), dan Ringkasan Eksekutif (`ExecutiveOverviewCanvas.tsx`) dengan `GateBanner`.
  4. Komponen `EvidenceChip.tsx`, `MetricValue.tsx`, dan `EmptyState.tsx` diverifikasi memenuhi standar aksesibilitas dan provenance model Bagian 3 (menyelesaikan F-14).
- **Kriteria terima:** Semua komponen inti UI terverifikasi; grep menunjukkan step 07 dan 12 memakai GateBanner tanpa duplikasi logika gate terpisah; 49 unit test otomatis lulus tanpa error type checking.
#### T-25 — Viewer BPMN yang terbaca (U-04)
- **Status:** SELESAI (`fix(T-25)`)
- **File:** `src/components/bpmn/CamundaBpmnViewer.tsx`, `src/services/bpmnXmlGenerator.ts`, `src/__tests__/compilerAndNoiseFilter.test.ts`
- **Perubahan:**
  1. `CamundaBpmnViewer.tsx`: Menerapkan penegakan batas bawah zoom minimum 70% (`canvas.zoom(0.70)`) saat pertama kali muncul (`fitCanvas`) maupun saat reset viewport (`handleResetZoom`), mencegah penskalaan diagram menjadi terlalu kecil (47%) yang membuat teks tidak terbaca.
  2. `CamundaBpmnViewer.tsx`: Memperbarui styling CSS Dark Mode sehingga seluruh teks node, label, SVG text, dan tspan memiliki ukuran font minimum 12px (`font-size: 12px !important;`, memenuhi syarat $\ge 11\text{px}$ dan token desain T-21) dengan wrapping `overflow-wrap: break-word` dan `word-break: break-word`.
  3. `bpmnXmlGenerator.ts`: Menggabungkan node persistensi database berurutan yang menargetkan tabel yang sama (mis. `Persist: quotation table` 4 kali) menjadi satu node konsolidasi dengan badge pengali `Persist: quotation table [×4]`. Juga mengonsolidasi modul identik dengan badge pengali `[×N]`.
  4. `bpmnXmlGenerator.ts`: Menerapkan fungsi `computeTaskDimensions` untuk menghitung lebar (150px–240px) dan tinggi (76px–96px) node secara dinamis berdasarkan panjang teks dan kata terpanjang, dengan jarak antar kolom proporsional (`colStep = colWidth + 50`), sehingga teks tidak mengalami overflow atau keluar dari kotak node pada lebar 1280px.
- **Kriteria terima:** Diagram multi-modul dengan 4 modul pada tabel yang sama menghasilkan tepat 1 node `Persist: quotation table [×4]`; modul identik terduplikasi terkelompok dengan badge; dimensi bounding box task dinamis; zoom floor 70% dan tipografi $\ge 11\text{px}$ terverifikasi; 50 unit test otomatis lulus tanpa error type checking.
#### T-26 — Kelengkapan i18n (U-08)
- **Status:** SELESAI (`fix(T-26)`)
- **File:** `src/lib/i18n.tsx`, `src/app/page.tsx`, `src/components/rtm/RtmSpreadsheetGrid.tsx`, `src/components/EnterpriseNextGenCommandDeck.tsx`, `src/components/IsoLibraryPortal.tsx`, `src/components/shared/ExportBundleDropdown.tsx`, `src/components/ui/EvidenceChip.tsx`, `src/components/compliance/ComplianceBinderWorkbench.tsx`, `scripts/check-i18n.ts`, `package.json`, `src/__tests__/compilerAndNoiseFilter.test.ts`
- **Perubahan:**
  1. `src/lib/i18n.tsx`: Menambahkan `StudioLocaleNotice` dan state `localeNotice` ke `StudioLocaleProvider`. Saat locale dialihkan (`setLocale`), notice ditampilkan sekali untuk menginformasikan pengguna bahwa bahasa antarmuka diubah sedangkan data hasil kompilasi/penjelajahan proyek tetap dipertahankan dalam bahasa sumber aslinya.
  2. `src/app/page.tsx`: Menambahkan floating toast banner `data-testid="locale-change-notice"` dengan tombol dismiss dan teks bilingual, serta menerjemahkan header tabel TSD di Step 03 secara dwibahasa.
  3. `src/components/rtm/RtmSpreadsheetGrid.tsx`: Menerapkan kamus dwibahasa untuk seluruh kolom tabel RTM (`Fitur / Modul`, `Tipe Skenario`, `Judul Pengujian & Langkah Aksi`, `Data Uji`, `Hasil yang Diharapkan`, `Hasil Aktual (Observasi Live)`, `Verdict Hasil`) dengan dependency `[isId, copy]`.
  4. `src/components/EnterpriseNextGenCommandDeck.tsx` & `src/components/IsoLibraryPortal.tsx`: Menerjemahkan clipboard toast, label peran/aktor, tabel CRUD data lineage, metrik CTO Bus-Factor & ROI scorecard, dan header kartu integrasi ke dwibahasa (ID/EN).
  5. `scripts/check-i18n.ts`: Mengimplementasikan skrip audit string literal JSX dengan 23 aturan allowlist bertandatangan dan berjustifikasi teknis eksplisit. Menambahkan skrip `"check:i18n": "tsx scripts/check-i18n.ts"` ke `package.json`.
  6. `src/__tests__/compilerAndNoiseFilter.test.ts`: Menambahkan unit test otomatis komprehensif yang memverifikasi: `runI18nAudit()` menghasilkan 0 pelanggaran di seluruh 41 komponen TSX, logika `isAllowed` menolak teks un-internationalized bebas, paritas kamus `EN_COPY`/`ID_COPY`, notice perubahan locale, dan header tabel RTM dwibahasa.
- **Kriteria terima:** Skrip `pnpm run check:i18n` lulus dengan 0 pelanggaran; toggle bahasa menampilkan notice sekali; tabel RTM dwibahasa; `pnpm test:types` dan seluruh 51 unit test otomatis lulus tanpa error.

---

### GELOMBANG 4: Rekayasa dan repositori

#### T-27 — Pecah berkas raksasa (rencana, jangan sekaligus)
- **Status:** SELESAI (`fix(T-27)`)
- **File:** `src/services/crawler/auth.ts`, `src/services/crawler/domHarvest.ts`, `src/services/crawler/navigation.ts`, `src/services/crawler/networkCapture.ts`, `src/services/crawler/openapiBuilder.ts`, `src/services/crawler/index.ts`, `src/services/blindCrawlerService.ts`, `src/__tests__/compilerAndNoiseFilter.test.ts`
- **Perubahan:**
  1. `src/services/crawler/`: Mengekstraksi lebih dari 2.600 baris logika crawling dari berkas raksasa `blindCrawlerService.ts` (yang sebelumnya mencapai 5.800+ baris) ke dalam 5 modul fokus dan independen:
     - `auth.ts` (648 baris): Menangani harvest permukaan login (`harvestLoginSurface`), pembuatan mockup wireframe SVG login card (`buildLoginWireframeSvgDataUrl`), komposisi modul fitur autentikasi (`composeLoginFeatureModule`), pengisian kredensial reaktif, seleksi peran/tenant, dan settlement pasca login (`waitForPostLoginSettlement`).
     - `domHarvest.ts` (425 baris): Ekstraksi elemen formulir, tombol, sub-tab, header tabel untuk skema database, penamaan label ramah manusia (`formatHumanFieldLabel`), dan penelusuran struktur DOM (`scrapeDomElements`).
     - `navigation.ts` (438 baris): Normalisasi rute URL (`normalizeDiscoveredRoutePath`), resolusi nama modul fitur, ekspansi akordeon sidebar hirarkis, inspeksi memori router SPA (Vue/Nuxt/Next/React Router), fetch JS chunks, dan pemindaian command palette.
     - `networkCapture.ts` (77 baris): Inferensi JSON Schema (`inferJsonSchema`) dan parsing parameter kueri URL (`parseQueryParamsFromUrl`).
     - `openapiBuilder.ts` (1.024 baris): Pembangun murni spesifikasi SDLC berbasis bukti faktual empiris (`buildFactualCrawlResult`) tanpa fabrikasi endpoint palsu.
     - `index.ts` (5 baris): Barrel re-export terpadu untuk semua modul crawler.
  2. `src/services/blindCrawlerService.ts`: Direduksi dari 5.800+ baris menjadi 3.376 baris (pengurangan >2.400 baris) dengan mempertahankan 100% kompatibilitas mundur (re-export tipe dan delegasi internal method yang bersih tanpa breaking changes).
  3. `src/__tests__/compilerAndNoiseFilter.test.ts`: Menambahkan unit test otomatis komprehensif (`T-27 / F-27`) dengan fixture golden crawl komprehensif untuk memverifikasi ekspor modular, delegasi `blindCrawlerService.buildFactualCrawlResult`, paritas deterministik 100% antara pemanggilan langsung dan delegasi, serta kesesuaian dengan sintesis downstream compiler (`synthesizeFullSdlcFromCrawl`).
- **Kriteria terima:** Berkas raksasa terpecah modular tanpa regresi; paritas hasil crawl dan kompilasi terbukti identik 100%; `pnpm test:types` dan seluruh 52 unit test otomatis lulus tanpa error; skrip audit i18n lulus bersih.

#### T-28 — CI yang bermakna
- **Status:** SELESAI (`fix(T-28)`)
- **File:** `.github/workflows/onespec-ci.yml`, `package.json`, `pnpm-lock.yaml`, `src/__tests__/compilerAndNoiseFilter.test.ts`
- **Perubahan:**
  1. `.github/workflows/onespec-ci.yml`:
     - Menegakkan `pnpm install --frozen-lockfile` secara ketat tanpa fallback permisif.
     - Memperbarui runtime ke Node.js 22 (`node-version: 22`) untuk menyelaraskan dengan persyaratan mesin eksekusi REA.
     - Menambahkan pemindaian secret otomatis menggunakan action resmi `gitleaks/gitleaks-action@v2.3.8` (versi dipin).
     - Menambahkan langkah linting kode (`pnpm lint`), audit kelengkapan i18n (`pnpm run check:i18n`), eksekusi unit test otomatis (`pnpm test:unit`), dan audit keamanan dependensi produksi (`pnpm audit --prod`).
  2. `package.json` & `pnpm-lock.yaml`:
     - Menyematkan versi dependensi `rea-agents` ke versi pasti tanpa wildcard (`"rea-agents": "6.8.0"`).
     - Mendeklarasikan batas mesin minimum Node.js (`"engines": { "node": ">=22.19.0" }`) sesuai spesifikasi REA.
     - Menambahkan skrip standar `"lint": "tsc --noEmit"` dan `"test": "pnpm run test:unit"`.
  3. `src/__tests__/compilerAndNoiseFilter.test.ts`:
     - Menambahkan test suite `T-28` yang memvalidasi integritas konfigurasi pipeline CI, penegakan lockfile beku, keberadaan scanner gitleaks, deklarasi engines, dan uji simulasi pemindaian secret di mana injeksi secret palsu (kunci AWS, private key, token GitHub) terbukti gagal terdeteksi secara otomatis.
- **Kriteria terima:** Pipeline CI terkonfigurasi lengkap dan konsisten; lockfile terbekukan; pemindaian secret otomatis aktif; `pnpm test:types` dan seluruh 53 unit test lulus bersih.

#### T-29 — Kebersihan repositori
- **Status:** SELESAI (`fix(T-29)`)
- **File:** `.gitignore`, `.env.example`, `src/__tests__/compilerAndNoiseFilter.test.ts`
- **Perubahan:**
  1. `.gitignore`: Memastikan dan mempertegas pencegahan pelacakan berkas lingkungan (`.env`, `.env.*`, `.env*.local`), artefak backup (`.onespec-crawler-backup-*`, `.onespec-*-backup-*`), database sqlite (`prisma/*.db`, `*.db-journal`), direktori cache engine (`.onespec-vault/`, `.onespec-workspace-cache.json`), dan output knowledge graph (`graphify-out/`), dengan tetap mengecualikan template aman (`!.env.example`).
  2. `.env.example`: Diverifikasi sebagai satu-satunya berkas konfigurasi template yang dilacak, bebas dari nilai kredensial/rahasia produksi, menyediakan konfigurasi port, host, URL Fastify, dan URL basis data lokal.
  3. Pemeriksaan Riwayat Git: Dilakukan audit komit lampau via `git log -p -- .env` yang membuktikan berkas `.env` lama telah dihapus dari pelacakan git sejak komit `dfd1419fb` tanpa memuat kredensial produksi.
  4. `src/__tests__/compilerAndNoiseFilter.test.ts`: Menambahkan test suite `T-29` otomatis yang menegakkan acceptance criterion: `git ls-files | grep -E "^\.env$|backup|graphify-out"` terbukti kosong 100%, `.env.example` terbebas dari token/secret aktif, dan seluruh pola direktori terabaikan tercakup dalam `.gitignore`.
- **Kriteria terima:** `git ls-files | grep -E "^\.env$|backup|graphify-out"` kosong; `.gitignore` mencakup `.env`, `.env*.local`, `.onespec-crawler-backup-*`, `graphify-out/`; `.env.example` bersih; 54 unit test otomatis lulus tanpa error.
