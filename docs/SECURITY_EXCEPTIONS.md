# OneSpec SDLC Studio — Security Exceptions & Dependency Audit Log

> Standar Kepatuhan: ISO/IEC 27001:2022 (A.8.8 Management of Technical Vulnerabilities) & ISO/IEC 25010:2023 (Security Posture)  
> Terakhir Diperbarui: 2026-12-16  
> Status Audit: **0 CRITICAL / 0 HIGH / 0 MODERATE / 0 LOW** (`pnpm audit --prod --audit-level=high` → `No known vulnerabilities found`)

---

## 1. Ringkasan Status Kerentanan (`pnpm audit --prod`)

Status audit dependensi produksi OneSpec SDLC Studio per 2026-12-16 setelah pembaruan `next` dan penambahan `pnpm.overrides`:

| Severity | Temuan Sebelum Override (2026-12-16) | Temuan Setelah Override | Status | Standar Audit |
|---|---|---|---|---|
| **Critical** | 1 | **0** | **BERSIH (100% Zero-Tolerance)** | ISO 27001 A.8.8 |
| **High** | 5 | **0** | **BERSIH (100% Ditutup)** | ISO 27001 A.8.8 |
| **Moderate** | 13 | **0** | **BERSIH (100% Ditutup)** | ISO 27001 A.8.8 |
| **Low** | 0 | **0** | **BERSIH** | ISO 27001 A.8.8 |

Advisory baru dari registry GitHub/NPM yang terdeteksi pada pemindaian 2026-12-16 (sebelum override) langsung ditutup pada tanggal yang sama melalui `pnpm.overrides` dan pembaruan dependensi langsung, tanpa pengecualian risiko yang masih aktif.

---

## 2. Resolusi Dependensi via `pnpm.overrides`

Konfigurasi aktif pada `package.json`:

```json
"pnpm": {
  "overrides": {
    "dompurify": ">=3.4.17",
    "zod": "4.6.7",
    "deepmerge-ts": ">=8.0.0",
    "effect": "^3.22.5",
    "cross-spawn": "^7.1.2",
    "ws": "^8.23.3",
    "isomorphic-git": "^1.45.12",
    "semver": "^7.8.6",
    "glob": "^14.0.9",
    "minimatch": "^11.0.13"
  }
}
```

### A. `cross-spawn` (`<7.1.1` → `7.1.2`)
- **Advisory:** GHSA-ghv9-86vm-4v8m (*Critical*, command injection on Windows saat spawn batch file), GHSA-m6qr-m48x-3xhh (*High*, argument injection via backslash), GHSA-w3gc-668g-rf8f (*High*, command injection saat command bukan program name/path polos).
- **Jalur:** `. > cross-env > cross-spawn` dan `. > rea-agents > cross-spawn`.
- **Tindakan:** Dipaksa ke `^7.1.2` (kompatibel dengan rentang v7 yang dipakai kedua dependensi induk).
- **Verifikasi:** `pnpm audit --prod` bersih; script `cross-env` dan CLI `rea-agents` tetap berjalan (diuji via `pnpm build` dan suite unit/E2E).

### B. `ws` (`<8.23.0` → `8.23.3`)
- **Advisory:** GHSA-37g9-w4hg-h9qr (*High*, memory exhaustion DoS via unbounded automatic pong responses).
- **Jalur:** `. > @fastify/websocket > ws` dan `. > rea-agents > ws`.
- **Tindakan:** Dipaksa ke `^8.23.3` (minor patch kompatibel API v8).
- **Verifikasi:** Fastify WebSocket runner dan kanal `rea-agents` lulus kompilasi serta suite unit/E2E.

### C. `isomorphic-git` (`<1.38.8` → `1.45.12`)
- **Advisory:** GHSA-pvh8-4vwp-j58p (*High*, arbitrary file write via symlink).
- **Jalur:** `. > rea-agents > isomorphic-git`.
- **Tindakan:** Dipaksa ke `^1.45.12` (rilis patch upstream yang menutup advisory).
- **Verifikasi:** `pnpm test:types`, `pnpm build`, dan suite unit lulus.

