# OneSpec SDLC Studio — V3 Audit & Hardening Changelog

Dokumen ini mencatat seluruh perubahan bertahap seri **V3** untuk meningkatkan integritas bukti, keterlacakan antar artefak, konsistensi release gate, serta penghapusan data sintetis / demo hardcoded.

> Catatan Kepatuhan Standar: Dokumen, RTM, diagram, dan skrip eksekusi yang dihasilkan OneSpec disusun secara otomatis sebagai **draf yang selaras dengan** struktur ISO/IEC/IEEE 29148:2018, 29119-3:2022, 19510, dan 26514:2022. Peninjauan serta pengujian independen tetap diperlukan sebelum dijadikan bukti audit resmi.

---

## Ringkasan Perubahan Per Tiket

| Tiket | Commit | Ringkasan Perubahan Terverifikasi | Test Verifikasi |
|---|---|---|---|
| **V3-01** (`F3-01`, `F3-14`, `F3-15`) | `efa47b0` | Menghentikan `documentQualityGate.ts` menciptakan requirement/VR fallback palsu; mengganti dengan `traceFindings` dan status RTM `UNLINKED`; menghapus penulisan ulang regex `EN_TO_ID`/`ID_TO_EN` (deteksi bahasa read-only); menandai screenshot kosong dengan placeholder eksplisit `SIMULATED`. | `src/__tests__/documentQualityGate.test.ts` |
| **V3-02** (`F3-02`) | `f9fb9dc` | Menambahkan `assertionLevel` (`FUNCTIONAL \| SMOKE \| NOT_EXECUTED`) pada RTM; skenario tanpa eksekusi tetap `NOT_RUN` dengan `measuredDurationMs: null`; menyatukan evaluator release gate tunggal di `src/lib/releaseGate.ts` (`GO` hanya bila P0 `FUNCTIONAL` lulus). | `src/__tests__/compilerAndNoiseFilter.test.ts`, `src/__tests__/apiRoutesSecurity.test.ts` |
| **V3-03** (`F3-03`) | `bfff0a8` | Mengimplementasikan `authFlowRunner` (`AUTH-01`..`AUTH-04`) untuk verifikasi login valid/invalid/token-kosong/rate-limit secara fungsional serta generator spek Playwright ketat tanpa pola `.catch(() => {})` atau `if (res)`. | `src/__tests__/authFlowRunner.test.ts` |
| **V3-04** (`F3-04`, `F3-05`) | `2dd7ad8` | Menghapus angka/label demo hardcoded (`INDEX ADVISABLE · 1,420`, `Zero Hallucination`, `0 Exposed Secrets`, `idx_records_lookup`, `handler.ts:88`, `86 selectors`, `3 req/s`) serta mengganti eksekusi SQL palsu pada `RunnerStageInspector` dengan saran markdown non-eksekusi. | `src/__tests__/runnerNoDemo.test.ts` |
| **V3-05** (`F3-09`) | `dea19f6` | Menghapus generator nama tabel sintetis (`${appName}Records`, `Module{n}Records`, `AuditLogs`, `Records`, `EntityRecords`, `SystemRecords`, `PrimaryRecords`, `Users` fallback); menambahkan `DbSchemaProvenance` (`LIVE_INTROSPECTION \| INFERRED \| NOT_AVAILABLE`); inferensi model `API_PAYLOAD_MODEL` hanya dari payload JSON API nyata; simpul BPMN `Persist:` hanya pada endpoint mutating; Step 08 menampilkan `—` saat kosong. | `src/__tests__/noSyntheticTables.test.ts` |
| **V3-06** (`F3-06`) | `bfce74c` | Menerapkan `StepStatus` 6-keadaan (`NOT_RUN \| RUNNING \| COMPLETED \| PARTIAL \| BLOCKED \| STALE`) pada `StageNav.tsx` sesuai aturan tiap langkah (`DAST 0/10 -> NOT_RUN`, `!z3Installed -> PARTIAL`, `NO_GO -> Step 7 & 12 BLOCKED`, konfirmasi `withoutNotesConfirmed` di Step 01); ringkasan sidebar menampilkan hitungan `COMPLETED/PARTIAL/BLOCKED`; memperbaiki sisa fallback `'EnterpriseRecord'` (`selfHealingPatchService.ts`) dan pre-seed `getDefaultErdTables()` (`page.tsx`). | `src/__tests__/stageNavStatus.test.ts` |
| **V3-07** (`F3-07`) | *Tiket aktif* | Menyatukan sumber gate ke `computeUnifiedQualityMetrics` (Delphi ARB menolak/menghapus inferensi gate mandiri dari `executionTraces`, default `NO_GO`); menyamakan satu rumus `convergenceScorePercent` di Delphi & Step 12; mengintegrasikan `GateBanner` ke banner kesiapan Step 12 (menampilkan `BELUM SIAP` + skor abu-abu `"tidak berlaku selama gate NO GO"` saat `NO_GO`); mengganti teks `"operates reliably"` dengan ringkasan faktual jumlah lulus/gagal/`NOT_RUN`/temuan. | `src/__tests__/singleGateAndConvergence.test.ts` |
