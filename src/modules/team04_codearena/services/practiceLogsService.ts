import { PracticeModeSessionLog } from '../types/codearena.types';
import { CODEARENA_API_BASE, codeArenaApi, getCodeArenaAuthHeaders } from './codeArenaApi';

const PRACTICE_LOGS_STORAGE_KEY = 'codearena_practice_logs_v1';

function readLocalPracticeLogs(): PracticeModeSessionLog[] {
  try {
    const raw = localStorage.getItem(PRACTICE_LOGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalPracticeLogs(entries: PracticeModeSessionLog[]) {
  try {
    localStorage.setItem(PRACTICE_LOGS_STORAGE_KEY, JSON.stringify(entries.slice(0, 200)));
  } catch {}
}

function upsertLocalEntry(entry: PracticeModeSessionLog): PracticeModeSessionLog[] {
  const existing = readLocalPracticeLogs();
  const idx = existing.findIndex((item) => item.id === entry.id);
  const next = [...existing];
  if (idx >= 0) {
    next[idx] = { ...next[idx], ...entry };
  } else {
    next.unshift(entry);
  }
  next.sort((a, b) => Date.parse(b.timestamp || '') - Date.parse(a.timestamp || ''));
  writeLocalPracticeLogs(next);
  return next;
}

function toTelemetryPayload(entry: PracticeModeSessionLog) {
  return {
    sessionId: entry.id,
    studentName: entry.studentName,
    usn: entry.studentUsn,
    studentUsn: entry.studentUsn,
    mode: entry.practiceMode,
    practiceMode: entry.practiceMode,
    language: entry.language,
    subjectCode: entry.subjectCode,
    subjectName: entry.subjectName,
    school: entry.school,
    topicOrProject: entry.topicOrProject,
    stationId: entry.stationId || (entry.practiceMode === 'AI Practice' ? 'AI Studio' : entry.practiceMode === 'Exam' ? 'Remote' : 'Free Sandbox'),
    sessionStartedAt: entry.sessionStartedAt || entry.timestamp,
    activeSeconds: entry.activeSeconds ?? entry.timeSpentSeconds,
    idleSeconds: entry.idleSeconds ?? 0,
    runsCount: entry.runsCount,
    passedTests: entry.passedTests ?? 0,
    totalTests: entry.totalTests ?? 0,
    testPassRate: entry.testPassRate,
    activeTypingRatio: entry.activeTypingRatio,
    status: entry.status === 'In Progress' ? 'ACTIVE' : 'Completed',
    timestamp: entry.timestamp,
  };
}

export const practiceLogsService = {
  readLocal: readLocalPracticeLogs,

  async saveSessionLog(entry: PracticeModeSessionLog): Promise<PracticeModeSessionLog> {
    upsertLocalEntry(entry);
    try {
      const res = await codeArenaApi.postTelemetry(toTelemetryPayload(entry));
      if (res?.entry) {
        upsertLocalEntry(res.entry);
        return res.entry;
      }
    } catch {
      // Offline / localStorage fallback retained transparently
    }
    return entry;
  },

  saveSessionLogKeepalive(entry: PracticeModeSessionLog): void {
    upsertLocalEntry(entry);
    try {
      void fetch(`${CODEARENA_API_BASE}/api/codearena/telemetry`, {
        method: 'POST',
        headers: getCodeArenaAuthHeaders(),
        body: JSON.stringify(toTelemetryPayload(entry)),
        keepalive: true,
      });
    } catch {}
  },

  async listAllLogs(): Promise<PracticeModeSessionLog[]> {
    const local = readLocalPracticeLogs();
    let remote: PracticeModeSessionLog[] = [];
    try {
      const res = await codeArenaApi.getTelemetry();
      if (Array.isArray(res?.logs)) {
        remote = res.logs;
      }
    } catch {
      // Fall back to local cache when backend unreachable
    }
    const mergedMap = new Map<string, PracticeModeSessionLog>();
    for (const item of local) {
      if (item?.id) mergedMap.set(item.id, item);
    }
    for (const item of remote) {
      if (item?.id) mergedMap.set(item.id, item);
    }
    const merged = Array.from(mergedMap.values()).sort(
      (a, b) => Date.parse(b.timestamp || '') - Date.parse(a.timestamp || '')
    );
    writeLocalPracticeLogs(merged);
    return merged;
  },
};
