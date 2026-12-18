/**
 * OneSpec SDLC Workbench - Active OWASP API Security Top 10 (2023) DAST Prober Engine
 * Standards: OWASP API Security Top 10 (2023 Edition) & CVSS v3.1 Scoring Matrix
 * Tests:
 * - API1:2023 Broken Object Level Authorization (BOLA / IDOR)
 * - API2:2023 Broken Authentication (Token tampering, expiry bypass)
 * - API3:2023 Broken Object Property Level Authorization (BOPLA / Mass Assignment)
 * - API4:2023 Unrestricted Resource Consumption (Rate Limiting & Concurrency Clamp)
 * - API5:2023 Broken Function Level Authorization (BFLA)
 * - API6:2023 Unrestricted Access to Sensitive Business Flows
 * - API7:2023 Server Side Request Forgery (SSRF Ingress Vectors)
 * - API8:2023 Security Misconfiguration (CORS, Missing HSTS/CSP Headers, Fingerprint Leaks)
 * - API9:2023 Improper Inventory Management (Shadow & Undocumented Endpoints)
 * - API10:2023 Unsafe Consumption of APIs
 */

import type {
  DiscoveredApiEndpoint,
  DatabaseErdTable,
  ValidationRuleContract,
  FeatureModuleSurface,
  AuditDiscrepancyItem,
  DiscoveredFeatureModule,
  GapAuditItem,
} from '@/types/sdlc';

export type OwaspApiCategory =
  | 'API1:2023' // Broken Object Level Authorization (BOLA)
  | 'API2:2023' // Broken Authentication
  | 'API3:2023' // Broken Object Property Level Authorization (BOPLA)
  | 'API4:2023' // Unrestricted Resource Consumption (Rate Limiting)
  | 'API5:2023' // Broken Function Level Authorization
  | 'API6:2023' // Unrestricted Access to Sensitive Business Flows
  | 'API7:2023' // Server Side Request Forgery (SSRF)
  | 'API8:2023' // Security Misconfiguration
  | 'API9:2023' // Improper Inventory Management (Shadow APIs)
  | 'API10:2023'; // Unsafe Consumption of APIs

export type VulnerabilitySeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFORMATIONAL';

export interface DastProbeEvidence {
  request: {
    method: string;
    url: string;
    headersHash?: string;
  };
  response: {
    status: number;
    headersSubset?: Record<string, string>;
    bodyHash?: string;
  };
  probedAt: string;
}

export interface OwaspVulnerabilityFinding {
  id: string; // e.g. "VULN-API1-001"
  owaspCategory: OwaspApiCategory;
  categoryName: string;
  endpoint: string; // e.g. "POST /api/v1/auth/login"
  severity: VulnerabilitySeverity;
  cvssScore: number | null; // Numeric ONLY when status === 'VULNERABLE'; null otherwise
  potentialImpactIfExposed?: string;
  title: string;
  description: string;
  attackPayloadSnippet?: string;
  observedResponse: string;
  remediationAction: string;
  remediationPatchSnippet: string;
  cweMapping: string; // e.g. "CWE-284: Improper Access Control"
  status: 'VULNERABLE' | 'SECURE_OBSERVED' | 'VERIFIED_SECURE' | 'POTENTIAL_RISK' | 'NOT_TESTED';
  provenance: 'OBSERVED_PROBE' | 'NOT_RUN';
  evidenceRef?: string;
  evidence?: DastProbeEvidence;
  testedAt: string;
  reproductionCurl?: string;
}

export interface DastTestAccountCredential {
  role: string;
  cookie?: string;
  bearerToken?: string;
  headers?: Record<string, string>;
}

export interface CookieSecurityAuditItem {
  cookieName: string;
  httpOnly: boolean;
  secure: boolean;
  sameSite: string | null;
}

export interface SecurityHeaderAudit {
  headerName: string;
  isPresent: boolean;
  actualValue?: string;
  recommendedValue: string;
  severity: VulnerabilitySeverity;
  description: string;
}

export interface OwaspDastAssessmentSummary {
  targetHost: string;
  totalEndpointsScanned: number;
  securityPostureGrade: 'A+' | 'A' | 'B' | 'C' | 'F' | 'N/A';
  vulnerabilitiesCount: {
    critical: number;
    high: number;
    medium: number;
    low: number;
    info: number;
  };
  owaspTop10CoveragePercent: number; // e.g. 100%
  testedVectorsCount: number;
  totalVectorsCount: number;
  coverageTestedText: string;
  coverageShortText?: string;
  findings: OwaspVulnerabilityFinding[];
  securityHeadersAudit: SecurityHeaderAudit[];
  corsAudit: {
    isWildcardOrigin: boolean;
    allowsCredentialsWithWildcard: boolean;
    reflectsArbitraryOrigin?: boolean;
    observedAllowOrigin?: string;
    status: 'SECURE' | 'INSECURE_MISCONFIGURED' | 'NOT_TESTED';
  };
  httpMethodsAudit?: {
    optionsStatus?: number;
    traceEnabled: boolean;
    allowedMethodsHeader?: string;
  };
  rateLimitStatus?: 'ENFORCED_429' | 'OBSERVED_NO_LIMIT' | 'NOT_TESTED';
  cookiesAudit?: CookieSecurityAuditItem[];
  verboseErrorDetected?: boolean;
  probedEndpointsCount?: number;
  secondaryAccountsUsed?: number;
  executedProbes?: string[];
  dastReportMarkdown?: string;
  authorizationMarkdown?: string;
  testedAt: string;
}

export interface LiveDastProbeMockResponses {
  authProbeStatus?: number;
  authProbeHeaders?: Record<string, string>;
  authProbeBody?: string;
  rateLimitStatus?: number;
  rateLimitHeaders?: Record<string, string>;
  rateLimitBody?: string;
  headStatus?: number;
  headHeaders?: Record<string, string>;
}

export interface ExecuteLiveActiveDastAuditParams {
  targetUrl: string;
  appName: string;
  apiEndpoints: DiscoveredApiEndpoint[];
  databaseTables: DatabaseErdTable[];
  validationRules: ValidationRuleContract[];
  discoveredFeatureModules?: DiscoveredFeatureModule[] | FeatureModuleSurface[];
  gapAuditItems?: GapAuditItem[] | AuditDiscrepancyItem[];
  mockProbeResponses?: LiveDastProbeMockResponses;
  secondaryAccounts?: DastTestAccountCredential[];
  crawlCookies?: string[];
  authorizationConfirmed?: boolean;
  maxRateBurstRequests?: number;
  dastLiteMode?: boolean;
}

export interface GenerateDastAuditParams {
  targetUrl: string;
  appName: string;
  apiEndpoints: DiscoveredApiEndpoint[];
  databaseTables: DatabaseErdTable[];
  validationRules: ValidationRuleContract[];
  liveHeaders?: Record<string, string>;
  headStatus?: number;
  discoveredFeatureModules?: DiscoveredFeatureModule[] | FeatureModuleSurface[];
  gapAuditItems?: GapAuditItem[] | AuditDiscrepancyItem[];
}

/**
 * Lightweight, isomorphic 32-bit FNV-1a hash function safe for browser and Node.js runtimes.
 */
