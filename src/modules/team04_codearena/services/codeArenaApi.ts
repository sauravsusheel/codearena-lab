import { CurriculumSubject, CodeProblem, SupportedLanguage, StudentCodingStation, StudentLabTimeRecord, TestCaseResult, PracticeModeSessionLog } from '../types/codearena.types';

const API = String((import.meta as any).env?.VITE_CODEARENA_API_URL || '/api-proxy').replace(/\/+$/, '');
const TOKEN_KEY = 'codearena_access_token';

const toNumber = (value: unknown, fallback = 0): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

export const normalizeStation = (row: any = {}): StudentCodingStation => {
  const stationId = row.stationId ?? row.station_id ?? row.id ?? `PC-${row.station_number ?? row.stationNumber ?? 0}`;
  const studentName = row.studentName ?? row.student_name ?? '';
  const studentUsn = row.studentUsn ?? row.student_usn ?? '';
  const subjectCode = row.subjectCode ?? row.subject_code ?? '';

  return {
    ...row,
    stationId,
    sessionKey: row.sessionKey ?? row.id ?? stationId,
    sessionMode: row.sessionMode ?? (stationId === 'Remote' ? 'EXAM' : stationId === 'Practice' ? 'PRACTICE' : 'LAB'),
    startedAt: row.startedAt ?? row.started_at ?? '',
    stationNumber: toNumber(row.stationNumber ?? row.station_number, 0),
    ipAddress: row.ipAddress ?? row.ip_address ?? '',
    studentUsn,
    studentName,
    school: row.school ?? '',
    subjectCode,
    language: row.language ?? 'python',
    status: row.status === 'RUNNING_SANDBOX' ? 'RUNNING' : row.status === 'OPERATIONAL' ? 'ACTIVE' : (row.status ?? 'IDLE'),
    currentProblemTitle: row.currentProblemTitle ?? row.current_problem_title ?? '',
    assignedSetIndex: row.assignedSetIndex ?? row.assigned_set_index ?? null,
    sessionMinutes: toNumber(row.sessionMinutes ?? row.session_minutes, 0),
    activeMinutes: toNumber(row.activeMinutes ?? row.active_minutes, 0),
    idleMinutes: toNumber(row.idleMinutes ?? row.idle_minutes, 0),
    totalSubmissions: toNumber(row.totalSubmissions ?? row.total_submissions, 0),
    acceptedSubmissions: toNumber(row.acceptedSubmissions ?? row.accepted_submissions, 0),
    lastActiveTime: row.lastActiveTime ?? row.last_heartbeat ?? row.last_active ?? '',
  };
};

const normalizeTimeRecord = (row: any = {}): StudentLabTimeRecord => {
  const rawRatio = toNumber(row.activeRatioPercent ?? row.active_ratio, 0);
  const ratioPct = rawRatio > 0 && rawRatio <= 1 ? Math.round(rawRatio * 100) : Math.round(rawRatio);
  return {
    usn: row.usn ?? '',
    name: row.name ?? row.studentName ?? row.student_name ?? '',
    school: row.school ?? '',
    subjectCode: row.subjectCode ?? row.subject_code ?? '',
    subjectName: row.subjectName ?? row.subject_name ?? '',
    totalHoursSpent: Math.round(toNumber(row.totalHoursSpent ?? row.total_hours, 0) * 100) / 100,
    weeklyHours: Math.round(toNumber(row.weeklyHours ?? row.weekly_hours, 0) * 100) / 100,
    activeRatioPercent: Math.min(100, Math.max(0, ratioPct)),
    submissionsCount: toNumber(row.submissionsCount ?? row.submissions, 0),
    accuracyRatePercent: toNumber(row.accuracyRatePercent ?? row.accuracy, 0),
    assignedStation: row.assignedStation ?? row.assigned_station ?? '',
    lastActive: row.lastActive ?? row.last_active ?? '',
    status: row.status ?? 'ONLINE',
  };
};

export const CODEARENA_API_BASE = API;

export function getCodeArenaWsUrl(pathWithQuery: string): string {
  const cleanPath = pathWithQuery.startsWith('/') ? pathWithQuery : `/${pathWithQuery}`;
  if (/^https?:\/\//i.test(API)) {
    const parsed = new URL(API);
    const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProto}//${parsed.host}${cleanPath}`;
  }
  if (typeof window !== 'undefined') {
    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProto}//${window.location.host}${cleanPath}`;
  }
  return `ws://127.0.0.1:8787${cleanPath}`;
}

