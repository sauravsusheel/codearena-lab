import { getCodeArenaAuthHeaders } from './codeArenaApi';
import { evaluateFallbackCode } from './fallbackEvaluator.mjs';

const CODEARENA_API = (import.meta as any).env?.VITE_CODEARENA_API_URL || '/api-proxy';

export type ExecutionMode = 'docker' | 'native' | 'fallback' | 'sandbox-iframe';

export interface ExecutionRuntimeMeta {
  executionMode: ExecutionMode;
  executionLabel: string;
  fallbackReason?: string | null;
  image?: string | null;
}

export interface ExecutionResult extends ExecutionRuntimeMeta {
  stdout: string;
  stderr: string;
  exitCode: number;
  timeMs: number;
  memoryMb: number;
}

export type InputPromptHandler = (promptText: string) => Promise<string>;
export type OutputHandler = (chunk: string, isError?: boolean) => void;

export interface InteractiveSession {
  sendInput: (input: string) => Promise<void>;
  stop: () => Promise<void>;
  isNative: boolean;
}

async function authenticatedJson(path: string, options: RequestInit = {}) {
  const headers = getCodeArenaAuthHeaders((options.headers || {}) as Record<string, string>);
  const response = await fetch(`${CODEARENA_API}${path}`, { ...options, headers });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body?.error || `CodeArena API ${response.status}`);
  return body;
}

const JUDGE0_LANG_MAP: Record<string, number> = {
  python: 71,
  java: 62,
  c: 50,
  cpp: 54,
  javascript: 63,
  php: 68,
  r: 80,
  sql: 82,
  sqlite: 82,
  html: 63,
  css: 63,
};

let cachedDockerStatus: { checkedAt: number; enabled: boolean; reachable: boolean } = {
  checkedAt: 0,
  enabled: false,
  reachable: false,
};

export async function probeExecutionBackendHealth(): Promise<{ dockerEnabled: boolean; reachable: boolean }> {
  if (Date.now() - cachedDockerStatus.checkedAt < 10_000) {
    return { dockerEnabled: cachedDockerStatus.enabled, reachable: cachedDockerStatus.reachable };
  }
  try {
    const res = await fetch(`${CODEARENA_API}/api/health`, { signal: AbortSignal.timeout(1200) });
    if (res.ok) {
      const h = await res.json();
      cachedDockerStatus = {
        checkedAt: Date.now(),
        enabled: Boolean(h?.docker && h?.dockerDaemon),
        reachable: true,
      };
      return { dockerEnabled: cachedDockerStatus.enabled, reachable: true };
    }
  } catch {}
  cachedDockerStatus = { checkedAt: Date.now(), enabled: false, reachable: false };
  return { dockerEnabled: false, reachable: false };
}