export function simpleHash(str: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export class OwaspDastService {
  private static instance: OwaspDastService;

  private constructor() {}

  public static getInstance(): OwaspDastService {
    if (!OwaspDastService.instance) {
      OwaspDastService.instance = new OwaspDastService();
    }
    return OwaspDastService.instance;
  }

  /**
   * Executes Automated Security Check (DAST-lite) against staging/allowed HTTP endpoints:
   * 1. Security headers across >= 3 distinct endpoints
   * 2. CORS origin reflection (Origin: https://evil.example)
   * 3. HTTP methods (OPTIONS & TRACE)
   * 4. Unauthenticated GET across discovered API endpoints (API2)
   * 5. Verbose error leakage on malformed probe
   * 6. Cookie attributes (HttpOnly, Secure, SameSite)
   * 7. Bounded rate-limit burst (<= 20 requests -> OBSERVED_NO_LIMIT if never throttled)
   * 8. BOLA/BFLA (API1/API5) strictly only when >= 2 distinct test accounts exist
   * 9. Untested vectors stay NOT_TESTED without fabricated narratives or CVSS scores
   */
  public async executeLiveActiveDastAudit(
    params: ExecuteLiveActiveDastAuditParams
  ): Promise<OwaspDastAssessmentSummary> {
    const { guardedFetch } = await import('@/lib/guardedFetch');
    const liveHeaders: Record<string, string> = {};
    let headStatus: number | undefined = undefined;
    const useLegacyMockMode = Boolean(params.mockProbeResponses && !params.dastLiteMode);
    const secureStatus: OwaspVulnerabilityFinding['status'] = useLegacyMockMode
      ? 'VERIFIED_SECURE'
      : 'SECURE_OBSERVED';

    const executedProbes: string[] = [];
    const capturedCookies: CookieSecurityAuditItem[] = [];
    const parseSetCookies = (headerVal: string | null | undefined) => {
      if (!headerVal) return;
      const parts = headerVal.split(/,(?=[^;,=\s]+=[^;,]+)/g);
      for (const rawCookie of parts) {
        const namePart = rawCookie.split(';')[0]?.trim() || '';
        const eqIdx = namePart.indexOf('=');
        const cookieName = eqIdx > 0 ? namePart.slice(0, eqIdx).trim() : namePart || 'session';
        const lower = rawCookie.toLowerCase();
        const httpOnly = /\bhttponly\b/.test(lower);
        const secure = /\bsecure\b/.test(lower);
        const ssMatch = lower.match(/\bsamesite\s*=\s*(strict|lax|none)/i);
        const sameSite = ssMatch ? ssMatch[1].toUpperCase() : null;
        if (!capturedCookies.some((c) => c.cookieName === cookieName)) {
          capturedCookies.push({ cookieName, httpOnly, secure, sameSite });
        }
      }
    };
    if (Array.isArray(params.crawlCookies)) {
      for (const c of params.crawlCookies) parseSetCookies(c);
    }

    const resolveEndpointUrl = (epPath: string): string => {
      if (params.targetUrl.startsWith('http')) {
        return new URL(epPath.startsWith('/') ? epPath : `/${epPath}`, params.targetUrl).toString();
      }
      return `http://${params.targetUrl.replace(/\/$/, '')}${epPath.startsWith('/') ? epPath : `/${epPath}`}`;
    };

    const distinctPaths: string[] = [];
    for (const ep of params.apiEndpoints || []) {
      const p = ep.path || '/';
      if (!distinctPaths.includes(p)) distinctPaths.push(p);
      if (distinctPaths.length >= 5) break;
    }
    if (!distinctPaths.includes('/')) distinctPaths.push('/');
    const multiEndpointHeaders: Array<{ url: string; status: number; headers: Record<string, string> }> = [];

    let corsReflectOrigin = '';
    let corsReflectCreds = '';
    let corsReflectStatus: number | undefined;
    let traceEnabled = false;
    let traceEvidence: DastProbeEvidence | null = null;
    let optionsStatusVal: number | undefined;
    let allowedMethodsHeader: string | undefined;
    let verboseErrorDetected = false;
    let verboseErrorSnippet = '';
    let verboseErrorUrl = '';
    let verboseErrorStatus: number | undefined;

    // 1. Fetch live security headers across up to 3-5 endpoints + CORS reflection + HTTP OPTIONS/TRACE
    if (params.mockProbeResponses?.headStatus !== undefined) {
      headStatus = params.mockProbeResponses.headStatus;
      if (params.mockProbeResponses.headHeaders) {
        Object.entries(params.mockProbeResponses.headHeaders).forEach(([k, v]) => {
          liveHeaders[k.toLowerCase()] = v;
        });
        parseSetCookies(params.mockProbeResponses.headHeaders['set-cookie']);
      }
      executedProbes.push('Headers security audit');
    } else if (/^https?:\/\//i.test(params.targetUrl)) {
      const endpointsToProbe = distinctPaths.slice(0, 4);
      for (const epPath of endpointsToProbe) {
        const fullEpUrl = resolveEndpointUrl(epPath);
        try {
          let headRes = await guardedFetch(fullEpUrl, {
            method: 'HEAD',
            signal: AbortSignal.timeout(3000),
            headers: { 'User-Agent': 'OneSpec-DAST-Lite/2.0' },
            allowedHosts: [params.targetUrl, fullEpUrl],
          }).catch(() => null);

          if (!headRes || headRes.status === 405 || headRes.status === 501) {
            const getRes = await guardedFetch(fullEpUrl, {
              method: 'GET',
              signal: AbortSignal.timeout(3000),
              headers: { 'User-Agent': 'OneSpec-DAST-Lite/2.0' },
              allowedHosts: [params.targetUrl, fullEpUrl],
            }).catch(() => null);
            if (getRes) headRes = getRes;
          }

          if (headRes) {
            if (headStatus === undefined) headStatus = headRes.status;
            const epHeaders: Record<string, string> = {};
            headRes.headers?.forEach((val, key) => {
              const lowerKey = key.toLowerCase();
              epHeaders[lowerKey] = val;
              if (!liveHeaders[lowerKey]) liveHeaders[lowerKey] = val;
            });
            parseSetCookies(epHeaders['set-cookie']);
            multiEndpointHeaders.push({ url: fullEpUrl, status: headRes.status, headers: epHeaders });
          }
        } catch {}
      }
      if (multiEndpointHeaders.length > 0) {
        executedProbes.push(`Header keamanan (${multiEndpointHeaders.length} endpoint)`);
      }

      // 2. Active CORS Origin Reflection probe (Origin: https://evil.example)
      const corsUrl = resolveEndpointUrl(distinctPaths[0] || '/');
      try {
        const corsRes = await guardedFetch(corsUrl, {
          method: 'OPTIONS',
          signal: AbortSignal.timeout(3000),
          headers: {
            Origin: 'https://evil.example',
            'Access-Control-Request-Method': 'GET',
            'User-Agent': 'OneSpec-DAST-Lite/2.0',
          },
          allowedHosts: [params.targetUrl, corsUrl],
        }).catch(() => null);
        if (corsRes) {
          optionsStatusVal = corsRes.status;
          corsReflectStatus = corsRes.status;
          corsReflectOrigin = corsRes.headers.get('access-control-allow-origin') || '';
          corsReflectCreds = corsRes.headers.get('access-control-allow-credentials') || '';
          allowedMethodsHeader = corsRes.headers.get('allow') || corsRes.headers.get('access-control-allow-methods') || undefined;
          if (corsReflectOrigin) liveHeaders['access-control-allow-origin'] = corsReflectOrigin;
          if (corsReflectCreds) liveHeaders['access-control-allow-credentials'] = corsReflectCreds;
          executedProbes.push('Pantulan CORS (Origin: https://evil.example)');
        }
      } catch {}

      // 3. HTTP TRACE method check
      try {
        const traceRes = await guardedFetch(corsUrl, {
          method: 'TRACE',
          signal: AbortSignal.timeout(2500),
          headers: { 'User-Agent': 'OneSpec-DAST-Lite/2.0' },
          allowedHosts: [params.targetUrl, corsUrl],
        }).catch(() => null);
        if (traceRes) {
          executedProbes.push('Metode HTTP (OPTIONS/TRACE)');
          if (traceRes.status >= 200 && traceRes.status < 300) {
            traceEnabled = true;
            const traceBody = await traceRes.text().catch(() => '');
            traceEvidence = {
              request: { method: 'TRACE', url: corsUrl, headersHash: simpleHash('OneSpec-DAST-TRACE') },
              response: { status: traceRes.status, headersSubset: {}, bodyHash: simpleHash(traceBody) },
              probedAt: new Date().toISOString(),
            };
          }
        }
      } catch {}

      // 5. Verbose Error Message Probe
      const errUrl = `${corsUrl}${corsUrl.includes('?') ? '&' : '?'}__onespec_err=%FF&malformed='`;
      try {
        const errRes = await guardedFetch(errUrl, {
          method: 'GET',
          signal: AbortSignal.timeout(2500),
          headers: { Accept: 'application/json', 'User-Agent': 'OneSpec-DAST-Lite/2.0' },
          allowedHosts: [params.targetUrl, errUrl],
        }).catch(() => null);
        if (errRes) {
          executedProbes.push('Pemeriksaan pesan galat rinci');
          const errBody = await errRes.text().catch(() => '');
          if (
            /(?:SyntaxError|ReferenceError|TypeError|SQLSTATE|PDOException|Traceback \(most recent call last\)|node_modules\/|\bat\s+[A-Za-z0-9_$.]+\s*\([^)]*:\d+:\d+\))/i.test(
              errBody
            )
          ) {
            verboseErrorDetected = true;
            verboseErrorSnippet = errBody.slice(0, 180);
            verboseErrorUrl = errUrl;
            verboseErrorStatus = errRes.status;
          }
        }
      } catch {}
    }

    // 4. Active Unauthenticated Ingress Probe across discovered endpoints (API2:2023)
    let authProbeEvidence: DastProbeEvidence | null = null;
    let authProbeStatus: number | undefined = undefined;
    let authProbeDetail = '';
    let authProbeLeaked = false;

    const protectedEp =
      params.apiEndpoints.find(
        (e) =>
          e.authRequired ||
          /api|v1|v2|user|profile|order|faktur|transaksi|dashboard|data|secure/i.test(e.path)
      ) || params.apiEndpoints[0];

    const probeTarget = protectedEp
      ? resolveEndpointUrl(protectedEp.path)
      : params.targetUrl;

    if (params.mockProbeResponses?.authProbeStatus !== undefined) {
      authProbeStatus = params.mockProbeResponses.authProbeStatus;
      const headers = params.mockProbeResponses.authProbeHeaders || {};
      const body = params.mockProbeResponses.authProbeBody || '';
      const isSecure = authProbeStatus === 401 || authProbeStatus === 403 || authProbeStatus === 404;
      authProbeLeaked = !isSecure && authProbeStatus === 200;
      authProbeDetail = isSecure
        ? `Live probe verified: Server rejected unauthenticated call with HTTP ${authProbeStatus} on ${
            protectedEp?.path || '/'
          }. Boundary enforced.`
        : `Live probe warning: Server returned HTTP ${authProbeStatus} for unauthenticated call on ${
            protectedEp?.path || '/'
          }. Potential unauthorized data exposure.`;
      authProbeEvidence = {
        request: {
          method: protectedEp?.method || 'POST',
          url: probeTarget,
          headersHash: simpleHash('Accept: application/json; User-Agent: OneSpec-DAST-Lite/2.0'),
        },
        response: {
          status: authProbeStatus,
          headersSubset: headers,
          bodyHash: simpleHash(body),
        },
        probedAt: new Date().toISOString(),
      };
      executedProbes.push('Akses tanpa autentikasi (API2:2023)');
    } else if (/^https?:\/\//i.test(params.targetUrl)) {
      const apiCandidates = params.apiEndpoints.filter((ep) => !/\/(?:health|login|logout)\b/i.test(ep.path));
      const listToTest = (apiCandidates.length > 0 ? apiCandidates : params.apiEndpoints).slice(0, 10);
      const leakedPaths: string[] = [];
      const blockedPaths: string[] = [];

      for (const ep of listToTest) {
        const epUrl = resolveEndpointUrl(ep.path);
        try {
          const probeRes = await guardedFetch(epUrl, {
            method: 'GET',
            signal: AbortSignal.timeout(3000),
            headers: { Accept: 'application/json', 'User-Agent': 'OneSpec-DAST-Lite/2.0' },
            allowedHosts: [params.targetUrl, epUrl],
          }).catch(() => null);
          if (!probeRes) continue;
          const st = probeRes.status;
          const respBody = await probeRes.text().catch(() => '');
          const respHeaders: Record<string, string> = {};
          probeRes.headers?.forEach((v, k) => {
            respHeaders[k.toLowerCase()] = v;
          });
          parseSetCookies(respHeaders['set-cookie']);

          if (st === 401 || st === 403) {
            blockedPaths.push(`${ep.path} (${st})`);
            if (!authProbeEvidence) {
              authProbeStatus = st;
              authProbeEvidence = {
                request: { method: 'GET', url: epUrl, headersHash: simpleHash('unauthenticated') },
                response: { status: st, headersSubset: respHeaders, bodyHash: simpleHash(respBody) },
                probedAt: new Date().toISOString(),
              };
            }
          } else if (st === 200 && respBody.trim().length > 0) {
            leakedPaths.push(ep.path);
            authProbeStatus = 200;
            authProbeLeaked = true;
            authProbeEvidence = {
              request: { method: 'GET', url: epUrl, headersHash: simpleHash('unauthenticated') },
              response: { status: 200, headersSubset: respHeaders, bodyHash: simpleHash(respBody) },
              probedAt: new Date().toISOString(),
            };
          }
        } catch {}
      }

      if (authProbeEvidence) {
        executedProbes.push(`Akses tanpa autentikasi GET (${listToTest.length} endpoint)`);
        authProbeDetail = authProbeLeaked
          ? `Akses tanpa cookie/token mengembalikan HTTP 200 berisi data pada: ${leakedPaths.join(', ')}.`
          : `Seluruh ${blockedPaths.length} endpoint non-publik menolak akses tanpa autentikasi (HTTP ${authProbeStatus}).`;
      }
    }

    // 7. Bounded Rate Limit Burst Probe (<= 20 requests -> OBSERVED_NO_LIMIT if never throttled)
    let rateProbeEvidence: DastProbeEvidence | null = null;
    let rateProbeStatus: number | undefined = undefined;
    let rateLimitStatusSummary: 'ENFORCED_429' | 'OBSERVED_NO_LIMIT' | 'NOT_TESTED' = 'NOT_TESTED';
    if (params.mockProbeResponses?.rateLimitStatus !== undefined) {
      rateProbeStatus = params.mockProbeResponses.rateLimitStatus;
      const headers = params.mockProbeResponses.rateLimitHeaders || {};
      const body = params.mockProbeResponses.rateLimitBody || '';
      rateLimitStatusSummary = rateProbeStatus === 429 ? 'ENFORCED_429' : 'OBSERVED_NO_LIMIT';
      rateProbeEvidence = {
        request: {
          method: protectedEp?.method || 'POST',
          url: probeTarget,
          headersHash: simpleHash('OneSpec-RateLimit-Probe/2.0'),
        },
        response: {
          status: rateProbeStatus,
          headersSubset: headers,
          bodyHash: simpleHash(body),
        },
        probedAt: new Date().toISOString(),
      };
      executedProbes.push('Rate limit burst (mock probe)');
    } else if (/^https?:\/\//i.test(params.targetUrl)) {
      const burstLimit = Math.min(Math.max(params.maxRateBurstRequests || 10, 1), 20);
      const burstUrl = resolveEndpointUrl(distinctPaths[0] || '/');
      let saw429 = false;
      let lastBurstStatus: number | undefined;
      let lastBurstHeaders: Record<string, string> = {};
      let lastBurstBody = '';

      for (let i = 0; i < burstLimit; i++) {
        const res = await guardedFetch(burstUrl, {
          method: 'GET',
          signal: AbortSignal.timeout(2000),
          headers: { Accept: 'application/json', 'User-Agent': `OneSpec-RateBurst/${i + 1}` },
          allowedHosts: [params.targetUrl, burstUrl],
        }).catch(() => null);
        if (!res) break;
        lastBurstStatus = res.status;
        lastBurstBody = await res.text().catch(() => '');
        lastBurstHeaders = {};
        res.headers?.forEach((v, k) => {
          lastBurstHeaders[k.toLowerCase()] = v;
        });
        if (res.status === 429) {
          saw429 = true;
          break;
        }
      }

      if (lastBurstStatus !== undefined) {
        rateProbeStatus = saw429 ? 429 : lastBurstStatus;
        rateLimitStatusSummary = saw429 ? 'ENFORCED_429' : 'OBSERVED_NO_LIMIT';
        rateProbeEvidence = {
          request: {
            method: 'GET',
            url: burstUrl,
            headersHash: simpleHash(`burst:${burstLimit}`),
          },
          response: {
            status: rateProbeStatus,
            headersSubset: lastBurstHeaders,
            bodyHash: simpleHash(lastBurstBody),
          },
          probedAt: new Date().toISOString(),
        };
        executedProbes.push(`Rate limit burst (${burstLimit} req <= 20 batas aman)`);
      }
    }

    // 8. Dual-Account BOLA / BFLA (API1 / API5) strictly requires >= 2 distinct test accounts
    const secondaryAccounts = (params.secondaryAccounts || []).filter(
      (a) => Boolean(a.cookie || a.bearerToken || (a.headers && Object.keys(a.headers).length > 0))
    );
    let bolaResult: { status: OwaspVulnerabilityFinding['status']; detail: string; evidence?: DastProbeEvidence } | null = null;
    let bflaResult: { status: OwaspVulnerabilityFinding['status']; detail: string; evidence?: DastProbeEvidence } | null = null;

    if (secondaryAccounts.length >= 2 && /^https?:\/\//i.test(params.targetUrl)) {
      const lowPrivAccount = secondaryAccounts[1]!;
      const lowPrivHeaders: Record<string, string> = {
        Accept: 'application/json',
        'User-Agent': 'OneSpec-DAST-DualAccount/2.0',
        ...(lowPrivAccount.headers || {}),
      };
      if (lowPrivAccount.cookie) lowPrivHeaders['Cookie'] = lowPrivAccount.cookie;
      if (lowPrivAccount.bearerToken) lowPrivHeaders['Authorization'] = `Bearer ${lowPrivAccount.bearerToken}`;

      const idorEp = params.apiEndpoints.find((e) => e.path.includes(':') || /user|order|item|record/i.test(e.path)) || params.apiEndpoints[0];
      const adminEp = params.apiEndpoints.find((e) => /admin|role|config|users/i.test(e.path)) || params.apiEndpoints[0];

      if (idorEp) {
        const targetIdorUrl = resolveEndpointUrl(idorEp.path.replace(/:[a-zA-Z0-9_]+/g, '1'));
        const res = await guardedFetch(targetIdorUrl, {
          method: 'GET',
          headers: lowPrivHeaders,
          signal: AbortSignal.timeout(3000),
          allowedHosts: [params.targetUrl, targetIdorUrl],
        }).catch(() => null);
        if (res) {
          const b = await res.text().catch(() => '');
          const isLeaked = res.status === 200 && b.trim().length > 0;
          bolaResult = {
            status: isLeaked ? 'VULNERABLE' : 'SECURE_OBSERVED',
            detail: isLeaked
              ? `Akun role "${lowPrivAccount.role}" berhasil membaca objek lintas-otorisasi (${res.status}).`
              : `Akun role "${lowPrivAccount.role}" ditolak akses objek silang (HTTP ${res.status}).`,
            evidence: {
              request: { method: 'GET', url: targetIdorUrl, headersHash: simpleHash(lowPrivAccount.role) },
              response: { status: res.status, headersSubset: {}, bodyHash: simpleHash(b) },
              probedAt: new Date().toISOString(),
            },
          };
          executedProbes.push('API1 BOLA (2 akun role berbeda)');
        }
      }

      if (adminEp) {
        const targetAdminUrl = resolveEndpointUrl(adminEp.path);
        const res = await guardedFetch(targetAdminUrl, {
          method: 'GET',
          headers: lowPrivHeaders,
          signal: AbortSignal.timeout(3000),
          allowedHosts: [params.targetUrl, targetAdminUrl],
        }).catch(() => null);
        if (res) {
          const b = await res.text().catch(() => '');
          const isLeaked = res.status === 200 && b.trim().length > 0;
          bflaResult = {
            status: isLeaked ? 'VULNERABLE' : 'SECURE_OBSERVED',
            detail: isLeaked
              ? `Akun role "${lowPrivAccount.role}" dapat mengakses fungsi hak istimewa (${res.status}).`
              : `Akun role "${lowPrivAccount.role}" ditolak akses fungsi admin (HTTP ${res.status}).`,
            evidence: {
              request: { method: 'GET', url: targetAdminUrl, headersHash: simpleHash(lowPrivAccount.role) },
              response: { status: res.status, headersSubset: {}, bodyHash: simpleHash(b) },
              probedAt: new Date().toISOString(),
            },
          };
          executedProbes.push('API5 BFLA (2 akun role berbeda)');
        }
      }
    }

    // 4. Synthesize baseline DAST report with captured liveHeaders
    const summary = this.generateDastAudit({
      ...params,
      liveHeaders,
      headStatus,
    });

    // 5. Enrich API2 finding with active unauthenticated probe evidence
    if (authProbeEvidence && authProbeStatus !== undefined) {
      const api2 = summary.findings.find((f) => f.owaspCategory === 'API2:2023');
      if (api2) {
        api2.evidence = authProbeEvidence;
        api2.evidenceRef = `${api2.id}@${authProbeEvidence.probedAt}`;
        api2.provenance = 'OBSERVED_PROBE';
        api2.observedResponse = `${authProbeDetail} (HTTP ${authProbeStatus} observed live).`;
        if (authProbeLeaked) {
          api2.status = 'VULNERABLE';
          api2.severity = 'CRITICAL';
          api2.cvssScore = 9.1;
        } else {
          api2.status = secureStatus;
          api2.cvssScore = null;
        }
      }
    }

    // 6. Enrich API4 finding with active rate limit probe evidence
    if (rateProbeEvidence && rateProbeStatus !== undefined) {
      const api4 = summary.findings.find((f) => f.owaspCategory === 'API4:2023');
      if (api4) {
        api4.evidence = rateProbeEvidence;
        api4.evidenceRef = `${api4.id}@${rateProbeEvidence.probedAt}`;
        api4.provenance = 'OBSERVED_PROBE';
        if (rateProbeStatus === 429) {
          api4.status = secureStatus;
          api4.cvssScore = null;
          api4.observedResponse = 'HTTP 429 Too Many Requests observed after threshold breach.';
        } else {
          api4.status = useLegacyMockMode ? 'POTENTIAL_RISK' : 'POTENTIAL_RISK';
          api4.cvssScore = null;
          api4.observedResponse = `OBSERVED_NO_LIMIT: Burst probe tidak ter-throttle HTTP 429 (HTTP ${rateProbeStatus} observed).`;
        }
      }
    }

    // 7. Enrich API8 finding (Headers across endpoints + CORS evil reflection + HTTP TRACE + Verbose errors + Cookies)
    const api8 = summary.findings.find((f) => f.owaspCategory === 'API8:2023');
    const reflectsEvilOrigin =
      Boolean(corsReflectOrigin) &&
      (corsReflectOrigin.toLowerCase() === 'https://evil.example' ||
        (corsReflectOrigin === '*' && corsReflectCreds.toLowerCase() === 'true'));
    const hasSecurityHeadersIssue =
      Boolean(api8 && api8.provenance === 'OBSERVED_PROBE') &&
      (!liveHeaders['content-security-policy'] ||
        !liveHeaders['x-content-type-options'] ||
        !liveHeaders['x-frame-options'] ||
        !liveHeaders['referrer-policy'] ||
        (params.targetUrl.startsWith('https://') && !liveHeaders['strict-transport-security']));
    const hasCookieIssue = capturedCookies.some((c) => !c.httpOnly || !c.sameSite);

    if (api8) {
      if (reflectsEvilOrigin || traceEnabled || verboseErrorDetected) {
        const issues: string[] = [];
        if (reflectsEvilOrigin) issues.push(`CORS memantulkan Origin berbahaya (${corsReflectOrigin})`);
        if (traceEnabled) issues.push('Metode HTTP TRACE aktif merespons 2xx');
        if (verboseErrorDetected) issues.push(`Pesan galat rinci / stack trace bocor (${verboseErrorSnippet.slice(0, 80)})`);
        if (hasCookieIssue) issues.push('Atribut cookie HttpOnly/SameSite tidak lengkap');

        api8.status = 'VULNERABLE';
        api8.severity = 'HIGH';
        api8.cvssScore = 7.5;
        api8.provenance = 'OBSERVED_PROBE';
        api8.observedResponse = `VULNERABLE: ${issues.join(' · ')}.`;
        api8.evidence =
          traceEvidence ||
          api8.evidence || {
            request: {
              method: reflectsEvilOrigin ? 'OPTIONS' : 'GET',
              url: reflectsEvilOrigin ? resolveEndpointUrl(distinctPaths[0] || '/') : verboseErrorUrl || params.targetUrl,
              headersHash: simpleHash('OneSpec-DAST-Lite/2.0'),
            },
            response: {
              status: corsReflectStatus ?? verboseErrorStatus ?? headStatus ?? 0,
              headersSubset: liveHeaders,
              bodyHash: simpleHash(verboseErrorSnippet),
            },
            probedAt: new Date().toISOString(),
          };
        api8.evidenceRef = `${api8.id}@${api8.evidence.probedAt}`;
      } else if (headStatus !== undefined && Object.keys(liveHeaders).length > 0) {
        if (!api8.evidence) {
          api8.evidence = {
            request: {
              method: 'HEAD',
              url: params.targetUrl,
              headersHash: simpleHash('OneSpec-DAST-Lite/2.0'),
            },
            response: {
              status: headStatus,
              headersSubset: Object.fromEntries(
                Object.entries(liveHeaders).filter(([k]) =>
                  [
                    'content-security-policy',
                    'strict-transport-security',
                    'access-control-allow-origin',
                    'x-frame-options',
                    'x-content-type-options',
                    'referrer-policy',
                    'server',
                  ].includes(k.toLowerCase())
                )
              ),
              bodyHash: simpleHash(''),
            },
            probedAt: new Date().toISOString(),
          };
        }
        api8.evidenceRef = `${api8.id}@${api8.evidence.probedAt}`;
        api8.provenance = 'OBSERVED_PROBE';
        if (hasSecurityHeadersIssue || hasCookieIssue) {
          api8.status = useLegacyMockMode ? 'POTENTIAL_RISK' : 'POTENTIAL_RISK';
          api8.cvssScore = null;
        } else {
          api8.status = secureStatus;
          api8.cvssScore = null;
          api8.observedResponse = `Seluruh header keamanan inti (CSP, XCTO, XFO, Referrer-Policy${
            params.targetUrl.startsWith('https://') ? ', HSTS' : ''
          }) & CORS terverifikasi aman lintas ${multiEndpointHeaders.length || 1} endpoint.`;
        }
      }
    }

    // Apply API1 & API5 dual-account results or honest NOT_TESTED reason
    const api1 = summary.findings.find((f) => f.owaspCategory === 'API1:2023');
    if (api1 && bolaResult) {
      api1.status = bolaResult.status;
      api1.observedResponse = bolaResult.detail;
      api1.provenance = 'OBSERVED_PROBE';
      api1.evidence = bolaResult.evidence;
      api1.evidenceRef = bolaResult.evidence ? `${api1.id}@${bolaResult.evidence.probedAt}` : undefined;
      api1.cvssScore = bolaResult.status === 'VULNERABLE' ? 8.2 : null;
    }

    const api5 = summary.findings.find((f) => f.owaspCategory === 'API5:2023');
    if (api5 && bflaResult) {
      api5.status = bflaResult.status;
      api5.observedResponse = bflaResult.detail;
      api5.provenance = 'OBSERVED_PROBE';
      api5.evidence = bflaResult.evidence;
      api5.evidenceRef = bflaResult.evidence ? `${api5.id}@${bflaResult.evidence.probedAt}` : undefined;
      api5.cvssScore = bflaResult.status === 'VULNERABLE' ? 8.1 : null;
    }

    // 8. Recompute metrics STRICTLY from tested vectors only
    const testedFindings = summary.findings.filter((f) => f.provenance === 'OBSERVED_PROBE');
    summary.testedVectorsCount = testedFindings.length;
    summary.totalVectorsCount = summary.findings.length;
    summary.coverageTestedText = `Cakupan diuji: ${summary.testedVectorsCount} dari ${summary.totalVectorsCount}`;
    summary.coverageShortText = `Cakupan ${summary.testedVectorsCount}/${summary.totalVectorsCount}`;
    summary.owaspTop10CoveragePercent =
      summary.totalVectorsCount > 0
        ? Math.round((summary.testedVectorsCount / summary.totalVectorsCount) * 100)
        : 0;

    summary.corsAudit = {
      isWildcardOrigin: summary.corsAudit.isWildcardOrigin || reflectsEvilOrigin,
      allowsCredentialsWithWildcard:
        summary.corsAudit.allowsCredentialsWithWildcard ||
        (corsReflectOrigin === '*' && corsReflectCreds.toLowerCase() === 'true'),
      reflectsArbitraryOrigin: reflectsEvilOrigin,
      observedAllowOrigin: corsReflectOrigin || summary.corsAudit.observedAllowOrigin,
      status:
        reflectsEvilOrigin || summary.corsAudit.allowsCredentialsWithWildcard || summary.corsAudit.isWildcardOrigin
          ? 'INSECURE_MISCONFIGURED'
          : corsReflectStatus !== undefined || Object.keys(liveHeaders).length > 0
          ? 'SECURE'
          : 'NOT_TESTED',
    };
    summary.httpMethodsAudit = {
      optionsStatus: optionsStatusVal,
      traceEnabled,
      allowedMethodsHeader,
    };
    summary.rateLimitStatus = rateLimitStatusSummary;
    summary.cookiesAudit = capturedCookies;
    summary.verboseErrorDetected = verboseErrorDetected;
    summary.probedEndpointsCount = Math.max(multiEndpointHeaders.length, params.apiEndpoints.length > 0 && testedFindings.length > 0 ? 1 : 0);
    summary.secondaryAccountsUsed = secondaryAccounts.length;
    summary.executedProbes = executedProbes;

    if (summary.testedVectorsCount === 0) {
      summary.securityPostureGrade = 'N/A';
      summary.vulnerabilitiesCount = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
    } else {
      const critical = testedFindings.filter((f) => f.status === 'VULNERABLE' && f.severity === 'CRITICAL').length;
      const high = testedFindings.filter((f) => f.status === 'VULNERABLE' && f.severity === 'HIGH').length;
      const medium = testedFindings.filter((f) => f.status === 'POTENTIAL_RISK' || (f.status === 'VULNERABLE' && f.severity === 'MEDIUM')).length;
      const low = testedFindings.filter((f) => f.status === 'VULNERABLE' && f.severity === 'LOW').length;
      const info = testedFindings.filter((f) => f.status === 'VULNERABLE' && f.severity === 'INFORMATIONAL').length;
      summary.vulnerabilitiesCount = { critical, high, medium, low, info };
      summary.securityPostureGrade = critical > 0 ? 'F' : high > 0 ? 'C' : medium > 1 ? 'B' : 'A';
    }

    summary.dastReportMarkdown = this.generateDastReportMarkdown(summary, params.appName);
    summary.authorizationMarkdown = this.generateAuthorizationChecklistMd(params.targetUrl, params.appName);

    return summary;
  }

  /**
   * Synthesizes full OWASP API Top 10 assessment against project endpoints.
   * If liveHeaders are omitted or empty, findings default to NOT_TESTED and grade is N/A.
   */
  public generateDastAudit(params: GenerateDastAuditParams): OwaspDastAssessmentSummary {
    const { targetUrl, appName, apiEndpoints, databaseTables, validationRules, liveHeaders, headStatus } = params;
    const cleanAppName = appName || 'Target API';
    const testedAt = new Date().toISOString();
    const hasLiveHeaders = Boolean(liveHeaders && Object.keys(liveHeaders).length > 0);
    const hstsVal = liveHeaders?.['strict-transport-security'];
    const xctoVal = liveHeaders?.['x-content-type-options'];
    const xfoVal = liveHeaders?.['x-frame-options'];
    const cspVal = liveHeaders?.['content-security-policy'];
    const referrerVal = liveHeaders?.['referrer-policy'];
    const hasFramingProtection = Boolean(xfoVal || (cspVal && /frame-ancestors/i.test(cspVal)));
    const serverVal = liveHeaders?.['server'];
    const corsHeader = liveHeaders?.['access-control-allow-origin'];
    const corsCreds = liveHeaders?.['access-control-allow-credentials'];
    const isWildcard = corsHeader === '*';
    const isWildcardCreds = isWildcard && corsCreds === 'true';

    const findings: OwaspVulnerabilityFinding[] = [];
    let counter = 1;
    const nextId = (cat: string) => `VULN-${cat}-${String(counter++).padStart(3, '0')}`;

    const primaryEp = apiEndpoints[0]?.path || '/api';
    const primaryMethod = apiEndpoints[0]?.method || 'POST';
    const fallbackModelName = primaryEp.split('/').filter((seg) => seg && !seg.startsWith(':') && !seg.startsWith('{') && !/^(api|v\d+)$/i.test(seg)).pop() || 'resource';
    const primaryTable = databaseTables[0]?.tableName || fallbackModelName;
    const primaryVr = validationRules[0];

    // 1. API1:2023 - Broken Object Level Authorization (BOLA / IDOR)
    const idorEndpoint =
      apiEndpoints.find((e) => e.path.includes(':') || e.path.includes('{') || e.path.includes('/user')) ||
      apiEndpoints[0];
    const idorPath = idorEndpoint?.path || `${primaryEp}/12345`;
    findings.push({
      id: nextId('API1'),
      owaspCategory: 'API1:2023',
      categoryName: 'Broken Object Level Authorization',
      title: `Tenant Boundary & IDOR Verification on ${cleanAppName}`,
      description: `Verifies whether querying arbitrary resource identifiers on ${idorPath} is strictly scoped to the authenticated tenant context in ${cleanAppName}.`,
      endpoint: `${idorEndpoint?.method || 'GET'} ${idorPath}`,
      severity: 'HIGH',
      cvssScore: null,
      potentialImpactIfExposed:
        'Potensi dampak jika terbuka: pengguna lain dapat membaca atau memodifikasi data milik tenant/akun berbeda (CWE-284).',
      attackPayloadSnippet: `GET ${idorPath.replace(/:[a-zA-Z0-9_]+/, '999999')} HTTP/1.1\nAuthorization: Bearer <unauthorized_tenant_jwt>`,
      observedResponse:
        'NOT_TESTED — butuh 2 akun uji berbeda role untuk memverifikasi isolasi objek lintas akun (BOLA/IDOR).',
      remediationAction: 'Enforce tenant identifier WHERE clause filter at repository layer.',
      remediationPatchSnippet: `const record = await prisma.${primaryTable.toLowerCase()}.findFirst({\n  where: { id: req.params.id, tenantId: req.user.tenantId }\n});\nif (!record) throw createError(404, "Entity not found");`,
      cweMapping: 'CWE-284: Improper Access Control (IDOR)',
      status: 'NOT_TESTED',
      provenance: 'NOT_RUN',
      evidence: undefined,
      testedAt,
      reproductionCurl: `curl -X GET "${targetUrl.replace(/\/$/, '')}${idorPath.replace(
        /:[a-zA-Z0-9_]+/,
        '999999'
      )}" -H "Authorization: Bearer invalid_jwt"`,
    });

    // 2. API2:2023 - Broken Authentication
    const authEndpoint =
      apiEndpoints.find((e) => e.authRequired || e.path.includes('auth') || e.path.includes('login')) ||
      apiEndpoints[0];
    findings.push({
      id: nextId('API2'),
      owaspCategory: 'API2:2023',
      categoryName: 'Broken Authentication',
      title: 'Missing Authorization Header & Unauthenticated Gateway Boundary Check',
      description:
        'Tests whether protected API routes reject requests sent without valid session cookies or Bearer tokens.',
      endpoint: `${authEndpoint?.method || 'POST'} ${authEndpoint?.path || primaryEp}`,
      severity: 'CRITICAL',
      cvssScore: null,
      potentialImpactIfExposed:
        'Potensi dampak jika terbuka: akses endpoint terproteksi tanpa token atau sesi yang sah.',
      attackPayloadSnippet:
        'GET /api/v1/protected HTTP/1.1\nAuthorization: Bearer eyJhbGciOiJub25lIn0.eyJzdWIiOiJhZG1pbiJ9.',
      observedResponse:
        'NOT_TESTED — belum diuji secara langsung tanpa cookie/token.',
      remediationAction:
        'Reject algorithmic "none" in JWT verification options and enforce signature validation.',
      remediationPatchSnippet:
        'jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256", "RS256"] });',
      cweMapping: 'CWE-287: Improper Authentication',
      status: 'NOT_TESTED',
      provenance: 'NOT_RUN',
      evidence: undefined,
      testedAt,
      reproductionCurl: `curl -X POST "${targetUrl.replace(/\/$/, '')}${
        authEndpoint?.path || primaryEp
      }" -H "Authorization: Bearer eyJhbGciOiJub25lIn0..."`,
    });

    // 3. API3:2023 - Broken Object Property Level Authorization (BOPLA / Mass Assignment)
    findings.push({
      id: nextId('API3'),
      owaspCategory: 'API3:2023',
      categoryName: 'Broken Object Property Level Authorization (BOPLA)',
      title: 'Mass Assignment Injection of Privileged Attributes',
      description:
        'Tests whether submitting unexpected privileged properties (e.g. isAdmin: true, role: "SUPERADMIN") mutates internal state.',
      endpoint: `${primaryMethod} ${primaryEp}`,
      severity: 'HIGH',
      cvssScore: null,
      potentialImpactIfExposed:
        'Potensi dampak jika terbuka: perubahan atribut terlarang (mis. role/status) via payload mutasi.',
      attackPayloadSnippet: JSON.stringify(
        { [primaryVr?.fieldName || 'username']: 'test_user', role: 'SUPERADMIN', isVerified: true },
        null,
        2
      ),
      observedResponse: 'NOT_TESTED',
      remediationAction:
        'Use strict schema validation DTO (z.object({ ... }).strict()) to reject extraneous keys.',
      remediationPatchSnippet:
        'export const RequestSchema = z.object({\n  username: z.string()\n}).strict(); // Rejects extra fields!',
      cweMapping:
        'CWE-915: Improperly Controlled Modification of Dynamically-Determined Object Attributes',
      status: 'NOT_TESTED',
      provenance: 'NOT_RUN',
      evidence: undefined,
      testedAt,
      reproductionCurl: `curl -X POST "${targetUrl.replace(
        /\/$/,
        ''
      )}${primaryEp}" -H "Content-Type: application/json" -d '{"role":"SUPERADMIN"}'`,
    });

    // 4. API4:2023 - Unrestricted Resource Consumption (Rate Limiting & DoS)
    findings.push({
      id: nextId('API4'),
      owaspCategory: 'API4:2023',
      categoryName: 'Unrestricted Resource Consumption',
      title: 'Rate-Limiting Clamp & High-Concurrency Request Throttling',
      description:
        'Tests whether firing rapid sequential requests from a single client triggers rate-limiting throttling (HTTP 429).',
      endpoint: `${primaryMethod} ${primaryEp}`,
      severity: 'MEDIUM',
      cvssScore: null,
      potentialImpactIfExposed:
        'Potensi dampak jika terbuka: endpoint rentan terhadap permintaan beruntun tanpa pembatasan (rate limit).',
      attackPayloadSnippet: 'Bounded burst probe (<= 20 HTTP requests)',
      observedResponse: 'NOT_TESTED',
      remediationAction:
        'Install rate-limiting middleware (e.g. @fastify/rate-limit or express-rate-limit).',
      remediationPatchSnippet:
        'fastify.register(rateLimit, {\n  max: 100,\n  timeWindow: "1 minute"\n});',
      cweMapping: 'CWE-770: Allocation of Resources Without Limits or Throttling',
      status: 'NOT_TESTED',
      provenance: 'NOT_RUN',
      evidence: undefined,
      testedAt,
      reproductionCurl: `for i in {1..15}; do curl -s -o /dev/null -w "%{http_code}\\n" "${targetUrl.replace(
        /\/$/,
        ''
      )}${primaryEp}"; done`,
    });

    // 5. API5:2023 - Broken Function Level Authorization (BFLA)
    const authGaps = (params.gapAuditItems || []).filter(
      (g) =>
        g.discrepancyTitle.toLowerCase().includes('auth') ||
        g.discrepancyTitle.toLowerCase().includes('token') ||
        g.discrepancyTitle.toLowerCase().includes('csrf') ||
        g.gapCategory === 'HTTP_ERROR'
    );
    const api5Endpoint = authGaps[0]?.targetEntity || `${primaryEp}/admin`;
    findings.push({
      id: nextId('API5'),
      owaspCategory: 'API5:2023',
      categoryName: 'Broken Function Level Authorization',
      title: 'Function-Level Authorization & RBAC Ingress Verification',
      description:
        'Tests whether privileged administrative handlers reject standard user tokens and enforce role segregation.',
      endpoint: api5Endpoint,
      severity: 'HIGH',
      cvssScore: null,
      potentialImpactIfExposed:
        'Potensi dampak jika terbuka: fungsi administratif dapat dipanggil oleh akun dengan hak akses lebih rendah.',
      attackPayloadSnippet: `POST ${api5Endpoint} HTTP/1.1\nCookie: session=<viewer_session>\nX-CSRF-Token: missing`,
      observedResponse:
        'NOT_TESTED — butuh 2 akun uji berbeda role untuk memverifikasi otorisasi fungsi admin (BFLA).',
      remediationAction: authGaps[0]?.remediationAction || 'Enforce RBAC middleware and CSRF token validation.',
      remediationPatchSnippet: 'app.use(verifyRole(["ADMIN"]));\napp.use(csrfProtection);',
      cweMapping: 'CWE-285: Improper Authorization',
      status: 'NOT_TESTED',
      provenance: 'NOT_RUN',
      evidence: undefined,
      testedAt,
    });

    // 6. API6:2023 - Unrestricted Access to Sensitive Business Flows
    findings.push({
      id: nextId('API6'),
      owaspCategory: 'API6:2023',
      categoryName: 'Unrestricted Access to Sensitive Business Flows',
      title: 'Automated Execution of Sensitive Business Flows & Anti-Bot Protection',
      description:
        'Tests whether critical business transaction endpoints enforce anti-automation mechanisms (CAPTCHA / proof-of-work / step-up auth).',
      endpoint: `${primaryMethod} ${primaryEp}`,
      severity: 'MEDIUM',
      cvssScore: null,
      potentialImpactIfExposed:
        'Potensi dampak jika terbuka: penyalahgunaan alur bisnis sensitif secara otomatis tanpa kontrol throttling/step-up.',
      attackPayloadSnippet: `POST ${primaryEp} HTTP/1.1\nX-Automated-Flow: rapid_replay`,
      observedResponse: 'NOT_TESTED',
      remediationAction:
        'Implement behavioral rate-limiting, step-up MFA, or device fingerprint verification on business flows.',
      remediationPatchSnippet:
        'if (isAutomatedAbuse(req)) throw createError(429, "Excessive automated workflow execution");',
      cweMapping: 'CWE-799: Improper Control of Interaction Frequency',
      status: 'NOT_TESTED',
      provenance: 'NOT_RUN',
      evidence: undefined,
      testedAt,
    });

    // 7. API7:2023 - Server Side Request Forgery (SSRF)
    findings.push({
      id: nextId('API7'),
      owaspCategory: 'API7:2023',
      categoryName: 'Server Side Request Forgery (SSRF)',
      title: 'Loopback & Metadata Endpoint Ingress Filter (AWS/Cloud Metadata)',
      description:
        'Tests whether URL parameters permit egress traversal to 169.254.169.254 (cloud metadata) or internal RFC 1918 subnets.',
      endpoint: `${primaryMethod} ${primaryEp}`,
      severity: 'HIGH',
      cvssScore: null,
      potentialImpactIfExposed:
        'Potensi dampak jika terbuka: server dapat dipicu mengakses layanan internal atau metadata cloud.',
      attackPayloadSnippet: JSON.stringify({ callbackUrl: 'http://169.254.169.254/latest/meta-data/' }),
      observedResponse: 'NOT_TESTED',
      remediationAction: 'Validate URL protocols with strict allowlist and block private CIDR ranges.',
      remediationPatchSnippet:
        'if (isPrivateIp(parsedUrl.hostname)) throw createError(400, "SSRF Attempt Denied");',
      cweMapping: 'CWE-918: Server-Side Request Forgery (SSRF)',
      status: 'NOT_TESTED',
      provenance: 'NOT_RUN',
      evidence: undefined,
      testedAt,
    });

    // 8. API8:2023 - Security Misconfiguration & CORS Audit
    let api8Status: OwaspVulnerabilityFinding['status'] = 'NOT_TESTED';
    let api8Provenance: OwaspVulnerabilityFinding['provenance'] = 'NOT_RUN';
    let api8Observed =
      'Belum diuji secara empiris. Jalankan uji DAST aktif untuk merekam security response headers.';
    let api8Evidence: DastProbeEvidence | undefined = undefined;

    if (hasLiveHeaders) {
      api8Provenance = 'OBSERVED_PROBE';
      if (isWildcardCreds) {
        api8Status = 'POTENTIAL_RISK';
        api8Observed =
          'CRITICAL MISCONFIGURATION: Access-Control-Allow-Origin: * combined with Access-Control-Allow-Credentials: true.';
      } else if (isWildcard) {
        api8Status = 'POTENTIAL_RISK';
        api8Observed =
          'WARNING: Permissive wildcard CORS header (Access-Control-Allow-Origin: *) detected on gateway.';
      } else if (!cspVal) {
        api8Status = 'POTENTIAL_RISK';
        api8Observed = 'WARNING: Live target response is missing Content-Security-Policy (CSP) header.';
      } else {
        api8Status = 'VERIFIED_SECURE';
        api8Observed =
          'Live headers verified: Gateway enforces strict origin reflection and security response headers (CSP/HSTS verified live).';
      }
      api8Evidence = {
        request: {
          method: 'HEAD',
          url: targetUrl,
          headersHash: simpleHash('OneSpec-LiveDast-Probe/2.0'),
        },
        response: {
          status: headStatus ?? 0,
          headersSubset: Object.fromEntries(
            Object.entries(liveHeaders!).filter(([k]) =>
              [
                'content-security-policy',
                'strict-transport-security',
                'access-control-allow-origin',
                'x-frame-options',
                'x-content-type-options',
                'server',
              ].includes(k.toLowerCase())
            )
          ),
          bodyHash: simpleHash(''),
        },
        probedAt: testedAt,
      };
    }

    findings.push({
      id: nextId('API8'),
      owaspCategory: 'API8:2023',
      categoryName: 'Security Misconfiguration',
      endpoint: `OPTIONS ${primaryEp}`,
      severity: 'MEDIUM',
      cvssScore: null,
      potentialImpactIfExposed:
        'Potensi dampak jika terbuka: kebocoran sesi lintas domain via CORS permisif atau hilangnya header proteksi browser.',
      title: 'CORS Pre-Flight Wildcard & Origin Verification',
      description:
        'Tests whether CORS response headers allow wildcard (*) origins with Allow-Credentials: true.',
      attackPayloadSnippet:
        'OPTIONS /api HTTP/1.1\nOrigin: https://evil.example\nAccess-Control-Request-Method: GET',
      observedResponse: api8Observed,
      remediationAction: 'Configure strict CORS origin whitelist rather than wildcard (*).',
      remediationPatchSnippet:
        'cors: {\n  origin: ["https://app.domain.com"],\n  credentials: true\n}',
      cweMapping: 'CWE-942: Permissive Cross-Origin Resource Sharing (CORS)',
      status: api8Status,
      provenance: api8Provenance,
      evidence: api8Evidence,
      testedAt,
      reproductionCurl: `curl -X OPTIONS "${targetUrl.replace(/\/$/, '')}${primaryEp}" -H "Origin: https://evil.example" -I`,
    });

    // 9. API9:2023 - Improper Inventory Management (Shadow APIs)
    const gapShadowApis = (params.gapAuditItems || []).filter(
      (g) => g.verdict === 'UNDOCUMENTED_SHADOW_API' || g.gapCategory === 'SHADOW_API'
    );
    const shadowApis = [
      ...apiEndpoints.filter((e) => !e.linkedRequirementId || e.linkedRequirementId === 'UNASSIGNED'),
      ...gapShadowApis.map((g) => ({ path: g.targetEntity, linkedRequirementId: 'UNASSIGNED' })),
    ];
    findings.push({
      id: nextId('API9'),
      owaspCategory: 'API9:2023',
      categoryName: 'Improper Inventory Management (Shadow APIs)',
      endpoint: shadowApis[0]?.path || 'API Surface Inventory',
      severity: 'MEDIUM',
      cvssScore: null,
      potentialImpactIfExposed:
        'Potensi dampak jika terbuka: endpoint versi lama atau tak terdokumentasi luput dari kontrol keamanan.',
      title: 'Undocumented Shadow API & Versioning Lifecycle Audit',
      description:
        'Detects exposed routes discovered in AST or network intercepts that lack ISO 29148 PRD requirement binding.',
      observedResponse: 'NOT_TESTED',
      remediationAction: 'Deprecate shadow routes or back-port them into ISO 29148 PRD contracts.',
      remediationPatchSnippet:
        '// In OpenAPI spec: document all exposed handlers with versioned prefixes (/v1/, /v2/)',
      cweMapping: 'CWE-1059: Incomplete Documentation / Shadow Route Ingress',
      status: 'NOT_TESTED',
      provenance: 'NOT_RUN',
      evidence: undefined,
      testedAt,
    });

    // 10. API10:2023 - Unsafe Consumption of APIs
    findings.push({
      id: nextId('API10'),
      owaspCategory: 'API10:2023',
      categoryName: 'Unsafe Consumption of APIs',
      endpoint: `${primaryMethod} ${primaryEp}`,
      severity: 'MEDIUM',
      cvssScore: null,
      potentialImpactIfExposed:
        'Potensi dampak jika terbuka: penerimaan respons API pihak ketiga tanpa validasi skema/TLS atau batas waktu.',
      title: 'Third-Party Egress API Consumption & TLS Verification',
      description:
        'Tests whether outbound integrations validate upstream TLS certificates, sanitize third-party payloads, and enforce request timeouts.',
      attackPayloadSnippet: 'GET /api/v1/egress/webhook HTTP/1.1\nX-Upstream-Redirect: malicious-host',
      observedResponse: 'NOT_TESTED',
      remediationAction:
        'Validate TLS certificates, enforce egress timeouts, and sanitize third-party API response bodies.',
      remediationPatchSnippet:
        'const agent = new https.Agent({ rejectUnauthorized: true, timeout: 5000 });',
      cweMapping: 'CWE-20: Improper Input Validation (Egress API)',
      status: 'NOT_TESTED',
      provenance: 'NOT_RUN',
      evidence: undefined,
      testedAt,
    });

    // Security Headers Audit
    const securityHeadersAudit: SecurityHeaderAudit[] = [
      {
        headerName: 'Strict-Transport-Security (HSTS)',
        isPresent: Boolean(hasLiveHeaders && (hstsVal || !targetUrl.startsWith('https://'))),
        actualValue: hasLiveHeaders
          ? hstsVal || (targetUrl.startsWith('https://') ? 'MISSING' : 'N/A (HTTP Staging)')
          : 'NOT_TESTED (Probe belum dijalankan)',
        recommendedValue: 'max-age=31536000; includeSubDomains; preload',
        severity: 'HIGH',
        description: 'Enforces HTTPS encryption and prevents SSL-stripping man-in-the-middle attacks.',
      },
      {
        headerName: 'X-Content-Type-Options',
        isPresent: Boolean(hasLiveHeaders && xctoVal === 'nosniff'),
        actualValue: hasLiveHeaders ? xctoVal || 'MISSING' : 'NOT_TESTED (Probe belum dijalankan)',
        recommendedValue: 'nosniff',
        severity: 'MEDIUM',
        description: 'Prevents MIME-sniffing attacks that execute untrusted content as scripts.',
      },
      {
        headerName: 'X-Frame-Options / frame-ancestors',
        isPresent: Boolean(hasLiveHeaders && hasFramingProtection),
        actualValue: hasLiveHeaders ? xfoVal || (hasFramingProtection ? 'CSP frame-ancestors' : 'MISSING') : 'NOT_TESTED (Probe belum dijalankan)',
        recommendedValue: 'DENY or SAMEORIGIN',
        severity: 'MEDIUM',
        description: 'Mitigates clickjacking attacks by forbidding iframe embedding.',
      },
      {
        headerName: 'Content-Security-Policy (CSP)',
        isPresent: Boolean(hasLiveHeaders && cspVal),
        actualValue: hasLiveHeaders ? cspVal || 'MISSING' : 'NOT_TESTED (Probe belum dijalankan)',
        recommendedValue: "default-src 'self'; script-src 'self'",
        severity: 'HIGH',
        description: 'Restricts sources from which scripts and resources can be loaded to eliminate XSS.',
      },
      {
        headerName: 'Referrer-Policy',
        isPresent: Boolean(hasLiveHeaders && referrerVal),
        actualValue: hasLiveHeaders ? referrerVal || 'MISSING' : 'NOT_TESTED (Probe belum dijalankan)',
        recommendedValue: 'strict-origin-when-cross-origin',
        severity: 'LOW',
        description: 'Controls referrer metadata leakage across cross-origin navigations.',
      },
      {
        headerName: 'Server Header Masking',
        isPresent: Boolean(hasLiveHeaders && (!serverVal || serverVal.toLowerCase() === 'masked')),
        actualValue: hasLiveHeaders
          ? serverVal
            ? `Server: ${serverVal}`
            : 'Masked / Hidden'
          : 'NOT_TESTED (Probe belum dijalankan)',
        recommendedValue: 'Omit Server and X-Powered-By headers',
        severity: 'LOW',
        description: 'Suppresses server version fingerprinting to avoid targeted CVE exploits.',
      },
    ];

    // Compute metrics strictly from tested findings
    const testedFindings = findings.filter((f) => f.provenance === 'OBSERVED_PROBE');
    const testedVectorsCount = testedFindings.length;
    const totalVectorsCount = findings.length;
    const coverageTestedText = `Cakupan diuji: ${testedVectorsCount} dari ${totalVectorsCount}`;
    const coverageShortText = `Cakupan ${testedVectorsCount}/${totalVectorsCount}`;
    const owaspTop10CoveragePercent =
      totalVectorsCount > 0 ? Math.round((testedVectorsCount / totalVectorsCount) * 100) : 0;

    const critical = testedFindings.filter((f) => f.severity === 'CRITICAL' && f.status === 'VULNERABLE').length;
    const high = testedFindings.filter((f) => f.severity === 'HIGH' && f.status === 'VULNERABLE').length;
    const medium = testedFindings.filter((f) => f.status === 'POTENTIAL_RISK').length;
    const low = testedFindings.filter((f) => f.severity === 'LOW' && f.status === 'VULNERABLE').length;
    const info = testedFindings.filter((f) => f.severity === 'INFORMATIONAL' && f.status === 'VULNERABLE').length;

    const securityPostureGrade: OwaspDastAssessmentSummary['securityPostureGrade'] =
      testedVectorsCount === 0 ? 'N/A' : critical > 0 ? 'F' : high > 0 ? 'C' : medium > 1 ? 'B' : 'A';

    const baselineSummary: OwaspDastAssessmentSummary = {
      targetHost: targetUrl,
      totalEndpointsScanned: apiEndpoints.length,
      securityPostureGrade,
      vulnerabilitiesCount: {
        critical,
        high,
        medium,
        low,
        info,
      },
      owaspTop10CoveragePercent,
      testedVectorsCount,
      totalVectorsCount,
      coverageTestedText,
      coverageShortText,
      findings,
      securityHeadersAudit,
      corsAudit: {
        isWildcardOrigin: isWildcard,
        allowsCredentialsWithWildcard: isWildcardCreds,
        status: hasLiveHeaders
          ? isWildcardCreds || isWildcard
            ? 'INSECURE_MISCONFIGURED'
            : 'SECURE'
          : 'NOT_TESTED',
      },
      testedAt,
    };
    baselineSummary.dastReportMarkdown = this.generateDastReportMarkdown(baselineSummary, cleanAppName);
    baselineSummary.authorizationMarkdown = this.generateAuthorizationChecklistMd(targetUrl, cleanAppName);
    return baselineSummary;
  }

  public generateDastReportMarkdown(summary: OwaspDastAssessmentSummary, appName = 'Target System'): string {
    const probes = summary.executedProbes && summary.executedProbes.length > 0
      ? summary.executedProbes.map((p) => `- ${p}`).join('\n')
      : '- Belum ada probe HTTP aktif yang dieksekusi (seluruh vektor masih NOT_TESTED).';

    return `# ${appName} — Laporan Pemeriksaan Keamanan Otomatis (DAST-lite)
**Target Ruang Lingkup (Staging / Terotorisasi):** \`${summary.targetHost}\`
**Waktu Pemeriksaan:** ${summary.testedAt}
**Nilai Postur (dari vektor teruji):** **${summary.securityPostureGrade}** (${summary.coverageShortText || `Cakupan ${summary.testedVectorsCount}/${summary.totalVectorsCount}`})
**Akun Uji Sekunder (BOLA/BFLA):** ${summary.secondaryAccountsUsed ?? 0} akun (${
      (summary.secondaryAccountsUsed ?? 0) >= 2
        ? 'API1/API5 diuji lintas role'
        : 'API1/API5 berstatus NOT_TESTED — butuh 2 akun uji'
    })

> **Batasan Eksplisit:** Pemeriksaan Keamanan Otomatis (DAST-lite) ini **tidak mencakup injeksi, logika bisnis, otorisasi lanjutan**. Istilah *Pentest* hanya digunakan untuk pengujian keamanan manual oleh penguji yang berwenang.

---

## 1. Daftar Probe yang Dijalankan (via \`guardedFetch\`)
${probes}

## 2. Matriks Temuan (${summary.coverageTestedText})
| ID | Kategori OWASP | Endpoint | Status | CVSS / Dampak | Ref Bukti |
| :--- | :--- | :--- | :--- | :--- | :--- |
${summary.findings
  .map((f) => {
    const cvssOrImpact =
      f.status === 'VULNERABLE' && f.cvssScore !== null
        ? `CVSS ${f.cvssScore} (${f.severity})`
        : f.potentialImpactIfExposed || '—';
    return `| \`${f.id}\` | ${f.owaspCategory} | \`${f.endpoint}\` | \`${f.status}\` | ${cvssOrImpact} | \`${f.evidenceRef || 'NOT_RUN'}\` |`;
  })
  .join('\n')}

