import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Upload,
  Sparkles,
  CheckSquare,
  ChevronRight,
  Code2,
  Play,
  CheckCircle2,
  XCircle,
  Clock,
  Cpu,
  ShieldCheck,
  RefreshCw,
  Layers,
  LucideIcon,
} from 'lucide-react';
import { judgeService } from '../services/judgeService';
import { codeArenaApi } from '../services/codeArenaApi';
import {
  CodeProblem,
  CodingAssessment,
  CourseOption,
  CurriculumSubject,
  SupportedLanguage,
  TestCaseResult,
} from '../types/codearena.types';
import { AiQuestionGenerator } from './AiQuestionGenerator';
import { ManualQuestionUpload } from './ManualQuestionUpload';
import { FacultyProctorQueue } from './FacultyProctorQueue';

export type ExamSubTab = 'subject' | 'question-upload' | 'ai-generated' | 'auto-evaluation';

const TRIGGER_CARDS: Array<{
  id: ExamSubTab;
  title: string;
  subtitle: string;
  icon: LucideIcon;
}> = [
  {
    id: 'subject',
    title: 'Subject',
    subtitle: 'Manage enrolled programming subjects & curriculum language sandboxes',
    icon: BookOpen,
  },
  {
    id: 'question-upload',
    title: 'Question Upload',
    subtitle: 'Manually upload coding problems, constraints, sample I/O & hidden tests',
    icon: Upload,
  },
  {
    id: 'ai-generated',
    title: 'AI Generated Question',
    subtitle: 'Automated problem statement & test-case generation mapped to syllabus topics',
    icon: Sparkles,
  },
  {
    id: 'auto-evaluation',
    title: 'Auto Evaluation',
    subtitle: 'Configure & run automated sandboxed code grading and test-suite execution',
    icon: CheckSquare,
  },
];