export class CodeExecutionService {
  public static async executeWithJudge0(
    languageId: number,
    sourceCode: string,
    stdin: string = '',
    onChunk: OutputHandler,
    onExit: (exitCode: number, timeMs: number, meta?: ExecutionRuntimeMeta) => void
  ): Promise<InteractiveSession> {
    const startTime = performance.now();
    let aborted = false;

    (async () => {
      try {
        const res = await fetch(`${CODEARENA_API}/api/execute`, {
          method: 'POST',
          headers: getCodeArenaAuthHeaders(),
          body: JSON.stringify({ source_code: sourceCode, language_id: languageId, stdin })
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || `Execution failed (${res.status})`);
        }
        const { token } = await res.json();
        onChunk(`[System] Job queued in sandbox (Token: ${token.slice(0, 8)}...)\n`);

        let attempts = 0;
        let delay = 350;
        while (attempts < 30 && !aborted) {
          attempts++;
          await new Promise(r => setTimeout(r, delay));
          delay = Math.min(1200, delay * 1.2);
          if (aborted) return;

          const pollRes = await fetch(`${CODEARENA_API}/api/execute/${token}`);
          if (!pollRes.ok) throw new Error('Poll status error');
          const data = await pollRes.json();
          if (data.statusId === 1 || data.statusId === 2) continue;

          if (data.compileOutput) onChunk(`--- Compile Output ---\n${data.compileOutput}\n`, true);
          if (data.stdout) onChunk(data.stdout, false);
          if (data.stderr) onChunk(data.stderr, true);

          const exitCode = data.exitCode ?? (data.statusId === 3 ? 0 : 1);
          const timeMs = data.timeMs || Math.round(performance.now() - startTime);
          onExit(exitCode, timeMs, {
            executionMode: 'fallback',
            executionLabel: 'Server Sandbox Queue',
            fallbackReason: 'Docker Daemon Offline',
          });
          return;
        }
        if (!aborted) throw new Error('Sandbox worker timeout (>15s)');
      } catch (err: any) {
        if (!aborted) {
          const fallback = evaluateFallbackCode(String(languageId), sourceCode, stdin);
          if (fallback.stdout) onChunk(fallback.stdout, false);
          if (fallback.stderr) onChunk(fallback.stderr, true);
          onExit(fallback.exitCode, fallback.timeMs || Math.round(performance.now() - startTime), {
            executionMode: 'fallback',
            executionLabel: 'Client Mock Fallback',
            fallbackReason: err?.message || 'Backend Unreachable',
          });
        }
      }
    })();

    return {
      isNative: false,
      sendInput: async () => {},
      stop: async () => {
        aborted = true;
        onChunk('\n[System] Execution halted by student.\n');
        onExit(130, Math.round(performance.now() - startTime), {
          executionMode: 'fallback',
          executionLabel: 'Execution Halted',
        });
      }
    };
  }

