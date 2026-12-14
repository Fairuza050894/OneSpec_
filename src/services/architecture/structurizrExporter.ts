import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { StructurizrValidationResult } from './structurizrExporterClient';

export {
  type StructurizrValidationStatus,
  type StructurizrValidationResult,
  exportStructurizrDsl,
  exportErdMetadataJson,
  exportErdMermaid,
  exportErdDdl,
} from './structurizrExporterClient';

export function validateStructurizrDsl(
  dsl: string,
  options: { binaryPath?: string } = {}
): StructurizrValidationResult {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-structurizr-'));
  const dslPath = path.join(dir, 'workspace.dsl');
  try {
    fs.writeFileSync(dslPath, dsl, 'utf8');
    execFileSync(options.binaryPath || 'structurizr-cli', ['validate', '-workspace', dslPath], {
      encoding: 'utf8',
      timeout: 10_000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { status: 'DSL_VALID' };
  } catch (error) {
    const err = error as NodeJS.ErrnoException & { stderr?: string | Buffer; stdout?: string | Buffer };
    if (err.code === 'ENOENT') {
      return {
        status: 'DSL_GENERATED_UNVALIDATED',
        details: 'structurizr-cli not installed on host; DSL syntax was not externally validated.',
      };
    }
    const output = `${err.stderr ? String(err.stderr) : ''}\n${err.stdout ? String(err.stdout) : ''}`.trim();
    return {
      status: 'DSL_INVALID',
      details: (output || err.message).slice(0, 1000),
    };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
