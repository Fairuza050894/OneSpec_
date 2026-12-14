type NodeBuiltinLoader = <T>(id: string) => T | undefined;

function getNodeBuiltin<T>(id: string): T | undefined {
  if (typeof window !== 'undefined' || typeof process === 'undefined') return undefined;
  const loader = (process as unknown as { getBuiltinModule?: NodeBuiltinLoader }).getBuiltinModule;
  return typeof loader === 'function' ? loader<T>(id) : undefined;
}

export type AutomationScriptValidation =
  | 'SYNTAX_OK'
  | 'SYNTAX_FAILED'
  | 'TEMPLATE_UNVALIDATED'
  | 'EXECUTED_OK'
  | 'EXECUTED_FAILED';

export type ScriptValidationTool =
  | 'typescript'
  | 'javascript'
  | 'json'
  | 'yaml'
  | 'java'
  | 'appium';

export interface ValidateGeneratedScriptOptions {
  javacBinary?: string;
}

function validateYamlStructure(source: string): AutomationScriptValidation {
  const lines = source.split(/\r?\n/);
  if (!lines.some((l) => l.trim() && !l.trim().startsWith('#'))) return 'SYNTAX_FAILED';
  let braceBalance = 0;
  let bracketBalance = 0;
  for (const rawLine of lines) {
    if (/^\t+/.test(rawLine)) return 'SYNTAX_FAILED';
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed === '---' || trimmed === '...') continue;
    for (const ch of trimmed) {
      if (ch === '{') braceBalance += 1;
      else if (ch === '}') braceBalance -= 1;
      else if (ch === '[') bracketBalance += 1;
      else if (ch === ']') bracketBalance -= 1;
      if (braceBalance < 0 || bracketBalance < 0) return 'SYNTAX_FAILED';
    }
    const clean = trimmed.replace(/^-\s*/, '');
    if (!clean) continue;
    if (!clean.includes(':') && !trimmed.startsWith('-') && !trimmed.startsWith('|') && !trimmed.startsWith('>')) {
      // Allow multiline scalar continuation only when indented
      if (!/^\s+/.test(rawLine)) return 'SYNTAX_FAILED';
    }
  }
  return braceBalance === 0 && bracketBalance === 0 ? 'SYNTAX_OK' : 'SYNTAX_FAILED';
}

function validateJavaSyntax(source: string, filename: string, javacBinary = 'javac'): AutomationScriptValidation {
  const childProcess = getNodeBuiltin<typeof import('node:child_process')>('node:child_process');
  const fs = getNodeBuiltin<typeof import('node:fs')>('node:fs');
  const os = getNodeBuiltin<typeof import('node:os')>('node:os');
  const path = getNodeBuiltin<typeof import('node:path')>('node:path');
  if (!childProcess || !fs || !os || !path) return 'TEMPLATE_UNVALIDATED';

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-javac-'));
  const baseName = path.basename(filename || 'ApiContractTest.java').replace(/[^a-zA-Z0-9_.-]/g, '_') || 'ApiContractTest.java';
  const javaFile = path.join(dir, baseName);
  try {
    fs.writeFileSync(javaFile, source, 'utf8');
    childProcess.execFileSync(javacBinary, ['-Xlint:none', '-proc:none', '-d', dir, javaFile], {
      encoding: 'utf8',
      timeout: 8000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return 'SYNTAX_OK';
  } catch (error) {
    const err = error as NodeJS.ErrnoException & { stderr?: string | Buffer; stdout?: string | Buffer };
    if (err.code === 'ENOENT') return 'TEMPLATE_UNVALIDATED';
    const stderr = `${err.stderr ? String(err.stderr) : ''}\n${err.stdout ? String(err.stdout) : ''}`;
    if (/(expected|illegal start|unclosed|reached end of file|class, interface, enum, or record expected|not a statement)/i.test(stderr)) {
      return 'SYNTAX_FAILED';
    }
    if (/(package .* does not exist|cannot find symbol)/i.test(stderr)) {
      return 'TEMPLATE_UNVALIDATED';
    }
    return 'SYNTAX_FAILED';
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export function validateGeneratedScript(
  source: string,
  filename: string,
  tool: ScriptValidationTool,
  options: ValidateGeneratedScriptOptions = {}
): AutomationScriptValidation {
  if (tool === 'appium') return 'TEMPLATE_UNVALIDATED';
  if (tool === 'java') return validateJavaSyntax(source, filename, options.javacBinary || 'javac');
  try {
    if (tool === 'typescript' || tool === 'javascript') {
      const nodeModule = getNodeBuiltin<typeof import('node:module')>('node:module');
      if (!nodeModule?.stripTypeScriptTypes) return 'TEMPLATE_UNVALIDATED';
      if (tool === 'typescript') {
        nodeModule.stripTypeScriptTypes(source, { mode: 'strip', sourceUrl: filename });
      } else {
        const stripped = nodeModule.stripTypeScriptTypes(source, { mode: 'strip' });
        if (stripped !== source) return 'SYNTAX_FAILED';
      }
    }
    else if (tool === 'json') JSON.parse(source);
    else if (tool === 'yaml') return validateYamlStructure(source);
    return 'SYNTAX_OK';
  } catch {
    return 'SYNTAX_FAILED';
  }
}
