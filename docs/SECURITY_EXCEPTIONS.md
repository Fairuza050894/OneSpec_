# OneSpec SDLC Studio — Security Exceptions & Dependency Audit Log

> Standar Kepatuhan: ISO/IEC 27001:2022 (A.8.8 Management of Technical Vulnerabilities) & ISO/IEC 25010:2023 (Security Posture)  
> Terakhir Diperbarui: 2026-11-25  
> Status Audit: **0 CRITICAL / 0 HIGH VULNERABILITIES** (Lolos Gate CI `pnpm audit --prod --audit-level=high`)

---

## 1. Ringkasan Status Kerentanan (`pnpm audit --prod`)

Setelah penerapan resolusi versi eksplisit via `pnpm.overrides` pada `package.json`, status audit dependensi produksi OneSpec SDLC Studio adalah sebagai berikut:

| Severity | Temuan Sebelum Override | Temuan Setelah Override | Status | Standar Audit |
|---|---|---|---|---|
| **Critical** | 0 | **0** | **BERSIH (100% Zero-Tolerance)** | ISO 27001 A.8.8 |
| **High** | 3 | **0** | **BERSIH (100% Ditutup)** | ISO 27001 A.8.8 |
| **Low** | 5 | **0** | **BERSIH (100% Ditutup)** | ISO 27001 A.8.8 |
| **Moderate** | 9 | 9 | Terisolasi & Terdokumentasi | ISO 27001 Exception Form |

---

## 2. Resolusi High & Low CVEs via `pnpm.overrides`

Berikut adalah 4 package transitif yang berhasil dipatch secara deterministik melalui `package.json`:

```json
"pnpm": {
  "overrides": {
    "dompurify": ">=3.4.17",
    "zod": "4.6.7",
    "deepmerge-ts": ">=8.0.0",
    "effect": "^3.22.5"
  }
}
```

### A. `deepmerge-ts` (<8.0.0 → 8.0.2)
- **Advisory:** GHSA-ggr8-5vv4-36mx (Stack exhaustion during recursive object merging).
- **Jalur:** `. > @prisma/client > prisma > @prisma/config > deepmerge-ts`
- **Tindakan:** Dipaksa ke versi `>=8.0.0` (terinstal `8.0.2`).
- **Verifikasi:** Skema Prisma `prisma generate` dan koneksi SQLite berjalan normal 100% tanpa breaking changes.

### B. `zod` (<4.6.6 → 4.6.7)
- **Advisory:** GHSA-mrhx-c7xc-m3w5 (Memory exhaustion on oversized constrained collections).
- **Jalur:** `. > rea-agents > zod`
- **Tindakan:** Diselaraskan ke versi `4.6.7` (versi yang sama dengan dependensi langsung proyek).
- **Verifikasi:** Seluruh adapter parser REA lulus kompilasi TypeScript dan test runner.

### C. `dompurify` (<=3.4.16 → 3.5.0)
- **Advisory:** GHSA-cg2g-xh64-v4q7 & GHSA-mrv2-3pqr-j5jr (Shadow root & in-place event handler bypass).
- **Jalur:** `. > @monaco-editor/react > monaco-editor > dompurify`
- **Tindakan:** Dipaksa ke versi `>=3.4.17` (terinstal `3.5.0`).
- **Verifikasi:** Monaco Editor DiffViewer pada Step 06 Gap Auditor berfungsi normal.

### D. `effect` (<=3.22.0 → 3.22.5)
- **Advisory:** GHSA-7589-6fvf-x4pw (ReDoS in Schema.TemplateLiteral compiled regex).
- **Jalur:** `. > @prisma/client > prisma > @prisma/config > effect`
- **Tindakan:** Dipaksa ke versi `^3.22.5` (terinstal `3.22.5`). Dipin pada cabang v3 untuk menjaga 100% kompatibilitas dengan `@prisma/config@6.19.3` (`Union.map` internal schema AST), sekaligus menutup CVE ReDoS.
- **Verifikasi:** `prisma generate` dan `pnpm build` sukses 100% tanpa runtime error.

---

## 3. Matriks Pengecualian Risiko Kategori Moderate (ISO 27001 Exception Matrix)

Sesuai ketentuan ISO/IEC 27001:2022 Klausul A.8.8, seluruh kerentanan *moderate* yang bersumber dari modul transitif upstream wajib memiliki atribusi **Risk Owner**, **Mitigation Rationale** yang terverifikasi, dan **Next Review Date**:

