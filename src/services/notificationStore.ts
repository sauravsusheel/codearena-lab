import { codeArenaApi } from '../modules/team04_codearena/services/codeArenaApi';

export type NotificationSeverity = 'INFO' | 'SUCCESS' | 'WARNING' | 'ERROR';
export type NotificationRoleScope = 'FACULTY' | 'STUDENT' | 'ALL';

export interface AppNotification {
  id: string;
  userId?: string;
  title: string;
  message: string;
  severity: NotificationSeverity;
  targetRoute?: string;
  roleScope: NotificationRoleScope;
  read: boolean;
  createdAt: string;
}

interface StoredNotificationState {
  items: AppNotification[];
  clearedAt: Record<string, number>;
}

const STORAGE_KEY = 'unisphere_live_notifications_v1';
const UPDATE_EVENT = 'unisphere:notifications-updated';
const FACULTY_ROLES = new Set(['FACULTY', 'SUPER_ADMIN', 'COORDINATOR', 'LAB_INSTRUCTOR']);

export function resolveRoleScope(role?: string): 'FACULTY' | 'STUDENT' {
  return FACULTY_ROLES.has(String(role || '').toUpperCase()) ? 'FACULTY' : 'STUDENT';
}

function readState(): StoredNotificationState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { items: [], clearedAt: {} };
    const parsed = JSON.parse(raw);
    return {
      items: Array.isArray(parsed?.items) ? parsed.items : [],
      clearedAt: parsed?.clearedAt && typeof parsed.clearedAt === 'object' ? parsed.clearedAt : {},
    };
  } catch {
    return { items: [], clearedAt: {} };
  }
}

function writeState(state: StoredNotificationState): void {
  try {
    const trimmed = {
      items: state.items.slice(0, 100),
      clearedAt: state.clearedAt,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {}
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(UPDATE_EVENT));
  }
}

function normalizeSeverity(sev?: string): NotificationSeverity {
  const s = String(sev || 'INFO').toUpperCase();
  if (s === 'SUCCESS' || s === 'WARNING' || s === 'ERROR') return s;
  return 'INFO';
}

function inferRouteClient(title: string, scope: NotificationRoleScope): string {
  const t = String(title || '').toLowerCase();
  if (scope === 'FACULTY') {
    if (t.includes('remote exam') || t.includes('proctor') || t.includes('plagiarism') || t.includes('terminated')) {
      return 'codearena:exam';
    }
    if (t.includes('class assignment')) return 'codearena:course-assignments';
    return 'codearena:time-analysis';
  }
  if (t.includes('remote assessment') || t.includes('exam') || t.includes('graded')) {
    return 'codearena:exam';
  }
  return 'codearena:practice';
}

function normalizeIncoming(raw: any, fallbackScope: NotificationRoleScope): AppNotification {
  const scopeRaw = String(raw.roleScope || fallbackScope || 'ALL').toUpperCase();
  const roleScope: NotificationRoleScope =
    scopeRaw === 'FACULTY' || scopeRaw === 'STUDENT' ? scopeRaw : 'ALL';
  const title = String(raw.title || 'UniSphere Alert');
  return {
    id: String(raw.id || `notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
    userId: raw.userId || raw.user_id || undefined,
    title,
    message: String(raw.message || ''),
    severity: normalizeSeverity(raw.severity),
    targetRoute: String(raw.targetRoute || inferRouteClient(title, roleScope)),
    roleScope,
    read: Boolean(raw.read || raw.read_at),
    createdAt: String(raw.createdAt || raw.created_at || new Date().toISOString()),
  };
}

export function getNotificationsForRole(role?: string, _userId?: string): AppNotification[] {
  const scope = resolveRoleScope(role);
  const state = readState();
  const cutoff = Number(state.clearedAt[scope] || 0);
  return state.items
    .filter((item) => {
      if (item.roleScope !== 'ALL' && item.roleScope !== scope) return false;
      const createdMs = Date.parse(item.createdAt) || 0;
      return createdMs >= cutoff;
    })
    .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
}

export function pushLocalNotification(input: {
  id?: string;
  title: string;
  message: string;
  severity?: NotificationSeverity;
  targetRoute?: string;
  roleScope: NotificationRoleScope;
  userId?: string;
}): AppNotification {
  const state = readState();
  const nextItem = normalizeIncoming(
    {
      ...input,
      id: input.id || `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      read: false,
      createdAt: new Date().toISOString(),
    },
    input.roleScope
  );
  const deduped = state.items.filter((i) => i.id !== nextItem.id);
  writeState({ ...state, items: [nextItem, ...deduped] });
  return nextItem;
}