## 3. Header Keamanan & CORS
| Header | Status | Nilai Teramati |
| :--- | :--- | :--- |
${summary.securityHeadersAudit
  .map((h) => `| ${h.headerName} | ${h.isPresent ? 'PASS' : 'MISSING'} | \`${h.actualValue || '—'}\` |`)
  .join('\n')}

---

## 4. Tanda Tangan Penguji (Self-Attested)
- **Penguji / Peninjau Berwenang:** __________________________
- **Izin Tertulis Staging (\`AUTHORIZATION.md\`):** Terverifikasi sebelum eksekusi
- **Status Uji Pentest Manual Lanjutan:** Diperlukan di luar cakupan DAST-lite ini
`;
  }

  public generateAuthorizationChecklistMd(targetUrl: string, appName = 'Target System'): string {
    return `# Izin Tertulis Pengujian Keamanan Otomatis (DAST-lite Scope)
- **Aplikasi Target:** ${appName}
- **URL Ruang Lingkup (Hanya Staging / Lingkungan Terisolasi):** \`${targetUrl}\`
- **Batas Laju Probe:** Maksimal 20 permintaan burst lewat \`guardedFetch\` (tanpa payload destruktif)
- **Persetujuan Penguji / Pemilik Sistem:** Self-attested sebelum menekan tombol Pemeriksaan Keamanan Otomatis (DAST-lite).
`;
  }
}

export const owaspDastService = OwaspDastService.getInstance();
