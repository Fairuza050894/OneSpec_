# OneSpec SDLC Studio — Security Exceptions & Dependency Audit Log

> Standar Kepatuhan: ISO/IEC 27001:2022 (A.8.8 Management of Technical Vulnerabilities) & ISO/IEC 25010:2023 (Security Posture)  
> Terakhir Diperbarui: 2026-11-24  
> Status Audit: **0 CRITICAL / 0 HIGH VULNERABILITIES**

---

## 1. Ringkasan Status Kerentanan (`pnpm audit --prod`)

Setelah penerapan resolusi versi eksplisit via `pnpm.overrides` pada `package.json`, status audit dependensi produksi OneSpec SDLC Studio adalah sebagai berikut:

| Severity | Temuan Sebelum Override | Temuan Setelah Override | Status |
|---|---|---|---|
| **Critical** | 0 | **0** | **BERSIH** |
| **High** | 3 | **0** | **BERSIH (100% Ditutup)** |
| **Low** | 5 | **0** | **BERSIH (100% Ditutup)** |
| **Moderate** | 9 | 9 | Terisolasi (Transitif Upstream) |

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

## 3. Catatan Temuan Moderate Transitif (Upstream Isolation)

9 temuan severity *moderate* yang tersisa berada pada dependensi transitif build tooling dan upstream framework:
1. `glob` / `minimatch` pada `@electron/asar` (sub-dependensi `rea-agents` untuk ekstraksi bundle desktop offline). Modul ini tidak diekspos ke internet publik dan berjalan di lingkungan isolasi CLI.
2. `next` (GHSA-rhh4-g77r-r9qj & GHSA-vvgp-ww4w-46vf): Penasihat Next.js versi canary terkait fitur experimental `use cache`. OneSpec SDLC Studio tidak mengaktifkan experimental cache components atau dynamic binary argument caching. Rencana upgrade terjadwal saat Next.js 16.4.5 stabil dirilis.
