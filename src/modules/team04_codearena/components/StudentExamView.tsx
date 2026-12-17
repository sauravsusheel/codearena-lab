import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  Clock,
  Code2,
  Play,
  Send,
  Shield,
  Lock,
  Monitor,
  CheckCircle2,
  Award,
  RefreshCw,
  Terminal,
  Minus,
  Maximize2,
  Minimize2,
  AlertTriangle,
  XCircle,
  PanelLeft,
  PanelLeftClose,
  PanelBottom,
  ChevronUp,
  ChevronDown,
  X,
  FileCode,
} from 'lucide-react';
import { CODEARENA_API_BASE, codeArenaApi, getCodeArenaAuthHeaders } from '../services/codeArenaApi';
import { CodeExecutionService, ExecutionRuntimeMeta } from '../services/codeExecutionService';
import { practiceLogsService } from '../services/practiceLogsService';
import { useAuth } from '../../../context/AuthContext';
import { CampusEventBus } from '../../../core/resilience/EventBus';
import { CodingAssessment, SupportedLanguage } from '../types/codearena.types';
import { ExamEnrollmentModal } from './ExamEnrollmentModal';
import { RemoteProctorGuard } from './RemoteProctorGuard';
import { MarksheetPanel, MarksheetRecord } from './MarksheetPanel';
import { RevaluationPanel } from './RevaluationPanel';
import { InteractiveTerminal, TerminalLogEntry } from './InteractiveTerminal';
import {
  LANGUAGE_DEFAULT_FILENAMES,
  resolveShellCommand,
  VirtualWorkspaceFile,
} from '../utils/interactiveShell';

const EXAM_RUNTIME_OPTIONS: { id: SupportedLanguage; label: string }[] = [
  { id: 'python', label: 'Python 3.12' },
  { id: 'java', label: 'Java 21' },
  { id: 'c', label: 'C17 (GCC 13)' },
  { id: 'cpp', label: 'C++ 20 (GCC 13)' },
  { id: 'javascript', label: 'Node.js 20' },
  { id: 'php', label: 'PHP 8.3' },
  { id: 'r', label: 'R 4.4' },
  { id: 'sql', label: 'SQL / SQLite' },
];

const LANGUAGE_BOILERPLATES: Record<string, string> = {
  python: `import sys\n\ndef solve():\n    data = sys.stdin.read().split()\n    if not data:\n        return\n    # Write your Python 3.12 solution here\n\nif __name__ == "__main__":\n    solve()\n`,
  java: `import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        // Write your Java 21 solution here\n    }\n}\n`,
  c: `#include <stdio.h>\n\nint main() {\n    // Write your C17 solution here\n    return 0;\n}\n`,
  cpp: `#include <iostream>\n#include <vector>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    // Write your C++ 20 solution here\n    return 0;\n}\n`,
  javascript: `const fs = require('fs');\nconst tokens = fs.readFileSync(0, 'utf8').trim().split(/\\s+/);\n\nfunction solve() {\n  // Write your Node.js 20 solution here\n}\n\nsolve();\n`,
  php: `<?php\n$input = trim(stream_get_contents(STDIN));\necho $input;\n?>\n`,
  r: `lines <- readLines(file("stdin"), warn = FALSE)\ncat(paste(lines, collapse = "\\n"), "\\n")\n`,
  sql: `-- SQLite Query\nSELECT 'CodeArena SQL Sandbox Ready' AS status;\n`,
};