  public static async startInteractiveSession(
    lang: string,
    code: string,
    initialStdin: string = '',
    onChunk: OutputHandler,
    _onPromptInput: InputPromptHandler,
    onExit: (exitCode: number, timeMs: number, meta?: ExecutionRuntimeMeta) => void
  ): Promise<InteractiveSession> {
    const startTime = performance.now();

    // Web preview languages render cleanly inside isolated srcDoc iframe
    const lowerLang = String(lang || '').toLowerCase();
    if (lowerLang === 'html' || lowerLang === 'css') {
      const webRes = evaluateFallbackCode(lowerLang, code, initialStdin);
      if (webRes.stdout) onChunk(webRes.stdout, false);
      onExit(0, webRes.timeMs, {
        executionMode: 'sandbox-iframe',
        executionLabel: 'Isolated Web Sandbox (srcDoc)',
        fallbackReason: null,
      });
      return { isNative: false, sendInput: async () => {}, stop: async () => {} };
    }

    // 1. Live streaming Docker TTY session when Docker daemon is running and no preset stdin is provided
    let sessionId: string | null = null;
    const health = await probeExecutionBackendHealth();
    if (!initialStdin && health.dockerEnabled) {
      try {
        const resp = await authenticatedJson('/api/code/session/start', {
          method: 'POST',
          body: JSON.stringify({ language: lang, code, stdin: initialStdin })
        });
        sessionId = resp.sessionId || null;
      } catch {
        sessionId = null;
      }
    }

    if (sessionId) {
      const { token: streamToken } = await authenticatedJson('/api/codearena/stream-token', {
        method: 'POST'
      });
      const eventSource = new EventSource(
        `${CODEARENA_API}/api/code/session/stream?id=${encodeURIComponent(sessionId)}&access_token=${encodeURIComponent(streamToken)}`
      );

      let exited = false;
      eventSource.onmessage = event => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'stdout') onChunk(data.text || '', false);
          else if (data.type === 'stderr') onChunk(data.text || '', true);
          else if (data.type === 'exit') {
            exited = true;
            eventSource.close();
            onExit(data.exitCode ?? 0, data.timeMs || Math.round(performance.now() - startTime), {
              executionMode: 'docker',
              executionLabel: 'Docker Sandbox (Live)',
              fallbackReason: null,
            });
          }
        } catch {}
      };

      eventSource.onerror = () => {
        eventSource.close();
        if (!exited) {
          onExit(1, Math.round(performance.now() - startTime), {
            executionMode: 'docker',
            executionLabel: 'Docker Sandbox (Live)',
          });
        }
      };

      return {
        isNative: true,
        sendInput: async (input: string) => {
          await authenticatedJson('/api/code/session/input', {
            method: 'POST',
            body: JSON.stringify({ id: sessionId, input })
          });
        },
        stop: async () => {
          eventSource.close();
          await authenticatedJson('/api/code/session/kill', {
            method: 'POST',
            body: JSON.stringify({ id: sessionId })
          }).catch(() => {});
          if (!exited) {
            exited = true;
            onExit(130, Math.round(performance.now() - startTime), {
              executionMode: 'docker',
              executionLabel: 'Docker Sandbox (Halted)',
            });
          }
        }
      };
    }

    // 2. Route to backend execution endpoint (/api/codearena/execute) whenever reachable
    try {
      const directRes = await authenticatedJson('/api/codearena/execute', {
        method: 'POST',
        body: JSON.stringify({ language: lang, sourceCode: code, customInput: initialStdin, stdin: initialStdin }),
      });
      if (directRes.stdout) onChunk(String(directRes.stdout), false);
      if (directRes.stderr) onChunk(String(directRes.stderr), true);
      onExit(
        Number(directRes.exitCode ?? 0),
        Number(directRes.timeMs ?? Math.round(performance.now() - startTime)),
        {
          executionMode: directRes.executionMode || 'fallback',
          executionLabel: directRes.executionLabel || (directRes.executionMode === 'docker' ? 'Docker Sandbox (Live)' : 'Server Mock Fallback'),
          fallbackReason: directRes.fallbackReason || null,
          image: directRes.image || null,
        }
      );
      return { isNative: false, sendInput: async () => {}, stop: async () => {} };
    } catch (err: any) {
      // 3. Offline / unreachable backend -> client fallback evaluator
      const fallback = evaluateFallbackCode(lang, code, initialStdin);
      if (fallback.stdout) onChunk(fallback.stdout, false);
      if (fallback.stderr) onChunk(fallback.stderr, true);
      const reason = err?.message || 'Backend Unreachable';
      onExit(fallback.exitCode, fallback.timeMs || Math.round(performance.now() - startTime), {
        executionMode: 'fallback',
        executionLabel: 'Client Mock Fallback',
        fallbackReason: reason,
      });
      return { isNative: false, sendInput: async () => {}, stop: async () => {} };
    }
  }

  public static async runBatch(
    lang: string,
    code: string,
    stdin: string = ''
  ): Promise<ExecutionResult> {
    const startTime = performance.now();
    try {
      const data = await authenticatedJson('/api/codearena/execute', {
        method: 'POST',
        body: JSON.stringify({ language: lang, sourceCode: code, customInput: stdin, stdin })
      });
      return {
        stdout: data.stdout || '',
        stderr: data.stderr || '',
        exitCode: data.exitCode ?? (data.status === 'SUCCESS' ? 0 : 1),
        timeMs: data.timeMs || Math.round(performance.now() - startTime),
        memoryMb: Number(data.memoryMb || 0),
        executionMode: data.executionMode || 'fallback',
        executionLabel: data.executionLabel || (data.executionMode === 'docker' ? 'Docker Sandbox (Live)' : 'Server Mock Fallback'),
        fallbackReason: data.fallbackReason || null,
        image: data.image || null,
      };
    } catch (err: any) {
      const fallback = evaluateFallbackCode(lang, code, stdin);
      return {
        stdout: fallback.stdout,
        stderr: fallback.stderr,
        exitCode: fallback.exitCode,
        timeMs: fallback.timeMs,
        memoryMb: fallback.memoryMb,
        executionMode: 'fallback',
        executionLabel: 'Client Mock Fallback',
        fallbackReason: err?.message || 'Backend Unreachable',
      };
    }
  }
}
