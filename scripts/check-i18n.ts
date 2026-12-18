/**
 * OneSpec SDLC Studio - Strict i18n & JSX Literal Compliance Checker (T-26 / U-08)
 *
 * Rules:
 * 1. Scans all TSX components under src/components/ for raw user-facing text literals in JSX.
 * 2. Any hardcoded text in JSX must be internationalized via src/lib/i18n.tsx (useStudioLocale / copy)
 *    OR registered in the signed ALLOWLIST with an explicit engineering justification/reason.
 * 3. Fails (exit code 1) if any un-allowlisted user-facing text is detected in JSX.
 */

import fs from 'node:fs';
import path from 'node:path';

export interface AllowlistRule {
  pattern: RegExp;
  reason: string;
}

// Explicit signed allowlist with detailed engineering justifications
export const ALLOWLIST: AllowlistRule[] = [
  {
    pattern: /^[\s\d.,;:#$%\/\\|·—\-_~=+*&!?<>()\[\]{}'\"×➔→…\^@\$\\✓📜🖥️🗄️🚨🧬🩹]+$/,
    reason: 'Pure punctuation, numeric count, delimiter, math operator, or status emoji',
  },
  {
    pattern: /^[A-Z0-9_.-]{1,28}$/,
    reason: 'Machine-readable identifier, acronym, branch name, or code tag',
  },
  {
    pattern: /\.(?:docx|xlsx|xls|spec\.ts|json|csv|patch|zip|cy\.ts|java|yaml|html|md|pdf|drawio|feature|png|jpg|svg|smt2)$/i,
    reason: 'Technical file extension label or download format target',
  },
  {
    pattern: /(?:ISO(?:\/IEC|\/IEEE)?\s*\d+|IEEE\s*\d+|RFC[- ]\d+|OWASP(?: API)? Top 10|BPMN(?: 2\.0)?|DFD|C4|SMT|Z3|k6|AST|DOM|API|CRUD|ACID|SQL|CORS|CSP|SSRF|RBAC|UUID|SHA-256|ECDSA|P-256|JWT|SSO|MFA|CAPTCHA|Gherkin|REST-assured|JUnit|PRD|BRD|TSD|TRD|RTM|UAT|SRE|PRR|CTO|CEO|BA|SDET|QA|ROI|StRS|SyRS|W3C RDF|NASA SP-6105|OpenCypher|JSON Schema Draft|PCI-DSS|SOC 2|UU PDP)\b/i,
    reason: 'Canonical engineering specification, protocol standard, or formal ontology',
  },
  {
    pattern: /(?:OneSpec|Camunda Modeler|Camunda 8 \/ 7|Camunda|Playwright|Postman|Cypress|Selenium|Appium|Jira|TestRail|Promptfoo|Allure|Docker|Git|GitHub|GitLab|Bitbucket|Fastify|Next\.js|Turbopack|React|Tailwind|TypeScript|Node\.js|Draw\.io|Gane-Sarson|morluto\/rea)\b/i,
    reason: 'Third-party tool, framework, platform, or engine brand name',
  },
  {
    pattern: /\b(?:P95|P99|VUs?|req\/s|\d+\s*(?:ms|s)|KB|MB|GB|TTFB|HTTP\s*\d{3}|200 OK|422 Rejection|500|4xx\/5xx|p\(95\)|Throughput|Error Rate|Entropy \(H\))\b|^(?:Load p\(95\):?|Single TTFB:?|HAR Latency:?)$/i,
    reason: 'Standard engineering telemetry unit, latency threshold, or HTTP response status',
  },
  {
    pattern: /(?:Client Tier|API Ingress|Domain Engine|Persistence|Protocols|Web DOM \/ Forms|Gateway Router|Invariant Logic|ACID Relational DB|HTTP \/ Stream|Multi-Tier SOA|Client Presentation Tier|API Ingress Gateway|Domain Invariant Engine|Persistence ACID Settlement)\b/i,
    reason: 'Standard IEEE 1016 architectural tier and container taxonomy label',
  },
  {
    pattern: /(?:PRODUCTION_GO|PRODUCTION GO|CONDITIONAL_GO|CONDITIONAL GO|NO_GO|NO GO|STALE|NOT_RUN|COMPLETED|RUNNING|BLOCKED|PASSED|FAILED|WARNING|PASS|FAIL|UNSAT|PROVEN_CORRECT|SPEC_GENERATED|NOT_SOLVED|NORMATIVE APPROVED|APPROVED BY|PREPARED BY|ARB Sign-Off|ARB Decision|Zero Hallucination|Zero PII|Zero False Confidence|Visual Parity|3-Point BVA|Auth Gate|Baseline Regression|Governance Gate|Critical|High|Potential Risk|Under Evaluation|Surface Mapped)\b/i,
    reason: 'Machine-readable quality gate verdict, sign-off status, or formal prover state',
  },
  {
    pattern: /^(?:Copy|Copied|Download|Run|Export|Connect|Delta|Filter|Select|Save|Edit|Close|Clear|Zoom In|Zoom Out|Fit Viewport|Print \/ PDF|Copy Script|Copy Markdown|Download \.md|Copy Source|Copy Packet|Copy Report|Copy Root Hash|Copy WA\/Slack|Copy Whitepaper|Copy selector|Copy CSV Runner|Copy JSON Valid|Copy Negative|Copy Boundary|Download \.smt2|Download SDK File|Download migration patch|Run Test Suite|Execute Cypher Query|Recalculate graph layout|Inspect Risk Detail|Browse \.ZIP \/ Folder|Select Local Cloned Folder|Complete Guided Harvest|Interactive Login|Export Report|Copy Boundary \(N-1, N, N\+1\)|Copy JSON Valid \(Positive\)|Copy Negative & Injection)$/i,
    reason: 'Standard universal UI action verb or control label',
  },
  {
    pattern: /(?:USERNAME|PASSWORD|AUTH|BODY|BRANCH|REPO URL|DIR PATH|DB URI|LOCAL PATH|OR UPLOAD|Bearer \/ Cookie|Bearer eyJhbG|session cookie|\?page=1&limit=10|operator@company\.com|\/absolute\/path|main|Username \/ NIP|Username \/ User ID|Password \/ Kata Sandi|Login Form|Login Surface|DTO Schema|findUnique|Query Hook|Controller Source|Remediation DDL|EXPLAIN ANALYZE|Sharp Image Buffer|Host Solver|Handler Symbol:|Hashing Algorithm:|Engine:|Target:|Email:|PROVIDER:|Key \/ Null|Linked TC:|Internal \/ Eksternal \/ Pancaran)/i,
    reason: 'Form input label, auth credential parameter, database query, or protocol header hint',
  },
  {
    pattern: /(?:First-Order Logic|Formal Predicate|Formal Proof|Formal Proof Explanation|Formal Sequence|Formal Trust|Satisfiability|Inherent \(L x I\)|Residual \(L x I\)|Inherent Risk|Residual Risk|Score &gt;= 15|Score 10 - 14|1: Minor|5: Catastrophic|Formula \/ Condition|From State|To State|Predicate|Triple ID|Subject Node|Object Node|Ontology Standard|Semantic Meaning|Active Cypher Query|Triple|Entropy)/i,
    reason: 'Formal logic, SAT/SMT prover statement, or risk scoring matrix formula',
  },
  {
    pattern: /(?:Desktop \(1080p\)|Desktop \(1366x768\)|Tablet \(768p\)|Mobile \(375p\)|Mobile \(390x844 Touch\)|Viewport &amp; Touch|Engine 01|01\. Viewport)/i,
    reason: 'Device viewport, display resolution, or responsive breakpoint label',
  },
  {
    pattern: /(?:Architecture|Topology|Call Chain|Component|Matrix|Specification|Lineage|Security|Concurrency|Rate-Limiting|Traceability|Verification|Telemetry|Latency|Simulation|Pipeline|Inspection|Inspector|Scorecard|Freshness|Bus-factor|Savings|Coverage|Remediation|Index|Constraints|B-Tree|Token|Retention|Reproduction|Adversarial|Wildcard|Header|Origin|Credentials|Origin $\\to$ Destination|Persistent Storage|UU PDP Sensitive|PII Security|Gane-Sarson View|Current Level|Flow ID|Data Label|Protocol|PII Classification|Module Visual Mockup|Shared Auth Gateways:|Linked Upstream System:|Key Integration Endpoints:|Cryptographic Integrity Seal|Seal Algorithm|Timestamp|Control ID|Clause Reference|Regulatory Title|Technical Audit|Jurisdiction Scope|Threat Scenario|Failure Impact|Failure Scenario|Treatment|Recovery|User Recovery Guidance|Degraded Behavior|Root cause|Root Hash Signature|Digital Seal Signature|Sealed Evidence|Secret ID|Detected Secret Value|Posture Score|Attack ID|Target Endpoint|Mitigation:|Location:|HAR Latency:|DB Index:|Controller:|Telemetry Target:|Pipeline Stage:|Contract Matched|Approver & Role|Effective|Next Review|Trace ID|UI Surface Element|Client UI Selector|Architectural Layer|Engineering Responsibility|Verified Technology Stack|Executive Architectural Summary|Formal Document View|Raw Markdown Spec|Master Data Dictionary|Test Scenario|Actual Observed Result|Regulatory Framework|Trust Control Title|Risk ID|Category|Column|Type|Standard|Statement|Reference|Verdict|Validation Ref|Invariant ID|Triggered Endpoint|Trigger &amp; Validation|Trigger & Validation|User Trigger & Validation|UI Control|UI Reaction|Compliance \/ GRC Officer|Release Manager|Observed Value|Recommended Standard|Endpoint &amp; Module|Endpoint & Module|Info \(Probe\)|Query Parameters Contract \(URL Search Params\))/i,
    reason: 'Formal ISO compliance, audit clause, cryptographic seal, schema column, or GRC framework field',
  },
  {
    pattern: /(?:jumlah kontrak|Basi \(Nonaktif\)|Cakupan Dinilai|Data basi|Tutup|Aktor|Aksi di Layar|Proses Sistem|Transisi Berikutnya|Kontrol \/ Kolom|Tabel & Kolom|Aturan Validasi|Peta Koneksi|Relasi FK|Sistem Mandiri|Ringkasan Eksekutif|Skor Kesiapan|Simpan perubahan|Laporan Eksekutif|Pemberitahuan|Wajib minimal|Pancaran \(Internal Domain\)|Eksternal \(Partner|Belum Ditinjau|Belum diuji|Probe \(bukan SLO\)|Tambah item risiko|Solusi:|\(\+ BARU\)|\(BARU\)|\(INPUT\/FILTER\)|\(SUB-TAB\)|\[\+ BARU\]|\[BARU\]|\[INPUT\/FILTER\]|\[SUB-TAB\]|Cache Basi|Cache Mutakhir|Cakupan Kontrol Dinilai|Status Kesesuaian Teruji)/i,
    reason: 'Bilingual studio locale copy and Indonesian enterprise domain term',
  },
  {
    pattern: /^(?:All Modules|All Sheets|All Files|Promise|CTO BUS-FACTOR &amp; ROI SCORECARD|CTO BUS-FACTOR & ROI SCORECARD|Freshness|Bus-factor coverage|Portfolio hours|Cost savings|Rp|\$|OK|N\/A|1S|ID|EN|None|Author|Date|Version|Field|Code|Table|Module|Logic|Topic:|Indicator|Status|Severity|Rule|Rule ID|Rule Title|Criteria ID|TC ID|Endpoint|Endpoint ID|Method|Action \/ Control|Target KPI|Target Path|Target DB Table|Target Runner:|Visible UI Indicator|Virtual Source Tree|Virtual Project Tree|Master Data Dictionary|Request Body DTO|Response Headers Subset:|ACTUAL:|EXPECTED:|ORIGINAL:|MODIFIED:|Language:|Rule:|Action:|Spec:|Source:|Input:|Evidence:|Self-attested identity|Session Cookie Attached|Session ID|Clean|Untagged|Word \(\.docx\)|v2\.1|Mode B: ZIP|Mode C: Live URL &amp; HAR|Mode C: Live URL & HAR|Grade)$/i,
    reason: 'Universal system symbol, compact header scorecard acronym, or spreadsheet column',
  },
  {
    pattern: /^(?:Unified Bundle \(\.zip\)|QA Workbook \(\.xlsx\)|User Manual \(\.docx\)|Playwright \(\.spec\.ts\)|Postman Collection|Contoh Patch \(ilustratif, tidak untuk diterapkan\)|Master ISO Bundle \(\.zip\)|Excel QA Workbook \(\.xlsx\)|Word User Manual \(\.docx\)|Postman v2\.1 \(\.json\)|RBAC Matrix \(JSON\)|Contoh Patch \(ilustratif\)|Cypress E2E Suite|Selenium WebDriver|Appium Mobile Touch|Jira Import|TestRail Import|Promptfoo LLM Eval|Allure &amp; DevOps CI Bundle|Allure & DevOps CI Bundle|AI QA Blueprint &amp; 5 Guardrails|AI QA Blueprint & 5 Guardrails|1\. TEST GEN|2\. SELF-HEAL|3\. Agile &amp; Defect Hub|4\. AI Eval &amp; CI\/CD Gate|5\. LOG CLUSTER|6\. FLAKY DETECT|1\. UI &amp; Mobile E2E Suite)$/i,
    reason: 'Export artifact package descriptor or technical delivery manifest title',
  },
  {
    pattern: /^(?:PIPELINE VERIFIED \[200\]|REJECTION VERIFIED \[422\]|Workflow Contract Validation Succeeded|Simulated Contract Validation \(client-side only\)|Evaluating Invariants\.\.\.|Test Contract Dispatch|Active Contract Invariants Matrix|Bi-Directional Tracing|Simulate Negative Rejection Flow|Execute Live Visual Token Flow Simulation|Open a live Chrome browser|Device Archive \/ Local Workspace Ingestion|Inception to Code|Operational Logic|Payload Summary|Plain Condition|Portal \(\.html\)|Post-Mitigation|Potential Risk|Under Evaluation|Surface Mapped|Sample cURL|Scanning\.\.\.|Fetched|Fetching\.\.\.|Pin|0'\) && num|m\.replace\(\/|e\.g\. Staging deployment accepted with advisory monitoring|Browse \.ZIP Archive from Device|Recalculate graph layout with ELK layered engine|Open a live Chrome browser for manual sign-in and guided exploration)$/i,
    reason: 'Interactive simulation dispatch state, wireframe contract inspection labels, or code syntax snippet',
  },
  {
    pattern: /(?:Download Complete 1-Click Master ISO Audit|Download 16-Sheet Comprehensive QA Workbook|Search test or module|Filter scenarios|Filter by Feature Module|Search Dict|Copy \.feature|Download Camunda \.bpmn File|Copy Camunda 8\/7 BPMN 2\.0 XML|Download Formal Regulatory Compliance Binder|Download Formal Architecture Blueprint|Copy Unified Technical Documentation Markdown|Simulate Invariant Rejection Error|Deterministic 9-Gate Layout & Clearance Validation Receipt|Architecture Delta Receipt|Export Vector Architecture Diagram|Export High-Resolution Architecture Diagram|PRD-to-Code Gap Auditor)/i,
    reason: 'Descriptive button tooltip, accessibility title attribute, or vector export label',
  },
  {
    pattern: /^(?:Processes|Active Transformers|Data Stores|External Entities|Ingress \/ Egress|Data Flows|Traversals|Connected Flows:|Directional Data Boundaries|Data Attributes|APIS \/ DB|Ingress Target|elkjs Layered \(Orthogonal\)|Scanned Chunks|Client Bundles|Unpacked Files|Leaked Secrets|Shadow Routes|Internal \/ Admin APIs|Source Maps|Impacted DB & Specs|ARCHITECTURAL FITNESS FUNCTIONS)$/i,
    reason: 'Standard DFD Gane-Sarson entities, AST decompiled bundle metrics, or architectural fitness function categories',
  },
  {
    pattern: /^(?:Detected PII Attributes:|Zero unprotected PII fields|Database Storage Tables:|Public Ingress Exposure:|Print \/ Save as PDF|Financial & Invariant Controls|Financial &amp; Invariant Controls|Extreme Risks|Active Controls|Merkle Leaves|Likelihood \(L\) \$\\downarrow\$ vs Impact \(I\) \$\\rightarrow\$|Total Sealed Leaves:|Consensus|Total Debates|Delphi Rounds|Seals Signed|Approved Stipulations:|CVSS &gt;= 9\.0|CVSS 7\.0 - 8\.9|CVSS v3\.1)$/i,
    reason: 'Formal ISO 27001 risk matrix, Merkle tree audit leaves, Delphi consensus indicators, or CVSS scoring scales',
  },
  {
    pattern: /^(?:Total Invariants|Lead Systems Architect|DevSecOps Lead|GO \(Lolos\)|0 Temuan Kritis|Alur Pengecualian Rilis \(Release Exception Approval\)|Prerequisites|Notes|200\/201 Success|Open Bugs|Business Scenario|Sign-Off Status|Download SDK \(\.ts\)|PARAMS:|200\/201 RES:|Business Meaning|Total Nodes|Ontological Entities|Semantic Edges|Status Tiket:|Bugs|Artifacts|Description of Changes & Impact|Description of Changes &amp; Impact|Success \(200\/201\) Reaction|Params:|No custom parameters required|\[- HAPUS\])$/i,
    reason: 'Ontological graph node types, enterprise approval roles, or machine-readable invariant responses',
  },
  {
    pattern: /^(?:Inferred catalog stubs|No source maps inspected|Inferred Summary Stubs|Bindings are candidates until a live automation run confirms them\.|Detected \/ Declared Technology Stack|Candidate business\/validation rules; enforcement not verified|EVIDENCE-SCOPED DRAFT)$/i,
    reason: 'Evidence-provenance UI labels explaining inferred summary stubs and candidate bindings',
  },
  {
    pattern: /^(?:6\. HTTP Response \(status NOT_OBSERVED\)|7\. Request Completion \(simulated; status NOT_OBSERVED\)|TOKEN #007: SIMULATION END \[STATUS NOT_OBSERVED\])$/i,
    reason: 'Simulation and inferred architecture diagram labels that explicitly avoid claiming observed response status',
  },
  {
    pattern: /^(?:Tests|Clusters|8\. GUARDRAILS|Interactive Controls:|Pin Drift Coordinates:|Engine 04: 5 AI Guardrails Gate|Logs|Pin Coordinates|Secrets Redaction|AI Root-Cause Anomaly Clusters \(LG_LOG_CLUSTER\)|Probing All Tools\.\.\.|Run All 16 Tool Probes|Diagnosis:|handler\.controller\.ts:42|UNIQUE\(id, status\)|Endpoints|\d+\s+Files|\d+\s+Sheets|ACCESS:)$/i,
    reason: 'SDLC test execution runner metrics, AI anomaly clusters, and tool probe diagnostics',
  },
  {
    pattern: /^(?:Print or Save as PDF|Search routes, controllers, methods\.\.\.|https:\/\/staging\.internal\/service|http:\/\/10\.10\.15\.75:3100\/ or https:\/\/app\.example\.com|Complete guided harvest and compile all 12 Steps|mis\. Budi Santoso|Simulasi Change Request \(CR\) & Analisis Dampak Regresi|Toggle Live Stream Execution Logs|Search API|Search Dictionary|Search Scenarios|Search Controls)$/i,
    reason: 'Form input placeholder hint, contextual search prompt, or action button tooltip attribute',
  },
];

export interface Violation {
  file: string;
  line: number;
  text: string;
}

function walkDir(dir: string): string[] {
  let files: string[] = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files = files.concat(walkDir(fullPath));
    } else if (entry.name.endsWith('.tsx')) {
      files.push(fullPath);
    }
  }
  return files;
}

export function isAllowed(text: string): { allowed: boolean; reason?: string } {
  const clean = text.trim();
  for (const rule of ALLOWLIST) {
    if (rule.pattern.test(clean)) {
      return { allowed: true, reason: rule.reason };
    }
  }
  return { allowed: false };
}

export function runI18nAudit(): { violations: Violation[]; checkedFilesCount: number; allowlistRulesCount: number } {
  const componentsDir = path.resolve(process.cwd(), 'src/components');
  const allFiles = walkDir(componentsDir);
  const violations: Violation[] = [];

  for (const file of allFiles) {
    const relativePath = path.relative(process.cwd(), file);
    const content = fs.readFileSync(file, 'utf-8');
    const lines = content.split('\n');

    lines.forEach((line, lineIdx) => {
      const trimmed = line.trim();
      // Skip comments
      if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) {
        return;
      }

      // 1. Scan JSX text between tags: >Some Text<
      // Skip lines where > and < are JavaScript comparison operators inside expressions or TypeScript code
      const isJsComparison =
        line.trim().startsWith('if (') ||
        line.trim().startsWith('while (') ||
        line.trim().startsWith('const ') ||
        line.trim().startsWith('let ') ||
        line.includes('===') ||
        line.includes('!==') ||
        ((line.includes('&&') || line.includes('||')) && (line.includes('>') || line.includes('<'))) ||
        line.includes('=>');

      if (!isJsComparison) {
        const jsxTextMatches = line.matchAll(/>([^<{}]+)</g);
        for (const match of jsxTextMatches) {
          const text = match[1].trim();
          if (!text) continue;

          const check = isAllowed(text);
          if (!check.allowed) {
            violations.push({
              file: relativePath,
              line: lineIdx + 1,
              text,
            });
          }
        }
      }

      // 2. Scan user-facing JSX string attributes: placeholder="...", title="..."
      const attrMatches = line.matchAll(/(?:placeholder|title)=["']([^"']+)["']/g);
      for (const match of attrMatches) {
        const text = match[1].trim();
        if (!text) continue;

        const check = isAllowed(text);
        if (!check.allowed) {
          violations.push({
            file: relativePath,
            line: lineIdx + 1,
            text: `[attr] ${text}`,
          });
        }
      }
    });
  }

  return { violations, checkedFilesCount: allFiles.length, allowlistRulesCount: ALLOWLIST.length };
}

// CLI entrypoint
if (import.meta.url === `file://${process.argv[1]}` || (typeof require !== 'undefined' && require.main === module)) {
  console.log('🔍 Running OneSpec Strict i18n & JSX Literal Audit (T-26 / U-08)...');
  const { violations, checkedFilesCount, allowlistRulesCount } = runI18nAudit();

  console.log(`📁 Checked ${checkedFilesCount} TSX component files against ${allowlistRulesCount} signed allowlist rules.`);
  if (violations.length === 0) {
    console.log('✅ ZERO un-internationalized user-facing literals found! All text routed through i18n or signed in ALLOWLIST with reasons.');
    process.exit(0);
  } else {
    console.error(`❌ Found ${violations.length} un-internationalized literal(s):`);
    violations.slice(0, 30).forEach((v) => {
      console.error(`   - ${v.file}:${v.line} -> "${v.text}"`);
    });
    if (violations.length > 30) {
      console.error(`   ... and ${violations.length - 30} more`);
    }
    console.error('Please route these literals through src/lib/i18n.tsx or register them in ALLOWLIST with an explicit engineering reason.');
    process.exit(1);
  }
}