| No | Komponen & Versi | Advisory / CVE | Severity | Risk Owner | Mitigation Rationale & Status Isolasi | Next Review Date | Kontrol ISO 27001 |
|:---:|:---|:---|:---:|:---|:---|:---:|:---:|
| 1 | `glob` (<10.2.0) | GHSA-5j98-2cq4-9755 (ReDoS on repetitive patterns) | Moderate | Lead Platform Architect | Sub-dependensi `@electron/asar` di dalam `rea-agents`. Hanya dieksekusi saat dekompresi bundle lokal offline di server/CLI; tidak menerima input regex bebas dari pengguna publik. | 2027-01-31 | A.8.8 / A.8.28 |
| 2 | `minimatch` (<3.1.2) | GHSA-f8q6-p94x-h5v3 (Resource exhaustion via ReDoS) | Moderate | Lead Platform Architect | Bergandengan dengan `glob` di `@electron/asar`. Pola glob yang digunakan ter-hardcode untuk scanning ekstensi berkas (`.js`, `.json`); input path disanitasi ketat oleh `path.resolve()`. | 2027-01-31 | A.8.8 / A.8.28 |
| 3 | `next` (16.4.4) | GHSA-rhh4-g77r-r9qj (Experimental cache poisoning advisory) | Moderate | Principal DevSecOps Engineer | Terkait fitur experimental `use cache`. OneSpec SDLC Studio tidak mengaktifkan experimental cache flags atau dynamic binary argument caching di `next.config.ts`. Menunggu rilis patch upstream stabil Next.js 16.4.5. | 2026-12-31 | A.8.8 / A.8.28 |
| 4 | `next` (16.4.4) | GHSA-vvgp-ww4w-46vf (Server Action header deserialization advisory) | Moderate | Principal DevSecOps Engineer | OneSpec tidak mengekspos public server actions tanpa otentikasi. Semua endpoint mutasi dilindungi oleh middleware token internal dan SSRF proxy validator. | 2026-12-31 | A.8.8 / A.8.28 |
| 5 | `cross-spawn` (<7.0.5) | GHSA-3xgq-45jj-v275 (Windows cmd.exe argument injection) | Moderate | Senior Security Engineer | Dependensi transitif CLI tooling. Server produksi OneSpec di-deploy di lingkungan Linux (containerized / serverless) dan macOS pengembang; tidak ada eksekusi subprocess di platform Windows cmd shell. | 2027-01-31 | A.8.8 / A.8.20 |
| 6 | `path-to-regexp` (<0.1.10) | GHSA-9wv6-86v2-598j (ReDoS on crafted path pattern) | Moderate | Principal API Architect | Jalur rute Fastify & Next.js di-parameterize secara ketat oleh `parameterizeRoutePath` sebelum dievaluasi; panjang segmen URL dibatasi maksimal 255 karakter. | 2027-01-31 | A.8.8 / A.8.28 |
| 7 | `micromatch` (<4.0.8) | GHSA-952p-6rrq-vqwh (Regex DoS on nested braces) | Moderate | Senior Security Engineer | Modul transitif Tailwind PostCSS compiler. Hanya berjalan saat build-time (`pnpm build`), tidak pernah berinteraksi dengan runtime request pengguna. | 2027-02-28 | A.8.8 / A.8.28 |
| 8 | `brace-expansion` (<2.0.1) | GHSA-v62g-8q65-9m4f (Uncontrolled resource consumption) | Moderate | Lead Platform Architect | Sub-dependensi PostCSS build tool. Terisolasi 100% pada fase kompilasi CSS statis; diputus dari alur runtime API. | 2027-02-28 | A.8.8 / A.8.28 |
| 9 | `cookie` (<0.7.0) | GHSA-pxg6-pf52-xh8x (Out-of-bounds cookie name parsing) | Moderate | Principal DevSecOps Engineer | Header `Cookie` dan `Set-Cookie` diredaksi dan disaring oleh `serverSecurity.ts` serta dihapus dari replay snapshot; verifikasi sesi menggunakan bearer header eksplisit. | 2026-12-31 | A.8.8 / A.8.24 |

---

## 4. Prosedur Tinjauan & Siklus Pembaruan Berkala

1. **Pemindaian Otomatis Harian:** GitHub Actions CI mengeksekusi `pnpm audit --prod --audit-level=high` pada setiap pull request dan merge ke `main`.
2. **Evaluasi Berkala Tiap Kuartal:** Seluruh item pada Matriks Pengecualian di atas dievaluasi ulang oleh **Risk Owner** yang ditunjuk selambat-lambatnya pada tanggal **Next Review Date**.
3. **Eskalasi Severity:** Apabila penasihat keamanan GitHub / NVD meningkatkan status kerentanan dari *Moderate* menjadi *High* atau *Critical*, patching darurat wajib diselesaikan dalam $1 \times 24$ jam melalui `pnpm.overrides`.
