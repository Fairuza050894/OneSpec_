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