export function mergeBackendNotifications(rows: any[], role?: string): void {
  if (!Array.isArray(rows)) return;
  const scope = resolveRoleScope(role);
  const state = readState();
  const cutoff = Number(state.clearedAt[scope] || 0);
  const byId = new Map<string, AppNotification>();

  for (const existing of state.items) {
    byId.set(existing.id, existing);
  }
  for (const r of rows) {
    const item = normalizeIncoming(r, scope);
    const createdMs = Date.parse(item.createdAt) || 0;
    if (createdMs < cutoff) continue;
    const prev = byId.get(item.id);
    byId.set(item.id, prev ? { ...item, read: prev.read || item.read } : item);
  }
  writeState({ ...state, items: Array.from(byId.values()) });
}

export async function refreshNotificationsFromApi(role?: string): Promise<void> {
  try {
    const rows = await codeArenaApi.notifications();
    mergeBackendNotifications(rows, role);
  } catch {}
}

export async function markNotificationRead(id: string): Promise<void> {
  const state = readState();
  writeState({
    ...state,
    items: state.items.map((item) => (item.id === id ? { ...item, read: true } : item)),
  });
  try {
    if (!id.startsWith('local_')) {
      await codeArenaApi.markNotificationRead(id);
    }
  } catch {}
}

export async function markAllNotificationsRead(role?: string): Promise<void> {
  const scope = resolveRoleScope(role);
  const state = readState();
  writeState({
    ...state,
    items: state.items.map((item) =>
      item.roleScope === 'ALL' || item.roleScope === scope ? { ...item, read: true } : item
    ),
  });
  try {
    await codeArenaApi.markAllNotificationsRead();
  } catch {}
}

export async function clearNotificationsForRole(role?: string): Promise<void> {
  const scope = resolveRoleScope(role);
  const state = readState();
  writeState({
    items: state.items.filter((item) => item.roleScope !== scope && item.roleScope !== 'ALL'),
    clearedAt: { ...state.clearedAt, [scope]: Date.now() },
  });
  try {
    await codeArenaApi.clearNotifications();
  } catch {}
}

export function formatRelativeTime(isoTimestamp: string): string {
  const ts = Date.parse(isoTimestamp);
  if (!Number.isFinite(ts)) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export function subscribeNotifications(
  role: string | undefined,
  userId: string | undefined,
  onChange: (items: AppNotification[]) => void
): () => void {
  const emit = () => onChange(getNotificationsForRole(role, userId));
  emit();

  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY || e.key === null) emit();
  };
  const onLocalUpdate = () => emit();
  window.addEventListener('storage', onStorage);
  window.addEventListener(UPDATE_EVENT, onLocalUpdate);

  void refreshNotificationsFromApi(role);

  // Connect live WebSocket + lightweight poll fallback
  let ws: WebSocket | null = null;
  let closed = false;
  const connectWs = () => {
    if (closed || typeof window === 'undefined') return;
    try {
      const token =
        localStorage.getItem('codearena_access_token') ||
        localStorage.getItem('unisphere_access_token') ||
        '';
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const scope = resolveRoleScope(role);
      const url = `${proto}//${window.location.host}/ws/telemetry?role=${encodeURIComponent(scope.toLowerCase())}&userId=${encodeURIComponent(userId || '')}&token=${encodeURIComponent(token)}`;
      ws = new WebSocket(url);
      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'NOTIFICATION_CREATED' && data.notification) {
            mergeBackendNotifications([data.notification], role);
          }
        } catch {}
      };
      ws.onclose = () => {
        if (!closed) {
          setTimeout(connectWs, 5000);
        }
      };
    } catch {}
  };
  connectWs();

  const pollId = window.setInterval(() => {
    void refreshNotificationsFromApi(role);
  }, 10000);

  return () => {
    closed = true;
    window.clearInterval(pollId);
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(UPDATE_EVENT, onLocalUpdate);
    try {
      ws?.close();
    } catch {}
  };
}
