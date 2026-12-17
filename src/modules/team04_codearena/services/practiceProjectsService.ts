import { SupportedLanguage } from '../types/codearena.types';
import { codeArenaApi } from './codeArenaApi';

export interface PracticeProjectFile {
  name: string;
  content: string;
}

export interface PracticeProject {
  id: string;
  projectName: string;
  subjectCode: string;
  subjectName: string;
  topic: string;
  language: SupportedLanguage;
  languageLabel: string;
  files: PracticeProjectFile[];
  lastModified: string;
}

const STORAGE_PREFIX = 'codearena_recent_projects_v1';

function getStorageKey(userId?: string): string {
  const cleanId = (userId || '').trim() || 'demo-student';
  return `${STORAGE_PREFIX}_${cleanId}`;
}

function normalizeProject(raw: any): PracticeProject {
  const files: PracticeProjectFile[] = Array.isArray(raw?.files)
    ? raw.files.map((f: any) => ({
        name: String(f?.name || 'main.py'),
        content: String(f?.content ?? ''),
      }))
    : [];

  return {
    id: String(raw?.id || `proj_${Date.now()}`),
    projectName: String(raw?.projectName || 'Untitled Project').trim() || 'Untitled Project',
    subjectCode: String(raw?.subjectCode || 'PRG301'),
    subjectName: String(raw?.subjectName || 'Programming Practice'),
    topic: String(raw?.topic || 'Free Practice'),
    language: (raw?.language || 'python') as SupportedLanguage,
    languageLabel: String(raw?.languageLabel || raw?.language || 'Python 3.12'),
    files: files.length > 0 ? files : [{ name: 'main.py', content: '' }],
    lastModified: String(raw?.lastModified || new Date().toISOString()),
  };
}

export function readLocalProjects(userId?: string): PracticeProject[] {
  try {
    const raw = localStorage.getItem(getStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeProject)
      .sort((a, b) => Date.parse(b.lastModified) - Date.parse(a.lastModified));
  } catch {
    return [];
  }
}

export function writeLocalProjects(projects: PracticeProject[], userId?: string): void {
  try {
    localStorage.setItem(getStorageKey(userId), JSON.stringify(projects));
  } catch {
    // Ignore storage quota issues cleanly
  }
}

export const practiceProjectsService = {
  async listProjects(userId?: string): Promise<PracticeProject[]> {
    const local = readLocalProjects(userId);
    try {
      const remoteRaw = await codeArenaApi.projects();
      if (Array.isArray(remoteRaw)) {
        const mergedMap = new Map<string, PracticeProject>();
        for (const item of local) mergedMap.set(item.id, item);
        for (const item of remoteRaw.map(normalizeProject)) {
          const prev = mergedMap.get(item.id);
          if (!prev || Date.parse(item.lastModified) >= Date.parse(prev.lastModified)) {
            mergedMap.set(item.id, item);
          }
        }
        const merged = Array.from(mergedMap.values()).sort(
          (a, b) => Date.parse(b.lastModified) - Date.parse(a.lastModified)
        );
        writeLocalProjects(merged, userId);
        return merged;
      }
    } catch {
      // Fallback cleanly to localStorage when offline or unauthenticated
    }
    return local;
  },

  async saveProject(project: PracticeProject, userId?: string): Promise<PracticeProject> {
    const normalized = normalizeProject({
      ...project,
      lastModified: new Date().toISOString(),
    });

    const current = readLocalProjects(userId).filter((p) => p.id !== normalized.id);
    const nextLocal = [normalized, ...current];
    writeLocalProjects(nextLocal, userId);

    try {
      const savedRemote = await codeArenaApi.saveProject(normalized);
      if (savedRemote?.id) {
        const synced = normalizeProject(savedRemote);
        const updated = [synced, ...readLocalProjects(userId).filter((p) => p.id !== synced.id)];
        writeLocalProjects(updated, userId);
        return synced;
      }
    } catch {
      // Keep localStorage copy on network/auth fallback
    }
    return normalized;
  },

  async renameProject(projectId: string, newTitle: string, userId?: string): Promise<PracticeProject> {
    const trimmed = String(newTitle || '').trim();
    if (!trimmed) {
      throw new Error('Project name cannot be empty.');
    }

    const currentList = readLocalProjects(userId);
    const existingLocal = currentList.find((p) => p.id === projectId);
    const updatedTimestamp = new Date().toISOString();

    if (existingLocal) {
      const updatedLocal = normalizeProject({
        ...existingLocal,
        projectName: trimmed,
        lastModified: updatedTimestamp,
      });
      const nextList = [updatedLocal, ...currentList.filter((p) => p.id !== projectId)];
      writeLocalProjects(nextList, userId);

      try {
        const renamedRemote = await codeArenaApi.renameProject(projectId, trimmed);
        if (renamedRemote?.id) {
          const synced = normalizeProject(renamedRemote);
          writeLocalProjects([synced, ...readLocalProjects(userId).filter((p) => p.id !== synced.id)], userId);
          return synced;
        }
      } catch {
        // Fallback: if project wasn't synced to remote DB yet, save full object with new name
        try {
          const savedRemote = await codeArenaApi.saveProject(updatedLocal);
          if (savedRemote?.id) {
            const synced = normalizeProject(savedRemote);
            writeLocalProjects([synced, ...readLocalProjects(userId).filter((p) => p.id !== synced.id)], userId);
            return synced;
          }
        } catch {
          // Keep localStorage update cleanly
        }
      }
      return updatedLocal;
    }

    const renamedRemote = await codeArenaApi.renameProject(projectId, trimmed);
    const synced = normalizeProject(renamedRemote);
    writeLocalProjects([synced, ...readLocalProjects(userId).filter((p) => p.id !== synced.id)], userId);
    return synced;
  },

  async deleteProject(projectId: string, userId?: string): Promise<void> {
    const nextLocal = readLocalProjects(userId).filter((p) => p.id !== projectId);
    writeLocalProjects(nextLocal, userId);

    try {
      await codeArenaApi.deleteProject(projectId);
    } catch {
      // Deletion already applied locally
    }
  },
};

export function formatRelativeTimestamp(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'Recently saved';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 45) return 'Updated just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Updated ${diffMin} min${diffMin === 1 ? '' : 's'} ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Updated ${diffHr} hr${diffHr === 1 ? '' : 's'} ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `Updated ${diffDay} day${diffDay === 1 ? '' : 's'} ago`;
}

export function formatExactTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