function alignStarterCodeWithLanguage(language: string, starterCode?: string): string {
  const lang = String(language || 'python').toLowerCase();
  const code = String(starterCode || '').trim();
  if (!code) return LANGUAGE_BOILERPLATES[lang] || '';
  const isDefaultTemplate = Object.values(LANGUAGE_BOILERPLATES).some((tpl) => tpl.trim() === code);
  if (isDefaultTemplate) return LANGUAGE_BOILERPLATES[lang] || '';
  if (lang === 'java' && (/def\s+\w+\s*\(/.test(code) || /import\s+sys/.test(code) || !/\bclass\b/.test(code))) {
    return LANGUAGE_BOILERPLATES.java;
  }
  if ((lang === 'c' || lang === 'cpp') && (/def\s+\w+\s*\(/.test(code) || /public\s+class/.test(code) || /<\?php/.test(code))) {
    return LANGUAGE_BOILERPLATES[lang];
  }
  if (lang === 'python' && (/public\s+class/.test(code) || /#include\s*</.test(code) || /<\?php/.test(code) || /\bconsole\.log\b/.test(code))) {
    return LANGUAGE_BOILERPLATES.python;
  }
  if (['php', 'r', 'sql', 'javascript'].includes(lang) && (/def\s+\w+\s*\(/.test(code) || /public\s+class/.test(code) || /#include\s*</.test(code))) {
    return LANGUAGE_BOILERPLATES[lang] || '';
  }
  return starterCode || '';
}

interface TerminatedSessionState {
  attemptId: string;
  assessment: CodingAssessment;
  regNo: string;
  systemNo: string;
  code: string;
  remainingSeconds: number;
  violationReason: string;
  violatedAt: string;
  appealStatus: 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED';
  justification: string;
}

class ExamIdeErrorBoundary extends React.Component<
  { children: React.ReactNode; onReset: () => void },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode; onReset: () => void }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown) {
    const message = error instanceof Error ? error.message : 'Unexpected IDE rendering error';
    return { hasError: true, message };
  }

  componentDidCatch(error: unknown) {
    console.error('ExamIdeErrorBoundary caught render crash:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-6 max-w-2xl mx-auto my-8">
          <div className="bg-white rounded-2xl border-2 border-red-200 shadow-lg p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-100 text-red-700 flex items-center justify-center shrink-0">
                <AlertTriangle size={20} />
              </div>
              <div>
                <h2 className="font-serif font-bold text-lg text-slate-900">
                  Sandboxed Exam IDE Interrupted
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  The exam environment encountered a recoverable UI error while initializing this assessment.
                </p>
                {this.state.message && (
                  <p className="mt-2 px-3 py-2 rounded-lg bg-red-50 border border-red-100 font-mono text-[11px] text-red-700">
                    {this.state.message}
                  </p>
                )}
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, message: '' });
                  this.props.onReset();
                }}
                className="px-4 py-2 rounded-xl bg-[#0a1e3b] text-amber-300 font-bold text-xs hover:bg-[#112d57] transition"
              >
                Back to Assessments
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const sanitizePlainQuestionText = (text: unknown): string =>
  String(text ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/`([^`]*)`/g, '$1')
    .trim();

function buildSafeAssessment(
  base: Partial<CodingAssessment> | null | undefined,
  override?: Partial<CodingAssessment> | null
): CodingAssessment {
  const merged = { ...(base || {}), ...(override || {}) } as Partial<CodingAssessment> & {
    description?: string;
  };
  const lang = (merged.course_language || 'python') as SupportedLanguage;
  const durationMinutes = Number(merged.duration_minutes);
  const totalMarks = Number(merged.total_marks);
  const title = merged.title || 'Coding Lab Assessment';
  const problemStatement = sanitizePlainQuestionText(
    merged.problem_statement ||
      merged.description ||
      `${title}\n\nWrite a clean, optimal solution in ${String(lang).toUpperCase()} reading from standard input and printing to standard output.`
  );

  return {
    id: merged.id || `asmt_${Date.now()}`,
    course_id: merged.course_id || '',
    course_code: merged.course_code || 'LAB101',
    course_title: merged.course_title || 'Programming Lab',
    course_language: lang,
    title,
    assessment_type: merged.assessment_type || 'LAB_TEST',
    creation_mode: merged.creation_mode || 'MANUAL',
    topic_tags: merged.topic_tags || '',
    difficulty: merged.difficulty || 'MEDIUM',
    problem_statement: problemStatement,
    input_output_format: sanitizePlainQuestionText(merged.input_output_format || ''),
    constraints: sanitizePlainQuestionText(merged.constraints || ''),
    starter_code: alignStarterCodeWithLanguage(lang, merged.starter_code),
    total_marks: Number.isFinite(totalMarks) && totalMarks > 0 ? totalMarks : 100,
    logic_weight_pct: Number(merged.logic_weight_pct) || 70,
    quality_weight_pct: Number(merged.quality_weight_pct) || 30,
    duration_minutes: Number.isFinite(durationMinutes) && durationMinutes > 0 ? durationMinutes : 60,
    strict_tab_lock: merged.strict_tab_lock ?? true,
    is_published: merged.is_published ?? true,
    test_cases: Array.isArray(merged.test_cases) ? merged.test_cases : [],
    total_sets: merged.total_sets,
    assigned_set_index: merged.assigned_set_index,
    grounded_notes: merged.grounded_notes,
    question_sets: merged.question_sets,
    questions: merged.questions,
    attempt_id: merged.attempt_id,
    attempt_status: merged.attempt_status,
    reg_no: merged.reg_no,
    system_no: merged.system_no,
    remaining_seconds: merged.remaining_seconds,
  };
}

export const StudentExamView: React.FC = () => {
  const { user } = useAuth();
  const [subView, setSubView] = useState<'assessments' | 'marksheet'>('assessments');
  const [assessments, setAssessments] = useState<CodingAssessment[]>([]);
  const [marksheets, setMarksheets] = useState<MarksheetRecord[]>([]);
  const [selectedGradeId, setSelectedGradeId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Enrollment Modal state
  const [enrollTarget, setEnrollTarget] = useState<CodingAssessment | null>(null);
  const [startingExam, setStartingExam] = useState(false);

  // Active Locked Exam IDE state
  const [activeExam, setActiveExam] = useState<{
    attemptId: string;
    assessment: CodingAssessment;
    regNo: string;
    systemNo: string;
    assessmentMode: 'LAB' | 'REMOTE';
    remoteHardwareVerified: boolean;
    assignedSetIndex?: number;
    language: SupportedLanguage;
    code: string;
    remainingSeconds: number;
  } | null>(null);
  const [activeSetQuestionIdx, setActiveSetQuestionIdx] = useState(0);
  const [examIdeWindow, setExamIdeWindow] = useState<'normal' | 'minimized' | 'maximized'>('normal');
  const [showProblemPanel, setShowProblemPanel] = useState(true);
  const [terminalWindowState, setTerminalWindowState] = useState<'normal' | 'maximized' | 'closed'>('normal');
  const [bottomTab, setBottomTab] = useState<'terminal' | 'output'>('terminal');
  const [shellCwd, setShellCwd] = useState('~/workspace');
  const [vfsDirs, setVfsDirs] = useState<string[]>(['samples']);
  const [extraFiles, setExtraFiles] = useState<VirtualWorkspaceFile[]>([]);
  const [terminalLogs, setTerminalLogs] = useState<TerminalLogEntry[]>([
    {
      id: 'exam_term_boot',
      type: 'system',
      text: 'CodeArena Exam Terminal Ready — click Run, Run Sample, or type commands (e.g. python3 main.py <<< "7", help).\n',
    },
  ]);
  const [sampleStdin, setSampleStdin] = useState('');
  const [sampleOutput, setSampleOutput] = useState<{
    stdout: string;
    stderr: string;
    exitCode?: number;
    timeMs?: number;
    executionMode?: ExecutionRuntimeMeta['executionMode'];
    executionLabel?: string;
    fallbackReason?: string | null;
  } | null>(null);
  const [runningSample, setRunningSample] = useState(false);
  const [submittingExam, setSubmittingExam] = useState(false);

  // Terminated Lockout & Appeal State
  const [terminatedSession, setTerminatedSession] = useState<TerminatedSessionState | null>(null);
  const [submittingAppeal, setSubmittingAppeal] = useState(false);
  const [appealError, setAppealError] = useState<string | null>(null);
  const [appealSuccessToast, setAppealSuccessToast] = useState<string | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activeExamRef = useRef(activeExam);
  activeExamRef.current = activeExam;
  const submittingExamRef = useRef(submittingExam);
  submittingExamRef.current = submittingExam;
  const terminatingRef = useRef(false);
  const examStartedAtIsoRef = useRef<string>(new Date().toISOString());
  const examRunsCountRef = useRef<number>(0);
  const examActiveSecondsRef = useRef<number>(0);
  const examIdleSecondsRef = useRef<number>(0);
  const examLastActivityMsRef = useRef<number>(Date.now());
  const examCommittedRef = useRef<boolean>(false);

  const buildExamTelemetryEntry = (
    status: 'In Progress' | 'Completed',
    passedTests = 0,
    totalTests = 0
  ) => {
    const cur = activeExamRef.current;
    if (!cur) return null;
    const activeSec = Math.max(1, examActiveSecondsRef.current);
    const idleSec = Math.max(0, examIdleSecondsRef.current);
    const totalSec = activeSec + idleSec;
    const ratio = totalSec > 0 ? Math.min(100, Math.round((activeSec / totalSec) * 100)) : 100;
    const stationLabel = cur.assessmentMode === 'REMOTE' ? 'Remote' : cur.systemNo || 'PC-01';
    return {
      id: `EXAM:${cur.attemptId}`,
      studentName: user?.name || cur.regNo,
      studentUsn: cur.regNo,
      subjectCode: cur.assessment.course_code || 'EXAM',
      subjectName: cur.assessment.course_title || '',
      school: 'School of Engineering (MCA / CS)',
      practiceMode: 'Exam' as const,
      language: cur.language || cur.assessment.course_language || 'python',
      topicOrProject: cur.assessment.title,
      stationId: stationLabel,
      timeSpentSeconds: activeSec,
      activeSeconds: activeSec,
      idleSeconds: idleSec,
      runsCount: examRunsCountRef.current,
      passedTests,
      totalTests,
      testPassRate: totalTests > 0 ? Math.round((passedTests / totalTests) * 100) : null,
      activeTypingRatio: ratio,
      status,
      sessionStartedAt: examStartedAtIsoRef.current,
      timestamp: new Date().toISOString(),
    };
  };

  // Live Active Student Session Heartbeat (every 10s) for Exam (Lab PC-XX or Remote)
  useEffect(() => {
    if (!activeExam) return;
    examStartedAtIsoRef.current = new Date().toISOString();
    examRunsCountRef.current = 0;
    examActiveSecondsRef.current = 0;
    examIdleSecondsRef.current = 0;
    examLastActivityMsRef.current = Date.now();
    examCommittedRef.current = false;

    const endExamTelemetry = () => {
      if (examCommittedRef.current) return;
      examCommittedRef.current = true;
      const doneEntry = buildExamTelemetryEntry('Completed');
      if (doneEntry) {
        practiceLogsService.saveSessionLogKeepalive(doneEntry);
      }
    };

    const startEntry = buildExamTelemetryEntry('In Progress');
    if (startEntry) void practiceLogsService.saveSessionLog(startEntry);

    const secTimer = window.setInterval(() => {
      if (Date.now() - examLastActivityMsRef.current < 60_000) {
        examActiveSecondsRef.current += 1;
      } else {
        examIdleSecondsRef.current += 1;
      }
    }, 1000);

    const hbTimer = window.setInterval(() => {
      const hbEntry = buildExamTelemetryEntry('In Progress');
      if (hbEntry) void practiceLogsService.saveSessionLog(hbEntry);
    }, 10_000);

    window.addEventListener('pagehide', endExamTelemetry);
    window.addEventListener('beforeunload', endExamTelemetry);
    return () => {
      window.clearInterval(secTimer);
      window.clearInterval(hbTimer);
      window.removeEventListener('pagehide', endExamTelemetry);
      window.removeEventListener('beforeunload', endExamTelemetry);
      endExamTelemetry();
    };
  }, [activeExam?.attemptId]);

  const loadAll = async () => {
    if (user?.role !== 'STUDENT') {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorBanner(null);
    try {
      const [asmtList, gradesList] = await Promise.all([
        codeArenaApi.smartStudentAssessments(),
        codeArenaApi.smartStudentGrades(),
      ]);
      const normalizedAssessments: CodingAssessment[] = Array.isArray(asmtList) ? asmtList : [];
      const normalizedGrades: MarksheetRecord[] = Array.isArray(gradesList)
        ? gradesList.map((g: any) => ({ ...g, grade_id: g.grade_id || g.id }))
        : [];
      setAssessments(normalizedAssessments);
      setMarksheets(normalizedGrades);
      if (normalizedGrades.length && !selectedGradeId) {
        setSelectedGradeId(normalizedGrades[0].grade_id);
      }
    } catch (err: any) {
      setErrorBanner(err?.message || 'Unable to load student exam workspace.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [user?.id, user?.role]);

  // Disable floating AI chatbot whenever exam IDE or lockout screen is active
  useEffect(() => {
    const isLocked = Boolean(activeExam || terminatedSession);
    CampusEventBus.publish('CODEARENA_CHATBOT_LOCK', 'codearena', { locked: isLocked });
    return () => {
      CampusEventBus.publish('CODEARENA_CHATBOT_LOCK', 'codearena', { locked: false });
    };
  }, [Boolean(activeExam), Boolean(terminatedSession)]);

  // Exit Maximize on Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && examIdeWindow === 'maximized') {
        setExamIdeWindow('normal');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [examIdeWindow]);

  // Countdown timer for active exam (waits for pre-exam hardware check in Remote mode)
  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (!activeExam) return;
    if (activeExam.assessmentMode === 'REMOTE' && !activeExam.remoteHardwareVerified) return;

    timerRef.current = setInterval(() => {
      setActiveExam((prev) => {
        if (!prev) return null;
        if (prev.remainingSeconds <= 1) {
          if (timerRef.current) clearInterval(timerRef.current);
          return { ...prev, remainingSeconds: 0 };
        }
        return { ...prev, remainingSeconds: prev.remainingSeconds - 1 };
      });
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [activeExam?.attemptId, activeExam?.assessmentMode, activeExam?.remoteHardwareVerified]);

  // Tab-switch & window blur enforcement while EXAM MODE LOCKED is active
  const triggerTabSwitchViolation = useCallback(
    (
      eventType: 'TAB_SWITCH' | 'WINDOW_BLUR' | 'FACE_MISSING' | 'MULTIPLE_FACES' | 'AUDIO_SPIKE',
      reason: string
    ) => {
      const current = activeExamRef.current;
      if (!current || submittingExamRef.current || terminatingRef.current) return;
      terminatingRef.current = true;
      if (timerRef.current) clearInterval(timerRef.current);

      const snapshot: TerminatedSessionState = {
        attemptId: current.attemptId,
        assessment: current.assessment,
        regNo: current.regNo,
        systemNo: current.systemNo,
        code: current.code,
        remainingSeconds: current.remainingSeconds,
        violationReason: reason,
        violatedAt: new Date().toISOString(),
        appealStatus: 'NONE',
        justification: '',
      };

      setActiveExam(null);
      setExamIdeWindow('normal');
      setTerminatedSession(snapshot);
      setAppealError(null);

      const payload = {
        event_type: eventType,
        violation_reason: reason,
        current_code: current.code,
        remaining_seconds: current.remainingSeconds,
        timestamp: snapshot.violatedAt,
      };

      fetch(`${CODEARENA_API_BASE}/api/lms/attempts/${encodeURIComponent(current.attemptId)}/terminate`, {
        method: 'POST',
        headers: getCodeArenaAuthHeaders(),
        body: JSON.stringify(payload),
        keepalive: true,
      }).catch(() => {
        try {
          navigator.sendBeacon(
            `${CODEARENA_API_BASE}/api/lms/attempts/${encodeURIComponent(current.attemptId)}/terminate`,
            new Blob([JSON.stringify(payload)], { type: 'application/json' })
          );
        } catch {}
      });
    },
    []
  );

  useEffect(() => {
    if (!activeExam || activeExam.assessment.strict_tab_lock === false) return;
    if (activeExam.assessmentMode === 'REMOTE' && !activeExam.remoteHardwareVerified) return;
    terminatingRef.current = false;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        triggerTabSwitchViolation('TAB_SWITCH', 'Tab Switch Detected (document became hidden)');
      }
    };
    const handleWindowBlur = () => {
      triggerTabSwitchViolation('WINDOW_BLUR', 'Window Focus Loss / Tab Switch Detected');
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [activeExam?.attemptId, activeExam?.assessment.strict_tab_lock, triggerTabSwitchViolation]);

  // Poll backend while on Terminated Lock Screen for Faculty Proctor "Grant Permission & Resume Test"
  useEffect(() => {
    if (!terminatedSession || terminatedSession.appealStatus === 'REJECTED') return;

    const interval = setInterval(async () => {
      try {
        const data = await codeArenaApi.smartGetAttempt(terminatedSession.attemptId);
        if (data.status === 'IN_PROGRESS' && data.appeal_status === 'APPROVED') {
          clearInterval(interval);
          terminatingRef.current = false;
          const lang = data.assessment?.course_language || terminatedSession.assessment.course_language || 'python';
          setTerminatedSession(null);
          setActiveExam({
            attemptId: data.attempt_id,
            assessment: { ...terminatedSession.assessment, ...data.assessment },
            regNo: data.reg_no || terminatedSession.regNo,
            systemNo: data.system_no || terminatedSession.systemNo,
            assessmentMode: data.assessment_mode === 'REMOTE' ? 'REMOTE' : 'LAB',
            remoteHardwareVerified: data.assessment_mode !== 'REMOTE',
            assignedSetIndex: data.assigned_set_index || terminatedSession.assessment.assigned_set_index,
            language: lang as SupportedLanguage,
            code: alignStarterCodeWithLanguage(lang, data.current_code || terminatedSession.code),
            remainingSeconds: Number(data.remaining_seconds ?? terminatedSession.remainingSeconds),
          });
        } else if (data.appeal_status === 'REJECTED') {
          setTerminatedSession((prev) => (prev ? { ...prev, appealStatus: 'REJECTED' } : null));
        }
      } catch {}
    }, 3000);

    return () => clearInterval(interval);
  }, [terminatedSession?.attemptId, terminatedSession?.appealStatus]);

  const handleConfirmEnrollAndStart = async ({
    regNo,
    systemNo,
    assessmentMode,
  }: {
    regNo: string;
    systemNo: string;
    assessmentMode: 'LAB' | 'REMOTE';
  }) => {
    if (!enrollTarget) return;
    const targetAssessment = enrollTarget;
    setStartingExam(true);
    setErrorBanner(null);

    try {
      let attemptId = targetAssessment.attempt_id || `local-${Date.now()}`;
      let attemptData: any = null;

      try {
        const started = await codeArenaApi.smartStartAssessment(targetAssessment.id, {
          reg_no: regNo,
          system_no: systemNo,
          assessment_mode: assessmentMode,
        });
        attemptId = started?.attempt_id || attemptId;
        try {
          attemptData = await codeArenaApi.smartGetAttempt(attemptId);
        } catch {
          attemptData = null;
        }
      } catch (err: any) {
        const msg = String(err?.message || '');
        const lower = msg.toLowerCase();

        // If existing attempt is currently terminated, surface the Lockout & Justification screen
        if (targetAssessment.attempt_id && lower.includes('terminated')) {
          let termAttempt: any = null;
          try {
            termAttempt = await codeArenaApi.smartGetAttempt(targetAssessment.attempt_id);
          } catch {
            termAttempt = null;
          }
          const safeTermAssessment = buildSafeAssessment(targetAssessment, termAttempt?.assessment);
          terminatingRef.current = false;
          setTerminatedSession({
            attemptId: termAttempt?.attempt_id || targetAssessment.attempt_id,
            assessment: safeTermAssessment,
            regNo: termAttempt?.reg_no || regNo,
            systemNo: termAttempt?.system_no || systemNo,
            code: termAttempt?.current_code || safeTermAssessment.starter_code || '',
            remainingSeconds: Number(termAttempt?.remaining_seconds ?? 0),
            violationReason: termAttempt?.violation_reason || 'Tab switch violation',
            violatedAt: new Date().toISOString(),
            appealStatus: (termAttempt?.appeal_status || 'NONE') as any,
            justification: '',
          });
          setEnrollTarget(null);
          return;
        }

        // Preserve explicit already-submitted / 409 conflicts inside the modal
        if (lower.includes('already submitted') || lower.includes('409')) {
          throw err;
        }

        // Fallback gracefully to client-side sandboxed exam session on 401/403/404 or network issues
        console.warn('Exam backend check-in fell back to local session:', msg);
        setErrorBanner(
          'Backend check-in could not sync station state — running in local sandboxed exam mode.'
        );
      }

      const safeAssessment = buildSafeAssessment(targetAssessment, attemptData?.assessment);
      const lang = safeAssessment.course_language || 'python';
      const resolvedCode = alignStarterCodeWithLanguage(
        lang,
        attemptData?.current_code || safeAssessment.starter_code
      );
      const rawSeconds = Number(
        attemptData?.remaining_seconds ??
          targetAssessment.remaining_seconds ??
          safeAssessment.duration_minutes * 60
      );
      const remainingSeconds =
        Number.isFinite(rawSeconds) && rawSeconds > 0
          ? rawSeconds
          : safeAssessment.duration_minutes * 60;

      terminatingRef.current = false;
      setExamIdeWindow('normal');
      setShowProblemPanel(true);
      setTerminalWindowState('normal');
      setBottomTab('terminal');
      setActiveSetQuestionIdx(0);
      setSampleStdin('');
      setSampleOutput(null);
      setExtraFiles([]);
      setTerminalLogs([
        {
          id: `exam_boot_${Date.now()}`,
          type: 'system',
          text: `Locked Exam Environment initialized (${lang.toUpperCase()}). Type "help" for commands or click Run.\n`,
        },
      ]);
      const stationMatch = String(attemptData?.system_no || systemNo || 'PC-01').match(/(\d+)/);
      const stationNum = stationMatch ? Math.max(1, Number(stationMatch[1])) : 1;
      const totalSets = Math.max(1, Number(safeAssessment.total_sets || 1));
      const computedSetIndex =
        Number(attemptData?.assigned_set_index || safeAssessment.assigned_set_index) ||
        (((stationNum - 1) % totalSets) + 1);
      setActiveExam({
        attemptId,
        assessment: safeAssessment,
        regNo: attemptData?.reg_no || regNo,
        systemNo: attemptData?.system_no || systemNo,
        assessmentMode,
        remoteHardwareVerified: assessmentMode === 'LAB',
        assignedSetIndex: computedSetIndex,
        language: lang as SupportedLanguage,
        code: resolvedCode,
        remainingSeconds,
      });
      setEnrollTarget(null);
    } finally {
      setStartingExam(false);
    }
  };

  useEffect(() => {
    if (!activeExam) return;
    const onShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === '`') {
        e.preventDefault();
        setTerminalWindowState((prev) => (prev === 'closed' ? 'normal' : 'closed'));
      }
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, [activeExam]);

  const appendExamTerminal = (type: TerminalLogEntry['type'], text: string) => {
    setTerminalLogs((prev) => [
      ...prev.slice(-180),
      { id: `${type}_${Date.now()}_${Math.random()}`, type, text },
    ]);
  };

  const executeExamCode = async (opts?: {
    overrideLang?: SupportedLanguage;
    overrideCode?: string;
    overrideStdin?: string;
    switchToOutputTab?: boolean;
    skipPromptLog?: boolean;
  }) => {
    if (!activeExam) return;
    examLastActivityMsRef.current = Date.now();
    examRunsCountRef.current += 1;
    const progressEntry = buildExamTelemetryEntry('In Progress');
    if (progressEntry) void practiceLogsService.saveSessionLog(progressEntry);

    const lang = (opts?.overrideLang || activeExam.language || activeExam.assessment.course_language || 'python') as SupportedLanguage;
    const sourceCode = opts?.overrideCode ?? activeExam.code ?? '';
    const stdinVal = opts?.overrideStdin ?? sampleStdin;
    const activeFile = LANGUAGE_DEFAULT_FILENAMES[lang] || 'main.py';

    if (terminalWindowState === 'closed') {
      setTerminalWindowState('normal');
    }
    if (opts?.switchToOutputTab) {
      setBottomTab('output');
    }
    if (!opts?.skipPromptLog) {
      appendExamTerminal('prompt', `student@codearena:${shellCwd}$ run ${activeFile}`);
    }
    setRunningSample(true);
    try {
      const res = await CodeExecutionService.runBatch(lang, sourceCode, stdinVal);
      const nextOut = {
        stdout: res.stdout || '',
        stderr: res.stderr || '',
        exitCode: res.exitCode ?? 0,
        timeMs: res.timeMs ?? 0,
        executionMode: res.executionMode,
        executionLabel: res.executionLabel,
        fallbackReason: res.fallbackReason || null,
      };
      setSampleOutput(nextOut);
      if (nextOut.stdout) appendExamTerminal('stdout', nextOut.stdout.endsWith('\n') ? nextOut.stdout : `${nextOut.stdout}\n`);
      if (nextOut.stderr) appendExamTerminal('stderr', nextOut.stderr.endsWith('\n') ? nextOut.stderr : `${nextOut.stderr}\n`);
      appendExamTerminal(
        'system',
        `[Exited ${nextOut.exitCode} in ${nextOut.timeMs}ms via ${nextOut.executionLabel || 'Sandbox'}]\n`
      );
    } catch (err: any) {
      const msg = err?.message || 'Sandbox execution error';
      setSampleOutput({
        stdout: '',
        stderr: msg,
        exitCode: 1,
        timeMs: 0,
        executionMode: 'fallback',
        executionLabel: 'Client Mock Fallback',
        fallbackReason: msg,
      });
      appendExamTerminal('stderr', `${msg}\n`);
    } finally {
      setRunningSample(false);
    }
  };

  const handleRunSample = async () => {
    await executeExamCode({ switchToOutputTab: false });
  };

  const handleExamTerminalCommand = (rawInput: string) => {
    if (!activeExam) return;
    examLastActivityMsRef.current = Date.now();
    const curLang = (activeExam.language || 'python') as SupportedLanguage;
    const activeFile = LANGUAGE_DEFAULT_FILENAMES[curLang] || 'main.py';
    const workspaceFiles: VirtualWorkspaceFile[] = [
      { name: activeFile, content: activeExam.code || '' },
      ...extraFiles.filter((f) => f.name !== activeFile),
    ];

    appendExamTerminal('prompt', `student@codearena:${shellCwd}$ ${rawInput.trim()}`);
    const action = resolveShellCommand({
      rawInput,
      shellCwd,
      vfsDirs,
      files: workspaceFiles,
      activeFileName: activeFile,
      activeLanguage: curLang,
      activeCode: activeExam.code || '',
      defaultStdin: sampleStdin,
    });

    if (action.type === 'noop') return;
    if (action.type === 'clear') {
      setTerminalLogs([]);
      return;
    }
    if (action.type === 'print') {
      appendExamTerminal(action.stream, action.text);
      return;
    }
    if (action.type === 'mkdir') {
      setVfsDirs((prev) => [...prev, action.dir]);
      return;
    }
    if (action.type === 'cd') {
      setShellCwd(action.nextCwd);
      return;
    }
    if (action.type === 'touch') {
      if (!workspaceFiles.some((f) => f.name === action.fileName)) {
        setExtraFiles((prev) => [...prev, { name: action.fileName, content: '' }]);
      }
      return;
    }
    if (action.type === 'rm') {
      if (action.fileName === activeFile) {
        appendExamTerminal('stderr', `rm: cannot remove active exam file '${activeFile}'\n`);
        return;
      }
      setExtraFiles((prev) => prev.filter((f) => f.name !== action.fileName));
      appendExamTerminal('system', `Removed ${action.fileName}\n`);
      return;
    }
    if (action.type === 'execute') {
      void executeExamCode({
        overrideLang: action.language,
        overrideCode: action.code,
        overrideStdin: action.stdin,
        skipPromptLog: true,
      });
    }
  };

  const handleSubmitAndEvaluate = async () => {
    if (!activeExam || submittingExam) return;
    setSubmittingExam(true);
    submittingExamRef.current = true;
    setErrorBanner(null);
    try {
      if (activeExam.attemptId.startsWith('local-')) {
        const lang = (activeExam.assessment?.course_language || 'python') as SupportedLanguage;
        const firstInput = activeExam.assessment?.test_cases?.[0]?.input_data || sampleStdin || '';
        const res = await codeArenaApi.run(lang, activeExam.code || '', firstInput).catch(() => null);
        setSampleOutput({
          stdout: res?.stdout || 'Submission recorded in local fallback session.',
          stderr: res?.stderr || '',
          exitCode: res?.exitCode ?? 0,
          timeMs: res?.timeMs ?? 0,
        });
        if (timerRef.current) clearInterval(timerRef.current);
        setActiveExam(null);
        setExamIdeWindow('normal');
        await loadAll();
        return;
      }
      await codeArenaApi
        .smartAutosaveAttempt(activeExam.attemptId, activeExam.code, activeExam.remainingSeconds)
        .catch(() => {});
      const evaluated: MarksheetRecord = await codeArenaApi.smartSubmitAttempt(
        activeExam.attemptId,
        activeExam.code
      );
      examCommittedRef.current = true;
      const doneEntry = buildExamTelemetryEntry(
        'Completed',
        Number(evaluated.passed_cases || 0),
        Number(evaluated.total_cases || 0)
      );
      if (doneEntry) void practiceLogsService.saveSessionLog(doneEntry);
      if (timerRef.current) clearInterval(timerRef.current);
      setActiveExam(null);
      setExamIdeWindow('normal');
      await loadAll();
      setSelectedGradeId(evaluated.grade_id);
      setSubView('marksheet');
    } catch (err: any) {
      setErrorBanner(err?.message || 'Assessment evaluation failed.');
    } finally {
      setSubmittingExam(false);
      submittingExamRef.current = false;
    }
  };

  const dismissTerminatedScreen = () => {
    setTerminatedSession(null);
    setAppealError(null);
    setAppealSuccessToast(null);
    void loadAll();
  };

  const handleSubmitJustification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!terminatedSession) return;
    if (terminatedSession.justification.trim().length < 5) {
      setAppealError('Please enter a brief justification (at least 5 characters).');
      return;
    }
    setSubmittingAppeal(true);
    setAppealError(null);
    setAppealSuccessToast(null);
    try {
      const res = await codeArenaApi.smartAppealAttempt(
        terminatedSession.attemptId,
        terminatedSession.justification.trim(),
        {
          assessment_id: terminatedSession.assessment.id,
          assessment_title: terminatedSession.assessment.title,
          usn: terminatedSession.regNo || user?.employeeId || user?.id,
          reg_no: terminatedSession.regNo || user?.employeeId || user?.id,
        }
      );
      setTerminatedSession((prev) =>
        prev
          ? {
              ...prev,
              attemptId: res?.attempt_id || prev.attemptId,
              appealStatus: 'PENDING',
            }
          : null
      );
      setAppealSuccessToast('Justification sent to Faculty Proctor for review');
    } catch (err: any) {
      setAppealError(err?.message || 'Failed to submit justification.');
    } finally {
      setSubmittingAppeal(false);
    }
  };

  const formatCountdown = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return h > 0
      ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // SESSION TERMINATED LOCK SCREEN
  if (terminatedSession) {
    return (
      <div className="p-4 sm:p-6 lg:p-8 max-w-3xl mx-auto">
        <div className="bg-white rounded-2xl border-2 border-red-400 shadow-2xl overflow-hidden">
          <div className="bg-gradient-to-r from-red-700 to-red-800 px-6 py-5 text-white flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-white/15">
                <XCircle size={26} />
              </div>
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-red-200">
                  TERMINATED — TAB SWITCH VIOLATION
                </div>
                <h2 className="font-serif font-bold text-xl">Session Terminated</h2>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-right font-mono text-xs bg-black/25 px-3 py-1.5 rounded-xl">
                <div>Remaining: {formatCountdown(terminatedSession.remainingSeconds)}</div>
                <div className="text-red-200">{terminatedSession.systemNo} · {terminatedSession.regNo}</div>
              </div>
              <button
                type="button"
                onClick={dismissTerminatedScreen}
                aria-label="Close terminated session screen"
                title="Close and return to Assessments"
                className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white transition shrink-0"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          <div className="p-6 space-y-5">
            {appealSuccessToast && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800 flex items-center gap-2">
                <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                <span>{appealSuccessToast}</span>
              </div>
            )}

            <div className="rounded-xl bg-red-50 border border-red-200 p-4 flex items-start gap-3 text-xs text-red-900">
              <AlertTriangle size={18} className="text-red-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold">
                  Assessment Terminated: Tab switching or window focus loss is strictly prohibited during Exam Mode.
                </p>
                <p className="text-red-700">
                  Your code buffer and remaining timer ({formatCountdown(terminatedSession.remainingSeconds)}) for{' '}
                  <strong>{terminatedSession.assessment.title}</strong> were saved at{' '}
                  {new Date(terminatedSession.violatedAt).toLocaleTimeString()}.
                </p>
              </div>
            </div>

            {terminatedSession.appealStatus === 'REJECTED' ? (
              <div className="rounded-xl bg-red-100 border border-red-300 p-4 text-center space-y-2">
                <div className="font-bold text-red-900 text-sm">
                  Permanent Termination Confirmed by Faculty Proctor
                </div>
                <p className="text-xs text-red-800">
                  This exam attempt has been locked permanently. Contact your course coordinator if further review is required.
                </p>
                <button
                  type="button"
                  onClick={dismissTerminatedScreen}
                  className="mt-2 px-4 py-2 rounded-xl bg-red-700 text-white text-xs font-bold hover:bg-red-800"
                >
                  Back to Assessments
                </button>
              </div>
            ) : terminatedSession.appealStatus === 'PENDING' ? (
              <div className="rounded-xl bg-amber-50 border border-amber-300 p-5 text-center space-y-3">
                <div className="inline-flex items-center gap-2 text-amber-900 font-bold text-sm">
                  <RefreshCw size={16} className="animate-spin text-amber-600" />
                  <span>Awaiting Faculty Proctor Permission to Resume...</span>
                </div>
                <p className="text-xs text-amber-800">
                  Your justification has been sent to the Faculty Proctor &amp; Re-evaluation Queue. As soon as your instructor clicks <strong>Grant Permission &amp; Resume Test</strong>, your Exam IDE will unlock automatically.
                </p>
                <div className="mt-2 p-3 rounded-lg bg-white border border-amber-200 text-left text-xs text-slate-700">
                  <span className="font-bold">Submitted Justification: </span>
                  {terminatedSession.justification}
                </div>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={dismissTerminatedScreen}
                    className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-50 transition"
                  >
                    Back to Assessments
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitJustification} className="space-y-3">
                {appealError && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
                    {appealError}
                  </div>
                )}
                <label className="block text-xs font-bold text-slate-700">
                  Justification for Faculty Proctor Review
                </label>
                <textarea
                  rows={3}
                  value={terminatedSession.justification}
                  onChange={(e) =>
                    setTerminatedSession((prev) => (prev ? { ...prev, justification: e.target.value } : null))
                  }
                  placeholder="Explain why you switched tabs or lost window focus (e.g., Accidental Alt+Tab or system pop-up notification)..."
                  className="w-full border border-slate-300 rounded-xl p-3 text-xs focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="submit"
                    disabled={submittingAppeal}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-[#0a1e3b] text-amber-300 font-bold text-xs hover:bg-[#112d57] transition disabled:opacity-50"
                  >
                    {submittingAppeal ? 'Submitting Justification...' : 'Submit Justification to Faculty'}
                  </button>
                  <button
                    type="button"
                    onClick={dismissTerminatedScreen}
                    className="py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs border border-slate-300 transition"
                  >
                    Back to Assessments
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  // LOCKED EXAM MODE IDE
  if (activeExam) {
    const safeAssessment = buildSafeAssessment(activeExam.assessment);
    const activeLang = (activeExam.language || safeAssessment.course_language || 'python') as SupportedLanguage;
    const activeFileName = LANGUAGE_DEFAULT_FILENAMES[activeLang] || 'main.py';
    const isMaximized = examIdeWindow === 'maximized';
    const isMinimized = examIdeWindow === 'minimized';
    const safeCode = activeExam.code ?? safeAssessment.starter_code ?? '';
    const lineCount = Math.max(1, safeCode.split('\n').length);
    const assignedSetQuestions = Array.isArray(safeAssessment.questions) && safeAssessment.questions.length > 0
      ? safeAssessment.questions
      : null;
    const currentSetQuestion = assignedSetQuestions
      ? (assignedSetQuestions[activeSetQuestionIdx] || assignedSetQuestions[0])
      : null;
    const displayedTitle = currentSetQuestion?.title || safeAssessment.title;
    const displayedStatement = sanitizePlainQuestionText(
      currentSetQuestion?.problem_statement || safeAssessment.problem_statement
    );
    const sampleCases = Array.isArray(currentSetQuestion?.test_cases)
      ? currentSetQuestion.test_cases.filter((tc) => !tc.is_hidden)
      : (Array.isArray(safeAssessment.test_cases) ? safeAssessment.test_cases : []);
    const displaySetNum = activeExam.assignedSetIndex || safeAssessment.assigned_set_index || 1;

    return (
      <ExamIdeErrorBoundary
        onReset={() => {
          if (timerRef.current) clearInterval(timerRef.current);
          setActiveExam(null);
          setExamIdeWindow('normal');
          setErrorBanner(null);
        }}
      >
        <div
          className={
            isMaximized
              ? 'fixed inset-0 z-50 bg-slate-950 p-3 sm:p-4 flex flex-col gap-3 overflow-hidden'
              : 'p-4 sm:p-5 lg:p-6 space-y-3.5 max-w-[1440px] mx-auto'
          }
        >
          {/* Pinned Exam Mode Header with Compact Top-Docked AI Proctor Camera */}
          <div className="rounded-2xl border border-amber-400/50 bg-[#08172c] text-white px-4 py-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3 shadow-lg shrink-0">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center flex-wrap gap-2 text-xs">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500 text-[#0a1e3b] font-extrabold">
                  <Lock size={11} />
                  EXAM MODE LOCKED
                </span>
                <span className="px-2 py-0.5 rounded bg-white/10 font-mono text-amber-200">
                  {safeAssessment.course_code}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 font-mono font-bold text-emerald-200">
                  Question Set #{displaySetNum}{safeAssessment.total_sets && safeAssessment.total_sets > 1 ? ` of ${safeAssessment.total_sets}` : ''}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 font-mono text-sky-200">
                  <Monitor size={11} />
                  Station: {activeExam.systemNo || 'PC-01'}
                </span>
                {activeExam.assessmentMode === 'REMOTE' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/50 font-bold text-rose-200">
                    AI PROCTORED
                  </span>
                )}
                <span className="font-mono text-slate-300">Reg No: {activeExam.regNo || '24MCA002'}</span>
              </div>
              <h2 className="font-serif font-bold text-base sm:text-lg truncate">{displayedTitle}</h2>
              {Array.isArray(safeAssessment.grounded_notes) && safeAssessment.grounded_notes.length > 0 && (
                <div className="text-[10px] font-semibold text-amber-300 truncate">
                  Syllabus Grounded in: {safeAssessment.grounded_notes.map((n) => n.title).join(', ')}
                </div>
              )}
              <p className="text-[11px] text-slate-300">
                Tab switching or window focus loss will auto-terminate this session.
              </p>
            </div>

            <div className="flex items-center flex-wrap gap-3 shrink-0">
              <div
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl font-mono font-bold text-base border ${
                  activeExam.remainingSeconds < 300
                    ? 'bg-red-600/30 border-red-400 text-red-200 animate-pulse'
                    : 'bg-white/10 border-white/15 text-white'
                }`}
              >
                <Clock size={16} className="text-amber-400" />
                <span>{formatCountdown(Math.max(0, Number(activeExam.remainingSeconds) || 0))}</span>
              </div>

              <button
                type="button"
                onClick={handleSubmitAndEvaluate}
                disabled={submittingExam}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition disabled:opacity-50"
              >
                <Send size={14} />
                <span>{submittingExam ? 'Evaluating...' : 'Submit & Run'}</span>
              </button>

              {activeExam.assessmentMode === 'REMOTE' && (
                <RemoteProctorGuard
                  attemptId={activeExam.attemptId}
                  studentName={user?.name || 'Student'}
                  usn={activeExam.regNo || user?.employeeId || '24MCA003'}
                  hardwareVerified={activeExam.remoteHardwareVerified}
                  compactTopDock
                  onHardwareVerified={() =>
                    setActiveExam((prev) => (prev ? { ...prev, remoteHardwareVerified: true } : null))
                  }
                  onViolation={(eventType, reason) => triggerTabSwitchViolation(eventType, reason)}
                  onExitPrecheck={() => {
                    setActiveExam(null);
                    setErrorBanner(null);
                  }}
                />
              )}
            </div>
          </div>

          {errorBanner && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700 shrink-0">
              {errorBanner}
            </div>
          )}

          {/* Main Side-by-Side Workspace: Collapsible Problem Statement Slider + Full-Width VS Code IDE */}
          <div className={`flex flex-col lg:flex-row gap-3 ${isMaximized ? 'flex-1 min-h-0' : 'min-h-[680px]'}`}>
            {/* Collapsible Left Problem Statement Drawer */}
            {showProblemPanel && (
              <aside className="w-full lg:w-[400px] xl:w-[440px] shrink-0 bg-white rounded-2xl border border-slate-200 p-4 space-y-3.5 shadow-sm flex flex-col overflow-hidden">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 shrink-0">
                  <div className="flex items-center gap-2">
                    <h3 className="font-serif font-bold text-base text-cu-navy">Problem Statement</h3>
                    <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200">
                      {safeAssessment.total_marks} Marks
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowProblemPanel(false)}
                    title="Collapse Problem Statement for full-width IDE"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-500 hover:text-cu-navy hover:bg-slate-100 transition"
                  >
                    <PanelLeftClose size={14} />
                    <span>Hide</span>
                  </button>
                </div>

                {assignedSetQuestions && assignedSetQuestions.length > 1 && (
                  <div className="flex flex-wrap gap-1.5 shrink-0">
                    {assignedSetQuestions.map((q, qIdx) => (
                      <button
                        key={q.id || qIdx}
                        type="button"
                        onClick={() => setActiveSetQuestionIdx(qIdx)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                          qIdx === activeSetQuestionIdx
                            ? 'bg-[#08172c] text-amber-300'
                            : 'bg-slate-100 text-slate-600 hover:text-cu-navy'
                        }`}
                      >
                        Question {qIdx + 1}
                      </button>
                    ))}
                  </div>
                )}

                <div className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed font-mono bg-slate-50 p-3.5 rounded-xl border border-slate-100 flex-1 min-h-[180px] overflow-y-auto">
                  {displayedStatement}
                </div>

                {sampleCases.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-100 shrink-0">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Sample Test Case{sampleCases.length > 1 ? 's' : ''}
                    </div>
                    <div className="grid grid-cols-1 gap-2 max-h-36 overflow-y-auto">
                      {sampleCases.slice(0, 2).map((tc, idx) => (
                        <div key={tc.id || idx} className="rounded-lg bg-slate-50 border border-slate-200 p-2 text-[11px] font-mono flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-slate-500 truncate">
                              In: <span className="text-slate-800">{tc.input_data || '(empty)'}</span>
                            </div>
                            <div className="text-slate-500 truncate">
                              Out: <span className="text-emerald-700">{tc.expected_output || '(empty)'}</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSampleStdin(tc.input_data || '')}
                            className="shrink-0 px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-sans font-bold text-slate-600 hover:text-cu-navy hover:border-amber-400"
                          >
                            Use Input
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Custom Stdin Test */}
                <div className="space-y-2 pt-2 border-t border-slate-100 shrink-0">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                      <Terminal size={13} className="text-cu-navy" />
                      <span>Custom Stdin</span>
                    </span>
                    <button
                      type="button"
                      onClick={handleRunSample}
                      disabled={runningSample}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#0a1e3b] text-amber-300 font-bold text-xs hover:bg-[#112d57] disabled:opacity-50"
                    >
                      <Play size={11} />
                      <span>{runningSample ? 'Running...' : 'Run Sample'}</span>
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={sampleStdin}
                    onChange={(e) => setSampleStdin(e.target.value)}
                    placeholder="Enter custom standard input..."
                    className="w-full border border-slate-300 rounded-xl p-2 text-xs font-mono bg-slate-50 focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                </div>
              </aside>
            )}

            {/* Full VS Code IDE Container (Expands to 100% Width when Problem Statement is Collapsed) */}
            <div className="flex-1 min-w-0 bg-[#1e1e1e] rounded-2xl border border-slate-800 overflow-hidden flex flex-col shadow-xl">
              {/* VS Code Top Title & Layout Toolbar */}
              <div className="bg-[#252526] px-3 py-2 border-b border-[#333337] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-200 shrink-0">
                <div className="flex items-center flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setShowProblemPanel((prev) => !prev)}
                    title={showProblemPanel ? 'Hide Problem Statement Slider' : 'Show Problem Statement Slider'}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition ${
                      showProblemPanel
                        ? 'bg-[#333337] border-[#45454a] text-slate-200 hover:bg-[#3e3e42]'
                        : 'bg-amber-500/20 border-amber-400/50 text-amber-300 hover:bg-amber-500/30'
                    }`}
                  >
                    {showProblemPanel ? <PanelLeftClose size={13} /> : <PanelLeft size={13} />}
                    <span>Problem Statement</span>
                  </button>

                  <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1e1e1e] border border-[#3e3e42] text-[11px] font-mono text-amber-300">
                    <FileCode size={12} className="text-sky-400" />
                    <span>{activeFileName}</span>
                  </div>

                  <select
                    aria-label="Select Exam Programming Runtime"
                    value={activeLang}
                    onChange={(e) => {
                      const nextLang = e.target.value as SupportedLanguage;
                      setActiveExam((prev) => {
                        if (!prev) return null;
                        const aligned = alignStarterCodeWithLanguage(nextLang, prev.code);
                        return { ...prev, language: nextLang, code: aligned };
                      });
                    }}
                    className="bg-[#1e1e1e] border border-[#3e3e42] text-slate-200 text-[11px] font-semibold rounded-lg px-2 py-1 focus:outline-none focus:border-amber-400"
                  >
                    {EXAM_RUNTIME_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  <span className="text-[11px] font-mono text-slate-400 hidden sm:inline">
                    {lineCount} lines
                  </span>

                  {sampleOutput?.executionLabel && (
                    <span
                      title={sampleOutput.fallbackReason || sampleOutput.executionLabel}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-mono border ${
                        sampleOutput.executionMode === 'docker'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                      }`}
                    >
                      {sampleOutput.executionLabel}
                    </span>
                  )}
                </div>

                {/* Top-Right VS Code Window & Run Controls */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void executeExamCode({ switchToOutputTab: false })}
                    disabled={runningSample}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] transition disabled:opacity-50 mr-1"
                  >
                    <Play size={11} />
                    <span>{runningSample ? 'Running...' : 'Run'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowProblemPanel((prev) => !prev)}
                    title={showProblemPanel ? 'Hide Problem Statement (Ctrl+B)' : 'Show Problem Statement'}
                    aria-label="Toggle Problem Statement Slider"
                    className={`p-1.5 rounded-lg transition ${
                      showProblemPanel ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:text-white hover:bg-[#333337]'
                    }`}
                  >
                    <PanelLeft size={14} />
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setTerminalWindowState((prev) => (prev === 'closed' ? 'normal' : 'closed'))
                    }
                    title={terminalWindowState === 'closed' ? 'Open Terminal (Ctrl+`)' : 'Close Terminal (Ctrl+`)'}
                    aria-label="Toggle Terminal Panel"
                    className={`p-1.5 rounded-lg transition ${
                      terminalWindowState !== 'closed'
                        ? 'bg-sky-500/20 text-sky-300'
                        : 'text-slate-400 hover:text-white hover:bg-[#333337]'
                    }`}
                  >
                    <PanelBottom size={14} />
                  </button>

                  <button
                    type="button"
                    onClick={() => setExamIdeWindow((prev) => (prev === 'minimized' ? 'normal' : 'minimized'))}
                    title={isMinimized ? 'Restore Editor' : 'Minimize IDE'}
                    aria-label="Minimize Exam IDE"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#333337] transition"
                  >
                    <Minus size={14} />
                  </button>

                  <button
                    type="button"
                    onClick={() => setExamIdeWindow((prev) => (prev === 'maximized' ? 'normal' : 'maximized'))}
                    title={isMaximized ? 'Restore IDE Size' : 'Maximize Full IDE'}
                    aria-label="Maximize or Restore Full IDE"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#333337] transition"
                  >
                    {isMaximized ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                  </button>
                </div>
              </div>

              {isMinimized ? (
                <div className="bg-[#252526] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-amber-300 font-bold">{activeFileName} ({activeLang.toUpperCase()})</span>
                    <span>{lineCount} lines buffered</span>
                    {sampleOutput && (
                      <span className="font-mono text-[11px] text-emerald-300">
                        Last Run: Exited {sampleOutput.exitCode ?? 0} ({sampleOutput.timeMs ?? 0}ms)
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setExamIdeWindow('normal')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 text-[#0a1e3b] font-bold text-xs hover:bg-amber-400 transition"
                  >
                    <Maximize2 size={12} />
                    <span>Restore IDE</span>
                  </button>
                </div>
              ) : (
                <div className="flex-1 min-h-0 flex flex-col">
                  {/* Editor Pane (hidden only when terminal is maximized to full panel height) */}
                  {terminalWindowState !== 'maximized' && (
                    <div className="flex-1 min-h-[260px] flex bg-[#1e1e1e] overflow-hidden relative">
                      <div
                        aria-hidden="true"
                        className="w-11 py-3 pr-2.5 text-right select-none font-mono text-[11px] leading-[1.6] text-slate-500 bg-[#1e1e1e] border-r border-[#2d2d30] overflow-hidden shrink-0"
                      >
                        {Array.from({ length: lineCount }, (_, idx) => (
                          <div key={idx}>{idx + 1}</div>
                        ))}
                      </div>
                      <textarea
                        value={safeCode}
                        onChange={(e) => {
                          examLastActivityMsRef.current = Date.now();
                          const nextVal = e.target.value;
                          setActiveExam((prev) => (prev ? { ...prev, code: nextVal } : null));
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Tab') {
                            e.preventDefault();
                            const el = e.currentTarget;
                            const start = el.selectionStart;
                            const end = el.selectionEnd;
                            const updated = `${safeCode.slice(0, start)}    ${safeCode.slice(end)}`;
                            setActiveExam((prev) => (prev ? { ...prev, code: updated } : null));
                            requestAnimationFrame(() => {
                              el.selectionStart = el.selectionEnd = start + 4;
                            });
                          } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                            e.preventDefault();
                            void executeExamCode();
                          }
                        }}
                        spellCheck={false}
                        className="w-full flex-1 bg-[#1e1e1e] text-[#d4d4d4] font-mono text-xs p-3 resize-none outline-none leading-[1.6] overflow-y-auto"
                        placeholder="// Write your solution here..."
                      />
                    </div>
                  )}

                  {/* Re-open bar when bottom Terminal is closed */}
                  {terminalWindowState === 'closed' && (
                    <div className="bg-[#18181b] border-t border-[#2d2d30] px-3 py-1.5 flex items-center justify-between text-[11px] text-slate-400 shrink-0">
                      <span>Terminal hidden</span>
                      <button
                        type="button"
                        onClick={() => setTerminalWindowState('normal')}
                        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-[#252526] border border-[#3e3e42] text-slate-200 hover:text-white font-semibold"
                      >
                        <Terminal size={11} className="text-emerald-400" />
                        <span>Open Terminal (Ctrl+`)</span>
                      </button>
                    </div>
                  )}

                  {/* Bottom VS Code Terminal & Sample Test Output Panel */}
                  {(terminalWindowState === 'normal' || terminalWindowState === 'maximized') && (
                    <div
                      className={`border-t border-[#333337] bg-[#101722] flex flex-col shrink-0 ${
                        terminalWindowState === 'maximized' ? 'flex-1 min-h-[420px]' : 'h-[250px]'
                      }`}
                    >
                      {/* Bottom Panel Header */}
                      <div className="bg-[#18181b] px-3 py-1.5 border-b border-[#2d2d30] flex items-center justify-between text-[11px] shrink-0">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setBottomTab('terminal')}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded font-bold transition ${
                              bottomTab === 'terminal'
                                ? 'bg-[#101722] text-emerald-300 border-b-2 border-emerald-400'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            <Terminal size={12} />
                            <span>Terminal</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setBottomTab('output')}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded font-bold transition ${
                              bottomTab === 'output'
                                ? 'bg-[#101722] text-amber-300 border-b-2 border-amber-400'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            <span>Sample Test Output</span>
                            {sampleOutput && (
                              <span
                                className={`px-1.5 py-0.2 rounded text-[9px] font-mono ${
                                  (sampleOutput.exitCode ?? 0) === 0
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : 'bg-rose-500/20 text-rose-300'
                                }`}
                              >
                                Exit {sampleOutput.exitCode ?? 0}
                              </span>
                            )}
                          </button>
                        </div>

                        {/* Top-Right Terminal Maximize / Minimize / Close Controls */}
                        <div className="flex items-center gap-1.5">
                          {sampleOutput && (
                            <span className="hidden sm:inline font-mono text-[10px] text-slate-400 mr-1">
                              {sampleOutput.timeMs ?? 0}ms
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setTerminalWindowState((prev) =>
                                prev === 'maximized' ? 'normal' : 'maximized'
                              )
                            }
                            title={
                              terminalWindowState === 'maximized'
                                ? 'Minimize Terminal Panel'
                                : 'Maximize Terminal Panel'
                            }
                            aria-label={
                              terminalWindowState === 'maximized'
                                ? 'Minimize Terminal Panel'
                                : 'Maximize Terminal Panel'
                            }
                            className="p-1 rounded hover:bg-[#2d2d30] text-slate-300 hover:text-white transition"
                          >
                            {terminalWindowState === 'maximized' ? (
                              <ChevronDown size={14} />
                            ) : (
                              <ChevronUp size={14} />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => setTerminalWindowState('closed')}
                            title="Close Terminal Panel"
                            aria-label="Close Terminal Panel"
                            className="p-1 rounded hover:bg-[#2d2d30] text-slate-400 hover:text-white transition"
                          >
                            <X size={13} />
                          </button>
                        </div>
                      </div>

                      {/* Bottom Panel Content */}
                      <div className="flex-1 min-h-0 overflow-hidden">
                        {bottomTab === 'terminal' ? (
                          <InteractiveTerminal
                            embedded
                            logs={terminalLogs}
                            isRunning={runningSample}
                            isWaitingForInput={false}
                            onSendInput={handleExamTerminalCommand}
                            onRunCode={() => void executeExamCode()}
                            onClear={() => setTerminalLogs([])}
                            activeLanguage={activeLang}
                            cwd={shellCwd}
                            executionMetrics={
                              sampleOutput
                                ? {
                                    timeMs: sampleOutput.timeMs,
                                    exitCode: sampleOutput.exitCode,
                                  }
                                : undefined
                            }
                          />
                        ) : (
                          <div className="h-full overflow-y-auto p-3.5 font-mono text-xs bg-[#0b111c] space-y-2">
                            {!sampleOutput ? (
                              <div className="text-slate-400">
                                Ready — click <strong className="text-emerald-300">Run</strong> or <strong className="text-amber-300">Run Sample</strong> to view `stdout` and `stderr`.
                              </div>
                            ) : (
                              <>
                                <div className="flex items-center justify-between text-[10px] text-slate-400 border-b border-slate-800 pb-1.5">
                                  <span>{sampleOutput.executionLabel || 'Sandbox Runner'}</span>
                                  <span
                                    className={
                                      (sampleOutput.exitCode ?? 0) === 0
                                        ? 'text-emerald-400 font-bold'
                                        : 'text-rose-400 font-bold'
                                    }
                                  >
                                    Exited with code {sampleOutput.exitCode ?? 0} in {sampleOutput.timeMs ?? 0}ms
                                  </span>
                                </div>
                                {sampleOutput.stdout && (
                                  <div>
                                    <div className="text-[10px] uppercase tracking-wider text-emerald-400 font-bold mb-0.5">
                                      stdout
                                    </div>
                                    <pre className="whitespace-pre-wrap text-emerald-300">{sampleOutput.stdout}</pre>
                                  </div>
                                )}
                                {sampleOutput.stderr && (
                                  <div>
                                    <div className="text-[10px] uppercase tracking-wider text-rose-400 font-bold mb-0.5">
                                      stderr
                                    </div>
                                    <pre className="whitespace-pre-wrap text-rose-300">{sampleOutput.stderr}</pre>
                                  </div>
                                )}
                                {!sampleOutput.stdout && !sampleOutput.stderr && (
                                  <div className="text-slate-400">(Program exited with empty output)</div>
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </ExamIdeErrorBoundary>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Breadcrumb & Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-cu-border pb-5">
        <div>
          <nav aria-label="Breadcrumb" className="flex items-center flex-wrap gap-1.5 text-xs font-semibold text-slate-500 mb-2">
            <span className="text-cu-navy font-bold">LMS Portal</span>
            <ChevronRight size={13} className="text-slate-400" />
            <span className="text-cu-navy font-bold">CodeArena Lab Station</span>
            <ChevronRight size={13} className="text-slate-400" />
            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-900 border border-amber-500/30 font-bold">
              Exam
            </span>
          </nav>
          <h2 className="text-2xl font-bold text-cu-navy flex items-center gap-2">
            <Shield size={24} className="text-amber-600" />
            Student Coding Assessments, Marksheet &amp; Revaluation
          </h2>
          <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
            Enroll with your Registration Number and Lab System ID, submit sandboxed exams, view instant marksheets, and request faculty revaluation.
          </p>
        </div>

        {/* Sub-tab switcher */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="flex bg-slate-100 p-1 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setSubView('assessments')}
              className={`px-3.5 py-1.5 rounded-lg transition ${
                subView === 'assessments' ? 'bg-white text-cu-navy shadow-sm' : 'text-slate-600 hover:text-cu-navy'
              }`}
            >
              Assessments ({assessments.length})
            </button>
            <button
              type="button"
              onClick={() => setSubView('marksheet')}
              className={`px-3.5 py-1.5 rounded-lg transition flex items-center gap-1.5 ${
                subView === 'marksheet' ? 'bg-white text-cu-navy shadow-sm' : 'text-slate-600 hover:text-cu-navy'
              }`}
            >
              <Award size={13} className="text-amber-600" />
              <span>Marksheet &amp; Revaluation ({marksheets.length})</span>
            </button>
          </div>

          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            title="Refresh assessments and marksheets"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {errorBanner && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
          {errorBanner}
        </div>
      )}

      {/* SUB-VIEW 1: AVAILABLE ASSESSMENTS */}
      {subView === 'assessments' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {assessments.map((asmt) => {
              const isGraded = asmt.attempt_status === 'GRADED' || asmt.attempt_status === 'SUBMITTED';
              const isTerminated = asmt.attempt_status === 'TERMINATED_VIOLATION';
              const isInProgress = asmt.attempt_status === 'IN_PROGRESS';
              return (
                <div
                  key={asmt.id}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:border-amber-400/70 hover:shadow-md transition flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-[#0a1e3b] text-amber-300">
                        {asmt.course_code}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          isGraded
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : isTerminated
                            ? 'bg-red-50 text-red-800 border border-red-200'
                            : isInProgress
                            ? 'bg-amber-50 text-amber-900 border border-amber-300'
                            : 'bg-sky-50 text-sky-800 border border-sky-200'
                        }`}
                      >
                        {isGraded
                          ? 'Evaluated'
                          : isTerminated
                          ? 'Terminated — Review Pending'
                          : isInProgress
                          ? 'In Progress'
                          : 'Scheduled'}
                      </span>
                    </div>

                    <h3 className="font-serif font-bold text-base text-cu-navy">{asmt.title}</h3>
                    <p className="text-xs text-slate-500">{asmt.course_title}</p>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 pt-1">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Clock size={12} className="text-amber-600" />
                        {asmt.duration_minutes} mins
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono font-bold uppercase text-cu-navy">
                        <Code2 size={12} className="text-sky-600" />
                        {asmt.course_language}
                      </span>
                      <span className="font-mono font-bold">{asmt.total_marks} Marks</span>
                    </div>
                  </div>

                  {isGraded ? (
                    <button
                      type="button"
                      onClick={() => {
                        const match = marksheets.find((m) => m.assessment_id === asmt.id);
                        if (match) setSelectedGradeId(match.grade_id || match.id || '');
                        setSubView('marksheet');
                      }}
                      className="w-full py-2.5 px-4 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold text-xs hover:bg-emerald-100 transition flex items-center justify-center gap-1.5"
                    >
                      <CheckCircle2 size={14} />
                      <span>View Marksheet</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setEnrollTarget(asmt)}
                      className={`w-full py-2.5 px-4 rounded-xl font-bold text-xs transition flex items-center justify-center gap-1.5 shadow-sm ${
                        isTerminated
                          ? 'bg-red-600 text-white hover:bg-red-700'
                          : 'bg-gradient-to-r from-amber-500 to-amber-600 text-[#0a1e3b] hover:from-amber-400 hover:to-amber-500'
                      }`}
                    >
                      <Play size={14} />
                      <span>
                        {isTerminated ? 'View Violation & Appeal' : isInProgress ? 'Resume Exam' : 'Enroll / Start Exam'}
                      </span>
                    </button>
                  )}
                </div>
              );
            })}

            {!loading && assessments.length === 0 && (
              <div className="col-span-full bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
                No active coding assessments published for your enrolled courses yet.
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-VIEW 2: MARKSHEET & REVALUATION */}
      {subView === 'marksheet' && (
        <div className="space-y-6">
          <MarksheetPanel
            marksheets={marksheets}
            selectedGradeId={selectedGradeId}
            onSelectGradeId={setSelectedGradeId}
            onRequestRevaluationClick={(gid) => {
              setSelectedGradeId(gid);
              document.getElementById('student-revaluation-section')?.scrollIntoView({ behavior: 'smooth' });
            }}
          />

          <RevaluationPanel
            marksheets={marksheets}
            selectedGradeId={selectedGradeId}
            onSelectGradeId={setSelectedGradeId}
            onSubmitted={loadAll}
          />
        </div>
      )}

      {/* Enrollment Verification Pop-up */}
      <ExamEnrollmentModal
        assessment={enrollTarget}
        defaultRegNo={user?.employeeId || '24MCA003'}
        onClose={() => setEnrollTarget(null)}
        onConfirmStart={handleConfirmEnrollAndStart}
      />

      {startingExam && !activeExam && (
        <div className="fixed inset-0 z-[60] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl p-8 max-w-md w-full flex flex-col items-center text-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#08172c] text-amber-400 flex items-center justify-center">
              <RefreshCw size={22} className="animate-spin" />
            </div>
            <div>
              <h3 className="font-serif font-bold text-lg text-cu-navy">
                Initializing gVisor Sandboxed Exam Environment...
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Verifying station check-in and loading starter workspace.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StudentExamView;