export const ExamView: React.FC = () => {
  const [activeSubTab, setActiveSubTab] = useState<ExamSubTab>('subject');

  // Shared curriculum, courses & published assessments
  const [subjects, setSubjects] = useState<CurriculumSubject[]>([]);
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [assessments, setAssessments] = useState<CodingAssessment[]>([]);
  const [problems, setProblems] = useState<CodeProblem[]>([]);
  const [lmsBootstrap, setLmsBootstrap] = useState<any>(null);
  const [analytics, setAnalytics] = useState<any>(null);
  const [selectedUploadCourseId, setSelectedUploadCourseId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Auto Evaluation state (supports both published CodingAssessments and legacy CodeProblems)
  const [evalTargetKey, setEvalTargetKey] = useState<string>('');
  const [evalLanguage, setEvalLanguage] = useState<SupportedLanguage>('python');
  const [evalCode, setEvalCode] = useState('');
  const [evaluating, setEvaluating] = useState(false);
  const [evalResults, setEvalResults] = useState<TestCaseResult[]>([]);

  const loadExamData = async () => {
    setLoading(true);
    try {
      const [subjs, smartCourses, smartAsmts, probs, boot, stats] = await Promise.all([
        judgeService.getSubjects(),
        codeArenaApi.smartCourses().catch(() => []),
        codeArenaApi.smartAssessments().catch(() => []),
        judgeService.getProblems().catch(() => []),
        codeArenaApi.lmsBootstrap().catch(() => null),
        codeArenaApi.analytics().catch(() => null),
      ]);
      setSubjects(subjs);
      const courseList: CourseOption[] = Array.isArray(smartCourses) ? smartCourses : [];
      const asmtList: CodingAssessment[] = Array.isArray(smartAsmts) ? smartAsmts : [];
      setCourses(courseList);
      setAssessments(asmtList);
      setProblems(probs);
      setLmsBootstrap(boot);
      setAnalytics(stats);

      if (courseList.length > 0 && !selectedUploadCourseId) {
        setSelectedUploadCourseId(courseList[0].id);
      }

      if (!evalTargetKey) {
        if (asmtList.length > 0) {
          const first = asmtList[0];
          setEvalTargetKey(`assessment:${first.id}`);
          setEvalLanguage((first.course_language || 'python') as SupportedLanguage);
          setEvalCode(first.starter_code || '');
        } else if (probs.length > 0) {
          const first = probs[0];
          const firstSubject = subjs.find((s) => s.id === first.subjectId);
          const lang = (firstSubject?.primaryLanguage || 'python') as SupportedLanguage;
          setEvalTargetKey(`problem:${first.id}`);
          setEvalLanguage(lang);
          setEvalCode(first.starterCodes?.[lang] || Object.values(first.starterCodes || {})[0] || '');
        }
      }
    } catch (err: any) {
      setStatusBanner({ type: 'error', text: err?.message || 'Failed to load exam workspace data' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadExamData();
  }, []);

  const handleSelectEvalTarget = (key: string) => {
    setEvalTargetKey(key);
    setEvalResults([]);
    const [kind, id] = key.split(':');
    if (kind === 'assessment') {
      const asmt = assessments.find((a) => a.id === id);
      if (!asmt) return;
      setEvalLanguage((asmt.course_language || 'python') as SupportedLanguage);
      setEvalCode(asmt.starter_code || '');
    } else {
      const prob = problems.find((p) => p.id === id);
      if (!prob) return;
      const subj = subjects.find((s) => s.id === prob.subjectId);
      const lang = (subj?.primaryLanguage || 'python') as SupportedLanguage;
      setEvalLanguage(lang);
      setEvalCode(prob.starterCodes?.[lang] || Object.values(prob.starterCodes || {})[0] || '');
    }
  };

  const handleRunAutoEvaluation = async () => {
    if (!evalTargetKey || !evalCode.trim()) {
      setStatusBanner({ type: 'error', text: 'Select an assessment or problem and enter solution code to run auto-evaluation.' });
      return;
    }
    setEvaluating(true);
    setStatusBanner(null);
    try {
      const [kind, id] = evalTargetKey.split(':');
      const results =
        kind === 'assessment'
          ? (await codeArenaApi.smartEvaluateAssessment(id, evalCode, evalLanguage)).results
          : await judgeService.evaluateCode(id, evalLanguage, evalCode);
      setEvalResults(results);
      const passedCount = results.filter((r) => r.passed).length;
      setStatusBanner({
        type: passedCount === results.length ? 'success' : 'error',
        text: `Auto-evaluation finished: ${passedCount} / ${results.length} test cases passed.`,
      });
    } catch (err: any) {
      setStatusBanner({ type: 'error', text: err?.message || 'Auto-evaluation failed' });
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Persistent Breadcrumb & Page Header */}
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
            <Code2 size={24} className="text-amber-600" />
            CodeArena Examination &amp; Curriculum Studio
          </h2>
          <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
            Configure curriculum language sandboxes, upload coding problems, generate AI syllabus assessments, and run automated grading.
          </p>
        </div>

        <button
          type="button"
          onClick={loadExamData}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 shadow-sm transition self-start sm:self-auto"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          <span>Refresh Workspace</span>
        </button>
      </div>

      {/* 4 Primary Module Trigger Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {TRIGGER_CARDS.map((card) => {
          const Icon = card.icon;
          const isActive = activeSubTab === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => {
                setActiveSubTab(card.id);
                setStatusBanner(null);
              }}
              className={`text-left p-4 rounded-2xl border transition-all flex flex-col justify-between gap-3 shadow-sm ${
                isActive
                  ? 'bg-gradient-to-br from-[#08172c] to-[#0f294d] text-white border-amber-400 shadow-md ring-2 ring-amber-400/40'
                  : 'bg-white text-slate-800 border-slate-200 hover:border-amber-400/70 hover:shadow-md'
              }`}
            >
              <div className="flex items-center justify-between">
                <div
                  className={`p-2.5 rounded-xl ${
                    isActive ? 'bg-amber-500 text-[#0a1e3b]' : 'bg-amber-500/15 text-amber-800'
                  }`}
                >
                  <Icon size={18} />
                </div>
                {isActive && (
                  <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/40">
                    Active
                  </span>
                )}
              </div>
              <div>
                <div className={`font-serif font-bold text-base ${isActive ? 'text-white' : 'text-cu-navy'}`}>
                  {card.title}
                </div>
                <p className={`text-xs mt-1 leading-relaxed ${isActive ? 'text-slate-300' : 'text-slate-500'}`}>
                  {card.subtitle}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {statusBanner && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            statusBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <span>{statusBanner.text}</span>
          <button type="button" onClick={() => setStatusBanner(null)} className="underline font-bold">
            Dismiss
          </button>
        </div>
      )}

      {/* SUB-TAB 1: SUBJECT */}
      {activeSubTab === 'subject' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="font-serif font-bold text-lg text-cu-navy flex items-center gap-2">
                <Layers size={18} className="text-amber-600" />
                Enrolled Programming Subjects &amp; Sandbox Runtimes
              </h3>
              <p className="text-xs text-slate-500">
                Curriculum-mapped courses provisioned with isolated language sandboxes for coding exams.
              </p>
            </div>
            <span className="text-xs font-mono font-bold px-3 py-1 rounded-xl bg-amber-50 text-amber-900 border border-amber-200 self-start">
              {subjects.length} Active Subjects
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {subjects.map((subj) => {
              const sectionMatch = (lmsBootstrap?.sections || []).find((sec: any) => sec.course_code === subj.code);
              const courseMatch = courses.find((c) => c.code === subj.code);
              const publishedCount = assessments.filter((a) => a.course_code === subj.code).length;

              return (
                <div
                  key={subj.id}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col justify-between gap-4 hover:border-amber-400/60 transition"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-[#0a1e3b] text-amber-300">
                        {subj.code}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-sky-50 text-sky-800 border border-sky-200">
                        {subj.primaryLanguage}
                      </span>
                    </div>
                    <h4 className="font-bold text-slate-900 text-sm">{subj.name}</h4>
                    <p className="text-xs text-slate-600">{subj.description}</p>
                  </div>

                  <div className="pt-3 border-t border-slate-200 space-y-2 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>Faculty Lead:</span>
                      <span className="font-semibold text-slate-900">{subj.facultyName}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Enrolled Students:</span>
                      <span className="font-mono font-bold text-slate-900">
                        {sectionMatch ? `${sectionMatch.enrollment_count} / ${sectionMatch.capacity}` : 'Active'}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Published Assessments:</span>
                      <span className="font-mono font-bold text-cu-navy">{publishedCount}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (courseMatch) setSelectedUploadCourseId(courseMatch.id);
                        setActiveSubTab('question-upload');
                      }}
                      className="w-full mt-2 py-2 px-3 rounded-xl bg-white border border-slate-300 hover:border-amber-500 hover:bg-amber-50 text-cu-navy font-bold text-xs transition"
                    >
                      Upload Assessment for {subj.code}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: QUESTION UPLOAD */}
      {activeSubTab === 'question-upload' && (
        <ManualQuestionUpload
          courses={courses}
          assessments={assessments}
          initialCourseId={selectedUploadCourseId}
          onPublished={async () => {
            await loadExamData();
          }}
        />
      )}

      {/* SUB-TAB 3: AI GENERATED QUESTION */}
      {activeSubTab === 'ai-generated' && (
        <AiQuestionGenerator
          courses={courses}
          onPublished={async () => {
            await loadExamData();
          }}
        />
      )}

      {/* SUB-TAB 4: AUTO EVALUATION */}
      {activeSubTab === 'auto-evaluation' && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-serif font-bold text-lg text-cu-navy flex items-center gap-2">
                  <ShieldCheck size={18} className="text-emerald-600" />
                  Automated Sandboxed Test-Suite Evaluation
                </h3>
                <p className="text-xs text-slate-500">
                  Evaluate candidate or reference solutions against any published assessment or practice problem test suite.
                </p>
              </div>
              {analytics && (
                <div className="flex items-center gap-3 text-xs">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-bold text-slate-700">
                    Total Submissions: {analytics.submissions ?? 0}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-50 font-bold text-emerald-800 border border-emerald-200">
                    Accepted: {analytics.accepted ?? 0}
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Target Assessment / Problem
                </label>
                <select
                  value={evalTargetKey}
                  onChange={(e) => handleSelectEvalTarget(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold bg-slate-50"
                >
                  {assessments.length > 0 && (
                    <optgroup label="Published Student Assessments (Manual & AI)">
                      {assessments.map((a) => (
                        <option key={a.id} value={`assessment:${a.id}`}>
                          [{a.course_code}] {a.title} ({a.creation_mode === 'AI_TOPIC' ? 'AI' : 'Manual'} · {a.test_cases?.length ?? 0} cases)
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {problems.length > 0 && (
                    <optgroup label="Curriculum Practice Problems">
                      {problems.map((p) => (
                        <option key={p.id} value={`problem:${p.id}`}>
                          {p.title} ({p.difficulty} · {p.points} pts)
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Sandbox Runtime Language</label>
                <select
                  value={evalLanguage}
                  onChange={(e) => setEvalLanguage(e.target.value as SupportedLanguage)}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold bg-slate-50"
                >
                  <option value="python">Python 3.12</option>
                  <option value="javascript">JavaScript (Node 20)</option>
                  <option value="java">Java 21</option>
                  <option value="cpp">C++ 20</option>
                  <option value="c">C 17</option>
                  <option value="sql">SQL / SQLite</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Reference / Candidate Solution Code</label>
              <textarea
                rows={8}
                value={evalCode}
                onChange={(e) => setEvalCode(e.target.value)}
                spellCheck={false}
                className="w-full border border-slate-300 rounded-xl p-3 font-mono text-xs bg-slate-950 text-emerald-300"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleRunAutoEvaluation}
                disabled={evaluating}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-xs hover:bg-emerald-700 transition disabled:opacity-50"
              >
                <Play size={14} />
                <span>{evaluating ? 'Running Sandboxed Evaluation...' : 'Run Auto Evaluation'}</span>
              </button>
            </div>

            {evalResults.length > 0 && (
              <div className="space-y-2 pt-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">Test Case Verdicts</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {evalResults.map((r) => (
                    <div
                      key={r.id || r.testCaseNumber}
                      className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                        r.passed ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'
                      }`}
                    >
                      <div className="flex items-center justify-between font-bold">
                        <span className="flex items-center gap-1.5">
                          {r.passed ? (
                            <CheckCircle2 size={14} className="text-emerald-600" />
                          ) : (
                            <XCircle size={14} className="text-red-600" />
                          )}
                          Test Case #{r.testCaseNumber} {r.isHidden ? '(Hidden)' : '(Sample)'}
                        </span>
                        <span className="font-mono text-[11px]">{r.verdict}</span>
                      </div>
                      <div className="flex items-center gap-4 text-[11px] text-slate-600 font-mono">
                        <span className="flex items-center gap-1">
                          <Clock size={11} />
                          {r.executionTimeMs} ms
                        </span>
                        <span className="flex items-center gap-1">
                          <Cpu size={11} />
                          {r.memoryKb} KB
                        </span>
                      </div>
                      {r.errorMessage && <div className="text-[11px] text-red-700 font-mono">{r.errorMessage}</div>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Proctor Appeals & Grade Re-evaluation Queue */}
          <FacultyProctorQueue />
        </div>
      )}
    </div>
  );
};

export default ExamView;
