export interface FallbackExecutionOutput {
  status: 'SUCCESS' | 'RUNTIME_ERROR';
  stdout: string;
  stderr: string;
  exitCode: number;
  timeMs: number;
  memoryMb: number;
}

export function stripComments(code: string, lang: string): string;
export function checkBalancedBraces(src: string, lang?: string): string | null;
export function formatPrintf(fmt: string, args?: unknown[]): string;
export function evaluateFallbackCode(
  language: string,
  sourceCode: string,
  stdin?: string
): FallbackExecutionOutput;