### D. `next` (`16.4.4` → `16.5.2`, dependensi langsung)
- **Advisory (7 Moderate, semuanya patched di `>=16.4.5`):** GHSA-mfr8-8qww-v76h, GHSA-vc7v-qv4w-wrv8, GHSA-7qx7-33qx-rqx2, GHSA-f3mh-rxg3-f5g2, GHSA-pc58-hwjq-p385, GHSA-rhh4-g77r-r9qj, GHSA-vvgp-ww4w-46vf.
- **Jalur:** `. > next`.
- **Tindakan:** Dependensi langsung dinaikkan dari `^16.4.4` ke `^16.5.2` dan lockfile diperbarui.
- **Verifikasi:** `pnpm build` (Next.js production), `pnpm test:unit`, dan `pnpm test:e2e` (8/8 lulus) pada Next.js 16.5.2.

### E. `semver` (`<7.8.6` → `7.8.6`)
- **Advisory:** GHSA-rfgr-cjwv-66j6 (*Moderate*, ReDoS pada range parsing).
- **Jalur:** `. > fastify > semver`.
- **Tindakan:** Dipaksa ke `^7.8.6` (patch kompatibel v7).
- **Verifikasi:** `pnpm test:types` dan suite unit lulus.

### F. `glob` (`<=14.0.5` → `14.0.9`)
- **Advisory:** GHSA-3g3m-2fjr-6pw4 (*Moderate*, AbortSignal cancellation bypass), GHSA-qxr8-q827-836c (*Moderate*, `ignore` lacks `braceExpandMax`), GHSA-c6wh-w8c3-cv3g (*Moderate*, absolute `ignore` bypass).
- **Jalur:** `. > rea-agents > @electron/asar > glob`.
- **Tindakan:** Dipaksa ke `^14.0.9` (masih dalam rentang `^14.0.2` yang disyaratkan `@electron/asar@4.2.0`).
- **Verifikasi:** suite unit (`rea-agents` adapter) dan typecheck lulus.

### G. `minimatch` (`<11.0.8` → `11.0.13`)
- **Advisory:** GHSA-g3hv-75wg-m249 (*Moderate*, ReDoS via globparts amplification), GHSA-c859-jr93-m5j4 (*Moderate*, `escape()` output mismatch).
- **Jalur:** `. > rea-agents > @electron/asar > minimatch`.
- **Tindakan:** Dipaksa ke `^11.0.13` (masih dalam rentang `^11.0.1` yang disyaratkan `@electron/asar@4.2.0`).
- **Verifikasi:** suite unit dan typecheck lulus.

### H. Override sebelumnya yang tetap dipertahankan
- `deepmerge-ts` (`>=8.0.0` → terinstal 8.0.2): GHSA-ggr8-5vv4-36mx (stack exhaustion saat merge rekursif).
- `zod` (`4.6.7`): GHSA-mrhx-c7xc-m3w5 (memory exhaustion pada constrained collections).
- `dompurify` (`>=3.4.17` → terinstal 3.5.0): GHSA-cg2g-xh64-v4q7 & GHSA-mrv2-3pqr-j5jr (shadow root & event handler bypass).
- `effect` (`^3.22.5`): GHSA-7589-6fvf-x4pw (ReDoS pada Schema.TemplateLiteral).

---

## 3. Matriks Pengecualian Risiko Kategori Moderate (ISO 27001 Exception Matrix)

Tidak ada pengecualian risiko aktif. Seluruh advisory Critical, High, Moderate, dan Low yang terdeteksi pada `pnpm audit --prod` telah ditutup melalui patch/override di atas.

| No | Komponen & Versi | Advisory / CVE | Severity | Risk Owner | Mitigation Rationale & Status Isolasi | Next Review Date | Kontrol ISO 27001 |
|:---:|:---|:---|:---:|:---|:---|:---:|:---:|
| — | — | Tidak ada pengecualian aktif | — | — | Semua advisory ditutup dengan versi terpatch | — | A.8.8 |

---

## 4. Prosedur Tinjauan & Siklus Pembaruan Berkala

1. **Pemindaian Otomatis Harian:** GitHub Actions CI mengeksekusi `pnpm audit --prod --audit-level=high` pada setiap pull request dan merge ke `main`.
2. **Evaluasi Berkala Tiap Kuartal:** Seluruh item pada Matriks Pengecualian di atas dievaluasi ulang oleh **Risk Owner** yang ditunjuk selambat-lambatnya pada tanggal **Next Review Date**.
3. **Eskalasi Severity:** Apabila penasihat keamanan GitHub / NVD meningkatkan status kerentanan dari *Moderate* menjadi *High* atau *Critical*, patching darurat wajib diselesaikan dalam $1 \times 24$ jam melalui `pnpm.overrides`.
