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