export function getCodeArenaAuthHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const user = (() => { try { return JSON.parse(localStorage.getItem('unisphere_user_profile') || '{}'); } catch { return {}; } })();
  const token = localStorage.getItem(TOKEN_KEY) || localStorage.getItem('unisphere_access_token') || localStorage.getItem('unisphere_sso_token');
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...extra };
  if (token) headers.Authorization = `Bearer ${token}`;
  else if ((import.meta as any).env?.VITE_CODEARENA_REQUIRE_AUTH !== '1' && user.id) {
    // Development/header-auth bridge: the identity must come from the active
    // UniSphere session; there is no fabricated demo identity fallback.
    headers['X-User-Id'] = user.id;
    headers['X-User-Role'] = user.role || 'STUDENT';
    headers['X-User-Name'] = user.name || user.id;
    headers['X-User-USN'] = user.usn || user.employeeId || user.id;
  }
  return headers;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = getCodeArenaAuthHeaders(options.headers as Record<string, string> || {});
  const response = await fetch(`${API}${path}`, { ...options, headers });
  if (!response.ok) throw new Error((await response.json().catch(() => ({})))?.error || `CodeArena API ${response.status}`);
  return response.json();
}

export const codeArenaApi = {
  health: () => request<{ok:boolean}>('/api/health'),
  login: async (usn:string,password:string) => { const result = await request<any>('/api/auth/login',{method:'POST',body:JSON.stringify({usn,password})}); localStorage.setItem(TOKEN_KEY,result.token); return result; },
  logout: () => localStorage.removeItem(TOKEN_KEY),
  subjects: () => request<CurriculumSubject[]>('/api/codearena/subjects'),
  problems: (subjectId?: string) => request<CodeProblem[]>(`/api/codearena/problems${subjectId ? `?subjectId=${encodeURIComponent(subjectId)}` : ''}`),
  evaluate: (problemId: string, language: SupportedLanguage, sourceCode: string) => request<{results: TestCaseResult[]; quality:any}>('/api/codearena/evaluate',{method:'POST',body:JSON.stringify({problemId,language,sourceCode})}),
  run: (language: SupportedLanguage, sourceCode: string, customInput: string) => request<any>('/api/codearena/run',{method:'POST',body:JSON.stringify({language,sourceCode,customInput})}),
  execute: (language: SupportedLanguage, sourceCode: string, customInput: string) => request<any>('/api/codearena/execute',{method:'POST',body:JSON.stringify({language,sourceCode,customInput,stdin:customInput})}),
  submit: (problemId: string, language: SupportedLanguage, sourceCode: string) => request<any>('/api/codearena/submit',{method:'POST',body:JSON.stringify({problemId,language,sourceCode})}),
  drafts: (params: {semester:string;subjectCode:string;problemId?:string;language:string}) => request<any>(`/api/codearena/drafts?semester=${encodeURIComponent(params.semester)}&subjectCode=${encodeURIComponent(params.subjectCode)}&problemId=${encodeURIComponent(params.problemId || '')}&language=${encodeURIComponent(params.language)}`),
  saveDraft: (data: any) => request<any>('/api/codearena/drafts',{method:'POST',body:JSON.stringify(data)}),
  stations: async () => {
    const rows = await request<any[]>('/api/codearena/stations');
    return rows.map(normalizeStation);
  },
  activeSessions: async () => {
    const rows = await request<any[]>('/api/codearena/active-sessions');
    return rows.map(normalizeStation);
  },
  startActiveSession: (data: any) =>
    request<any>('/api/codearena/active-sessions/start', { method: 'POST', body: JSON.stringify(data) }),
  heartbeatActiveSession: (data: any) =>
    request<any>('/api/codearena/active-sessions/heartbeat', { method: 'POST', body: JSON.stringify(data) }),
  endActiveSession: (data: { sessionId?: string; stationId?: string }) =>
    request<any>('/api/codearena/active-sessions/end', { method: 'POST', body: JSON.stringify(data) }),
  stationLiveCode: (stationId: string) => request<any>(`/api/codearena/stations/${encodeURIComponent(stationId)}/live-code`),
  terminateStationSession: (stationId: string) => request<any>(`/api/codearena/stations/${encodeURIComponent(stationId)}/terminate-session`, { method: 'POST' }),
  heartbeat: (stationId:string,data:any) => request<any>(`/api/codearena/stations/${encodeURIComponent(stationId)}/heartbeat`,{method:'POST',body:JSON.stringify(data)}),
  reboot: (stationId:string) => request<any>(`/api/codearena/stations/${encodeURIComponent(stationId)}/reboot`,{method:'POST'}),
  rotateStationToken: (stationId:string) => request<{stationId:string;token:string}>(`/api/codearena/stations/${encodeURIComponent(stationId)}/agent-credentials`,{method:'POST'}),
  resetStations: () => request<any>('/api/codearena/stations/reset',{method:'POST'}),
  timeRecords: async (subjectCode='ALL') => {
    const rows = await request<any[]>(`/api/codearena/time-records?subjectCode=${encodeURIComponent(subjectCode)}`);
    return rows.map(normalizeTimeRecord);
  },
  logTime: (data:any) => request<any>('/api/codearena/time',{method:'POST',body:JSON.stringify(data)}),
  getTelemetry: async () => {
    const data = await request<{ activeSessions: any[]; logs: PracticeModeSessionLog[] }>('/api/codearena/telemetry');
    return {
      activeSessions: Array.isArray(data?.activeSessions) ? data.activeSessions.map(normalizeStation) : [],
      logs: Array.isArray(data?.logs) ? data.logs : [],
    };
  },
  postTelemetry: (payload: any) =>
    request<{ ok: boolean; entry: PracticeModeSessionLog; r2IndexKey?: string }>('/api/codearena/telemetry', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  practiceLogs: () => request<PracticeModeSessionLog[]>('/api/codearena/practice-logs'),
  savePracticeLog: (entry: PracticeModeSessionLog) =>
    request<{ ok: boolean; entry: PracticeModeSessionLog; r2IndexKey?: string }>('/api/codearena/practice-logs', {
      method: 'POST',
      body: JSON.stringify(entry),
    }),
  tickets: () => request<any[]>('/api/codearena/tickets'),
  createTicket: (data:any) => request<any>('/api/codearena/tickets',{method:'POST',body:JSON.stringify(data)}),
  resolveTicket: (id:string) => request<any>(`/api/codearena/tickets/${encodeURIComponent(id)}/resolve`,{method:'POST'}),
  plagiarism: () => request<any[]>('/api/codearena/plagiarism'),
  auditPlagiarism: (problemId?:string) => request<any[]>('/api/codearena/plagiarism-audit',{method:'POST',body:JSON.stringify({problemId})}),
  analytics: () => request<any>('/api/codearena/analytics'),
  learningInsights: () => request<any>('/api/codearena/learning-insights'),
  remedialAssignments: () => request<any[]>('/api/codearena/remedial'),
  completeRemedial: (id:string, minutes:number) => request<any>('/api/codearena/remedial/complete',{method:'POST',body:JSON.stringify({id,minutes})}),
  examEligibility: () => request<any[]>('/api/codearena/eligibility'),
  approveExamEligibility: (data:any) => request<any>('/api/codearena/eligibility/approve',{method:'POST',body:JSON.stringify(data)}),
  broadcasts: () => request<any[]>('/api/codearena/broadcasts'),
  createBroadcast: (data:any) => request<any>('/api/codearena/broadcasts',{method:'POST',body:JSON.stringify(data)}),
  notifications: () => request<any[]>('/api/codearena/notifications'),
  markNotificationRead: (id:string) => request<any>(`/api/codearena/notifications/${encodeURIComponent(id)}/read`,{method:'POST'}),
  markAllNotificationsRead: () => request<any>('/api/codearena/notifications/read-all',{method:'POST'}),
  clearNotifications: () => request<any>('/api/codearena/notifications',{method:'DELETE'}),
  exams: () => request<any[]>('/api/codearena/exams'),
  createExam: (data:any) => request<any>('/api/codearena/exams',{method:'POST',body:JSON.stringify(data)}),
  publishExam: (id:string) => request<any>(`/api/codearena/exams/${encodeURIComponent(id)}/publish`,{method:'POST'}),
  startExam: (id:string) => request<any>(`/api/codearena/exams/${encodeURIComponent(id)}/start`,{method:'POST'}),
  questionBank: () => request<any[]>('/api/codearena/question-bank'),
  createProblem: (data:any) => request<any>('/api/codearena/problems',{method:'POST',body:JSON.stringify(data)}),
  gradebook: () => request<any[]>('/api/codearena/gradebook'),
  overrideGrade: (id:string,marks:number) => request<any>('/api/codearena/gradebook/override',{method:'POST',body:JSON.stringify({id,marks})}),
  lockGrade: (id:string) => request<any>('/api/codearena/gradebook/lock',{method:'POST',body:JSON.stringify({id})}),
  draftVersions: () => request<any[]>('/api/codearena/draft-versions'),
  healthSummary: () => request<any>('/api/codearena/health/summary'),
  lmsBootstrap: () => request<any>('/api/lms/bootstrap'),
  lmsDashboard: () => request<any>('/api/lms/dashboard'),
  lmsTerms: () => request<any[]>('/api/lms/terms'),
  lmsCourses: (termId?: string) => request<any[]>(`/api/lms/courses${termId ? `?termId=${encodeURIComponent(termId)}` : ''}`),
  lmsSection: (sectionId: string) => request<any>(`/api/lms/sections/${encodeURIComponent(sectionId)}`),
  lmsEnroll: (sectionId: string, data: any = {}) => request<any>(`/api/lms/sections/${encodeURIComponent(sectionId)}/enroll`,{method:'POST',body:JSON.stringify(data)}),
  lmsAssignFaculty: (sectionId: string, data: any) => request<any>(`/api/lms/sections/${encodeURIComponent(sectionId)}/faculty`,{method:'POST',body:JSON.stringify(data)}),
  lmsAssignProblem: (sectionId: string, data: any) => request<any>(`/api/lms/sections/${encodeURIComponent(sectionId)}/problems`,{method:'POST',body:JSON.stringify(data)}),
  lmsProgress: (moduleId: string, completedMinutes: number) => request<any>(`/api/lms/modules/${encodeURIComponent(moduleId)}/progress`,{method:'POST',body:JSON.stringify({completedMinutes})}),
  streamUrl: async () => { const result = await request<{token:string}>('/api/codearena/stream-token',{method:'POST'}); return `${API}/api/codearena/stream?access_token=${encodeURIComponent(result.token)}`; },
  plagiarismReview: (id:string,status:string) => request<any>(`/api/codearena/plagiarism-reviews/${encodeURIComponent(id)}`,{method:'POST',body:JSON.stringify({status})}),
  smartCourses: () => request<any[]>('/api/lms/smart-courses'),
  smartAssessments: () => request<any[]>('/api/lms/assessments'),
  smartEvaluateAssessment: (assessmentId: string, sourceCode: string, language?: string) =>
    request<{ results: TestCaseResult[]; quality: any }>(`/api/lms/assessments/${encodeURIComponent(assessmentId)}/evaluate`, {
      method: 'POST',
      body: JSON.stringify({ sourceCode, language }),
    }),
  smartStudentCourses: () => request<any[]>('/api/lms/student/courses'),
  smartStudentAssessments: () => request<any[]>('/api/lms/student/assessments'),
  smartCourseAssessments: (courseId: string) => request<any[]>(`/api/lms/courses/${encodeURIComponent(courseId)}/assessments`),
  smartCreateAssessment: (data: any) => request<any>('/api/lms/assessments', { method: 'POST', body: JSON.stringify(data) }),
  smartGenerateAssessmentAI: (data: any) => request<any>('/api/lms/assessments/generate-ai', { method: 'POST', body: JSON.stringify(data) }),
  smartStartAssessment: (
    assessmentId: string,
    enrollment?: { reg_no?: string; system_no?: string; assessment_mode?: 'LAB' | 'REMOTE' }
  ) =>
    request<any>(`/api/lms/assessments/${encodeURIComponent(assessmentId)}/start`, {
      method: 'POST',
      body: JSON.stringify(enrollment || {}),
    }),
  smartRequestRemoteAssessment: (
    assessmentId: string,
    payload?: { usn?: string; reason?: string; location_note?: string }
  ) =>
    request<any>(`/api/lms/assessments/${encodeURIComponent(assessmentId)}/remote-request`, {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),
  smartGetRemoteRequestStatus: (assessmentId: string) =>
    request<{ status: 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED'; request: any }>(
      `/api/lms/assessments/${encodeURIComponent(assessmentId)}/remote-request`
    ),
  smartApproveRemoteRequest: (requestId: string, reviewerNote?: string) =>
    request<any>(`/api/lms/remote-requests/${encodeURIComponent(requestId)}/approve`, {
      method: 'POST',
      body: JSON.stringify({ reviewer_note: reviewerNote || '' }),
    }),
  smartRejectRemoteRequest: (requestId: string, reviewerNote?: string) =>
    request<any>(`/api/lms/remote-requests/${encodeURIComponent(requestId)}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reviewer_note: reviewerNote || '' }),
    }),
  smartLogProctorEvent: (attemptId: string, eventType: string, notes: string) =>
    request<any>(`/api/lms/attempts/${encodeURIComponent(attemptId)}/proctor-event`, {
      method: 'POST',
      body: JSON.stringify({ event_type: eventType, notes }),
    }),
  smartGetAttempt: (attemptId: string) => request<any>(`/api/lms/assessments/attempt/${encodeURIComponent(attemptId)}`),
  smartAutosaveAttempt: (attemptId: string, currentCode: string, remainingSeconds?: number) =>
    request<any>(`/api/lms/attempts/${encodeURIComponent(attemptId)}/autosave`, {
      method: 'POST',
      body: JSON.stringify({ current_code: currentCode, remaining_seconds: remainingSeconds }),
    }),
  smartTerminateAttempt: (
    attemptId: string,
    payload: { event_type: string; violation_reason: string; current_code: string; remaining_seconds?: number; timestamp?: string }
  ) =>
    request<any>(`/api/lms/attempts/${encodeURIComponent(attemptId)}/terminate`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  smartSubmitAttempt: (attemptId: string, currentCode: string) => request<any>(`/api/lms/attempts/${encodeURIComponent(attemptId)}/submit`, { method: 'POST', body: JSON.stringify({ current_code: currentCode }) }),
  smartAppealAttempt: (
    attemptId: string,
    appealReason: string,
    meta?: { assessment_id?: string; assessment_title?: string; usn?: string; reg_no?: string }
  ) =>
    request<any>(`/api/lms/attempts/${encodeURIComponent(attemptId)}/appeal`, {
      method: 'POST',
      body: JSON.stringify({
        appeal_reason: appealReason,
        ...(meta || {}),
      }),
    }),
  smartResumeAttempt: (attemptId: string, facultyResumeNote?: string) => request<any>(`/api/lms/attempts/${encodeURIComponent(attemptId)}/resume`, { method: 'POST', body: JSON.stringify({ faculty_resume_note: facultyResumeNote || '' }) }),
  smartConfirmTermination: (attemptId: string, reason?: string) =>
    request<any>(`/api/lms/attempts/${encodeURIComponent(attemptId)}/confirm-termination`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason || '' }),
    }),
  smartStudentGrades: () => request<any[]>('/api/lms/student/grades'),
  smartDisputeGrade: (gradeId: string, studentDisputeNote: string) => request<any>(`/api/lms/grades/${encodeURIComponent(gradeId)}/dispute`, { method: 'POST', body: JSON.stringify({ student_dispute_note: studentDisputeNote }) }),
  smartOverrideGrade: (gradeId: string, newFinalMarks: number, facultyOverrideReason: string) => request<any>(`/api/lms/grades/${encodeURIComponent(gradeId)}/override`, { method: 'PATCH', body: JSON.stringify({ new_final_marks: newFinalMarks, faculty_override_reason: facultyOverrideReason }) }),
  smartProctorQueue: () => request<{ terminated_attempts: any[]; grade_disputes: any[]; remote_requests?: any[] }>('/api/lms/faculty/proctor-queue'),
  projects: () => request<any[]>('/api/codearena/projects'),
  saveProject: (data: any) => request<any>('/api/codearena/projects', { method: 'POST', body: JSON.stringify(data) }),
  renameProject: (id: string, projectName: string) =>
    request<any>(`/api/codearena/projects/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ projectName, projectTitle: projectName }),
    }),
  deleteProject: (id: string) => request<any>(`/api/codearena/projects/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  courseSyllabi: (courseId?: string) => request<any[]>(`/api/lms/course-syllabi${courseId ? `?course_id=${encodeURIComponent(courseId)}` : ''}`),
  updateCourseSyllabus: (courseId: string, data: any) => request<any>(`/api/lms/course-syllabi/${encodeURIComponent(courseId)}`, { method: 'PUT', body: JSON.stringify(data) }),
  courseNotes: (filters?: { courseId?: string; subjectCode?: string }) => {
    const qs = new URLSearchParams();
    if (filters?.courseId) qs.set('course_id', filters.courseId);
    if (filters?.subjectCode) qs.set('subject_code', filters.subjectCode);
    const q = qs.toString();
    return request<any[]>(`/api/lms/course-notes${q ? `?${q}` : ''}`);
  },
  uploadCourseNote: (data: any) => request<any>('/api/lms/course-notes', { method: 'POST', body: JSON.stringify(data) }),
  deleteCourseNote: (noteId: string) => request<any>(`/api/lms/course-notes/${encodeURIComponent(noteId)}`, { method: 'DELETE' }),
  classAssignments: () => request<any[]>('/api/lms/class-assignments'),
  createClassAssignment: (data: any) => request<any>('/api/lms/class-assignments', { method: 'POST', body: JSON.stringify(data) }),
  submitClassAssignment: (assignmentId: string, code: string) => request<any>(`/api/lms/class-assignments/${encodeURIComponent(assignmentId)}/submit`, { method: 'POST', body: JSON.stringify({ code }) }),
  extractQuestionDocument: (data: any) => request<any>('/api/lms/assessments/extract-document', { method: 'POST', body: JSON.stringify(data) }),
};
