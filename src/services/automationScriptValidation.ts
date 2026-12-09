import { stripTypeScriptTypes } from 'node:module';

export type AutomationScriptValidation = 'SYNTAX_OK' | 'SYNTAX_FAILED' | 'TEMPLATE_UNVALIDATED' | 'EXECUTED_OK' | 'EXECUTED_FAILED';

export function validateTypeScriptSyntax(source: string, filename = 'generated.ts'): AutomationScriptValidation {
  try {
    stripTypeScriptTypes(source, { mode: 'strip', sourceUrl: filename });
    return 'SYNTAX_OK';
  } catch {
    return 'SYNTAX_FAILED';
  }
}

export function getRuntimeScriptValidation(
  source: string,
  filename: string,
  tool: 'typescript' | 'javascript' | 'java' | 'appium',
): AutomationScriptValidation {
  if (tool === 'java' || tool === 'appium') return 'TEMPLATE_UNVALIDATED';
  return validateTypeScriptSyntax(source, filename);
}
