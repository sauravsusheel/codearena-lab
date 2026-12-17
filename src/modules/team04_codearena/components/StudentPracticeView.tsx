import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  Sparkles,
  Code2,
  BookOpen,
  BarChart3,
  FolderClock,
} from 'lucide-react';
import { judgeService } from '../services/judgeService';
import { codeArenaApi } from '../services/codeArenaApi';
import { ClassAssignment, CurriculumSubject, SupportedLanguage, TestCaseResult } from '../types/codearena.types';
import { MonacoWebIDE, PracticeRunTelemetryEvent } from './MonacoWebIDE';
import { AiPerformanceSummary, PracticeSessionMetrics } from './AiPerformanceSummary';
import { RecentProjectsView } from './RecentProjectsView';
import {
  PracticeProject,
  practiceProjectsService,
} from '../services/practiceProjectsService';
import { useAuth } from '../../../context/AuthContext';

const TOPICS_BY_SUBJECT: Record<string, string[]> = {
  PRG301: ['Arrays & Prefix Sums', 'Recursion', 'Dynamic Programming', 'Strings & Hashing'],
  OOP202: ['Concurrency', 'Collections & Streams', 'Exception Handling', 'Design Patterns'],
  SYS101: ['Matrices & Pointers', 'Memory Management', 'Graph Algorithms', 'Bit Manipulation'],
};

const DEFAULT_TOPICS = ['Arrays & Prefix Sums', 'Recursion', 'Concurrency', 'Dynamic Programming'];

function computeCodeReusability(source: string): number {
  const lines = source.split('\n').filter((l) => l.trim()).length;
  const functions = (source.match(/\b(def|function|func|fn|void|int|public|private|static)\s+\w+\s*\(/g) || []).length;
  const uniqueTokens = new Set(source.split(/\W+/).filter((t) => t.length > 2));
  const rawLines = source.split('\n').map((l) => l.trim()).filter((l) => l.length > 8);
  const dupCount = rawLines.length - new Set(rawLines).size;

  let score = 58;
  score += Math.min(24, functions * 10);
  if (uniqueTokens.size >= 12) score += 10;
  if (lines > 20 && functions === 0) score -= 18;
  score -= Math.min(20, dupCount * 6);
  return Math.min(100, Math.max(20, score));
}

export const StudentPracticeView: React.FC = () => {
  const { user } = useAuth();
  const [practiceMode, setPracticeMode] = useState<'ai' | 'free' | 'recent'>('ai');
  const [subjects, setSubjects] = useState<CurriculumSubject[]>([]);
  const [selectedSubjectCode, setSelectedSubjectCode] = useState<string>('PRG301');
  const [selectedTopic, setSelectedTopic] = useState<string>('Arrays & Prefix Sums');
  const [showAiReport, setShowAiReport] = useState(false);
  const [sessionKey, setSessionKey] = useState(0);
  const [recentProjects, setRecentProjects] = useState<PracticeProject[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [resumedProject, setResumedProject] = useState<PracticeProject | null>(null);
  const [classAssignments, setClassAssignments] = useState<ClassAssignment[]>([]);
  const [activeAssignment, setActiveAssignment] = useState<ClassAssignment | null>(null);

  // Real-time AI Practice Telemetry state
  const sessionStartRef = useRef<number>(Date.now());
  const lastCodeSnapshotRef = useRef<string>('');
  const lastErrorAtRef = useRef<number | null>(null);
  const [telemetry, setTelemetry] = useState<PracticeSessionMetrics>({
    subjectCode: 'PRG301',
    topic: 'Arrays & Prefix Sums',
    totalRuns: 0,
    logicCorrections: 0,
    codeReusabilityScore: 68,
    syntaxErrors: 0,
    runtimeErrors: 0,
    logicErrors: 0,
    avgBugFixSeconds: 0,
    totalBugFixSeconds: 0,
    passedRuns: 0,
    sessionSeconds: 0,
  });
  const fixDurationsRef = useRef<number[]>([]);

  useEffect(() => {
    judgeService.getSubjects().then((list) => {
      setSubjects(list);
      if (list.length > 0) {
        const firstCode = list[0].code;
        setSelectedSubjectCode(firstCode);
        const topics = TOPICS_BY_SUBJECT[firstCode] || DEFAULT_TOPICS;
        setSelectedTopic(topics[0]);
      }
    });
  }, []);

  const refreshRecentProjects = async () => {
    setLoadingProjects(true);
    try {
      const list = await practiceProjectsService.listProjects(user?.id);
      setRecentProjects(list);
    } finally {
      setLoadingProjects(false);
    }
  };

  useEffect(() => {
    refreshRecentProjects();
    codeArenaApi
      .classAssignments()
      .then((rows) => setClassAssignments(Array.isArray(rows) ? rows : []))
      .catch(() => {});
  }, [user?.id]);

  const handleProjectSaved = (saved: PracticeProject) => {
    setRecentProjects((prev) => {
      const next = [saved, ...prev.filter((p) => p.id !== saved.id)];
      return next.sort((a, b) => Date.parse(b.lastModified) - Date.parse(a.lastModified));
    });
    setResumedProject(saved);
  };

  const handleResumeProject = (project: PracticeProject) => {
    if (project.subjectCode) setSelectedSubjectCode(project.subjectCode);
    if (project.topic) setSelectedTopic(project.topic);
    setResumedProject(project);
    setShowAiReport(false);
    setSessionKey((prev) => prev + 1);
    setPracticeMode('free');
  };

  const handleDeleteProject = async (projectId: string) => {
    await practiceProjectsService.deleteProject(projectId, user?.id);
    setRecentProjects((prev) => prev.filter((p) => p.id !== projectId));
    if (resumedProject?.id === projectId) {
      setResumedProject(null);
    }
  };

  const handleRenameProject = async (projectId: string, newName: string) => {
    const updated = await practiceProjectsService.renameProject(projectId, newName, user?.id);
    setRecentProjects((prev) => {
      const next = [updated, ...prev.filter((p) => p.id !== updated.id)];
      return next.sort((a, b) => Date.parse(b.lastModified) - Date.parse(a.lastModified));
    });
    if (resumedProject?.id === updated.id) {
      setResumedProject(updated);
    }
  };

  const currentSubject = subjects.find((s) => s.code === selectedSubjectCode);

  const availableTopics = TOPICS_BY_SUBJECT[selectedSubjectCode] || DEFAULT_TOPICS;

  const handleSubjectSelect = (code: string) => {
    setSelectedSubjectCode(code);
    const topics = TOPICS_BY_SUBJECT[code] || DEFAULT_TOPICS;
    setSelectedTopic(topics[0]);
    setTelemetry((prev) => ({ ...prev, subjectCode: code, topic: topics[0] }));
  };

  const handleTopicSelect = (topic: string) => {
    setSelectedTopic(topic);
    setTelemetry((prev) => ({ ...prev, topic }));
  };

  const handleRunCode = async (lang: SupportedLanguage, code: string, problemId: string): Promise<TestCaseResult[]> => {
    return judgeService.evaluateCode(problemId, lang, code);
  };

  const handlePracticeRunTelemetry = (evt: PracticeRunTelemetryEvent) => {
    if (practiceMode !== 'ai') return;

    const codeChanged =
      lastCodeSnapshotRef.current !== '' && lastCodeSnapshotRef.current.trim() !== evt.code.trim();
    lastCodeSnapshotRef.current = evt.code;

    const reusability = computeCodeReusability(evt.code);
    let addedFixSeconds = 0;

    if (!evt.passed) {
      if (lastErrorAtRef.current === null) {
        lastErrorAtRef.current = evt.timestamp;
      }
    } else if (lastErrorAtRef.current !== null) {
      addedFixSeconds = Math.max(1, Math.round((evt.timestamp - lastErrorAtRef.current) / 1000));
      fixDurationsRef.current.push(addedFixSeconds);
      lastErrorAtRef.current = null;
    }

    const totalFix = fixDurationsRef.current.reduce((a, b) => a + b, 0);
    const avgFix =
      fixDurationsRef.current.length > 0
        ? Math.round(totalFix / fixDurationsRef.current.length)
        : 0;

    setTelemetry((prev) => ({
      ...prev,
      subjectCode: selectedSubjectCode,
      topic: selectedTopic,
      totalRuns: prev.totalRuns + 1,
      logicCorrections: prev.logicCorrections + (codeChanged ? 1 : 0),
      codeReusabilityScore: reusability,
      syntaxErrors: prev.syntaxErrors + (evt.errorKind === 'SYNTAX' ? 1 : 0),
      runtimeErrors: prev.runtimeErrors + (evt.errorKind === 'RUNTIME' ? 1 : 0),
      logicErrors: prev.logicErrors + (evt.errorKind === 'LOGIC' ? 1 : 0),
      avgBugFixSeconds: avgFix,
      totalBugFixSeconds: totalFix,
      passedRuns: prev.passedRuns + (evt.passed ? 1 : 0),
      sessionSeconds: Math.max(1, Math.round((Date.now() - sessionStartRef.current) / 1000)),
    }));
  };

  const handleEndAiSession = () => {
    setTelemetry((prev) => ({
      ...prev,
      subjectCode: selectedSubjectCode,
      topic: selectedTopic,
      sessionSeconds: Math.max(1, Math.round((Date.now() - sessionStartRef.current) / 1000)),
    }));
    setShowAiReport(true);
  };

  const handleStartNewSession = () => {
    sessionStartRef.current = Date.now();
    lastCodeSnapshotRef.current = '';
    lastErrorAtRef.current = null;
    fixDurationsRef.current = [];
    setTelemetry({
      subjectCode: selectedSubjectCode,
      topic: selectedTopic,
      totalRuns: 0,
      logicCorrections: 0,
      codeReusabilityScore: 68,
      syntaxErrors: 0,
      runtimeErrors: 0,
      logicErrors: 0,
      avgBugFixSeconds: 0,
      totalBugFixSeconds: 0,
      passedRuns: 0,
      sessionSeconds: 0,
    });
    setShowAiReport(false);
    setSessionKey((prev) => prev + 1);
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-5 max-w-7xl mx-auto">
      {/* Breadcrumb & Top Mode Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-cu-border pb-5">
        <div>
          <nav aria-label="Breadcrumb" className="flex items-center flex-wrap gap-1.5 text-xs font-semibold text-slate-500 mb-2">
            <span className="text-cu-navy font-bold">LMS Portal</span>
            <ChevronRight size={13} className="text-slate-400" />
            <span className="text-cu-navy font-bold">CodeArena Lab Station</span>
            <ChevronRight size={13} className="text-slate-400" />
            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-900 border border-amber-500/30 font-bold">
              Practice
            </span>
          </nav>
          <h2 className="text-2xl font-bold text-cu-navy flex items-center gap-2">
            <Code2 size={24} className="text-amber-600" />
            CodeArena Guided &amp; Free Practice Workspace
          </h2>
          <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
            Switch between AI Practice Mode with live coding telemetry or Free Practice for classroom assignments and open sandbox coding.
          </p>
        </div>

        {/* Top Mode-Switcher */}
        <div className="flex flex-wrap items-center gap-2 bg-slate-100 p-1.5 rounded-xl text-xs font-bold self-start lg:self-auto shrink-0">
          <button
            type="button"
            onClick={() => {
              setPracticeMode('ai');
              setShowAiReport(false);
            }}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg transition ${
              practiceMode === 'ai'
                ? 'bg-[#0F172A] text-amber-300 shadow-sm'
                : 'bg-white border border-slate-200 text-slate-600 hover:text-cu-navy'
            }`}
          >
            <Sparkles size={14} />
            <span>AI Practice Mode</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPracticeMode('free');
              setShowAiReport(false);
            }}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg transition ${
              practiceMode === 'free'
                ? 'bg-[#0F172A] text-amber-300 shadow-sm'
                : 'bg-white border border-slate-200 text-slate-600 hover:text-cu-navy'
            }`}
          >
            <BookOpen size={14} />
            <span>Free Practice</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPracticeMode('recent');
              setShowAiReport(false);
              refreshRecentProjects();
            }}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg transition ${
              practiceMode === 'recent'
                ? 'bg-[#0F172A] text-amber-300 shadow-sm'
                : 'bg-white border border-slate-200 text-slate-600 hover:text-cu-navy'
            }`}
          >
            <FolderClock size={14} />
            <span>Recent Projects</span>
            <span
              className={`ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                practiceMode === 'recent'
                  ? 'bg-amber-400/20 text-amber-200 border border-amber-400/40'
                  : 'bg-slate-100 text-slate-700 border border-slate-200'
              }`}
            >
              {recentProjects.length}
            </span>
          </button>
        </div>
      </div>

      {/* Subject & Topic Selector Bar */}
      {practiceMode !== 'recent' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Subject
              </label>
              <select
                value={selectedSubjectCode}
                onChange={(e) => handleSubjectSelect(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold bg-slate-50 text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-400"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.code}>
                    {s.code}: {s.name} ({s.primaryLanguage.toUpperCase()})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Topic
              </label>
              <select
                value={selectedTopic}
                onChange={(e) => handleTopicSelect(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold bg-slate-50 text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-400"
              >
                {availableTopics.map((topic) => (
                  <option key={topic} value={topic}>
                    {topic}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {practiceMode === 'ai' && !showAiReport && (
            <button
              type="button"
              onClick={handleEndAiSession}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-[#0a1e3b] font-bold text-xs shadow-sm hover:from-amber-400 hover:to-amber-500 transition shrink-0"
            >
              <BarChart3 size={14} />
              <span>End Session &amp; View AI Report</span>
            </button>
          )}

          {practiceMode === 'free' && resumedProject && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs shrink-0">
              <span className="font-semibold text-amber-900 truncate max-w-[180px]">
                Project: {resumedProject.projectName}
              </span>
              <button
                type="button"
                onClick={() => {
                  setResumedProject(null);
                  setSessionKey((prev) => prev + 1);
                }}
                className="px-2 py-0.5 rounded-md bg-white border border-amber-300 text-amber-900 font-bold text-[11px] hover:bg-amber-100"
              >
                New Sandbox
              </button>
            </div>
          )}
        </div>
      )}

      {/* MODE 1: AI PRACTICE MODE */}
      {practiceMode === 'ai' && (
        showAiReport ? (
          <AiPerformanceSummary
            metrics={telemetry}
            onStartNewSession={handleStartNewSession}
          />
        ) : (
          <MonacoWebIDE
            key={`ai-${sessionKey}`}
            initialSubjectCode={selectedSubjectCode}
            subjectName={currentSubject?.name}
            topic={selectedTopic}
            forcedMode="assignment"
            onRunCode={handleRunCode}
            onPracticeRunTelemetry={handlePracticeRunTelemetry}
            onCloseSession={handleEndAiSession}
          />
        )
      )}

      {/* MODE 2: FREE PRACTICE (Synced Classroom Assignments + Sandbox) */}
      {practiceMode === 'free' && (
        <div className="space-y-4">
          {classAssignments.length > 0 && (
            <div className="bg-white rounded-2xl border border-amber-300/60 p-4 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-serif font-bold text-sm text-cu-navy flex items-center gap-2">
                    <BookOpen size={15} className="text-amber-600" />
                    <span>Classroom Assignments (Synced from Course Portal)</span>
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Open a scheduled lab assignment in the sandbox below or submit your completed solution.
                  </p>
                </div>
                {activeAssignment && (
                  <button
                    type="button"
                    onClick={async () => {
                      await codeArenaApi.submitClassAssignment(
                        activeAssignment.id,
                        activeAssignment.starter_code || '# Completed classroom solution'
                      );
                      const updated = await codeArenaApi.classAssignments();
                      setClassAssignments(Array.isArray(updated) ? updated : []);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
                  >
                    Mark &ldquo;{activeAssignment.title}&rdquo; Submitted
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {classAssignments.map((asgn) => {
                  const isSelected = activeAssignment?.id === asgn.id;
                  return (
                    <div
                      key={asgn.id}
                      className={`p-3 rounded-xl border text-xs flex flex-col justify-between gap-2 ${
                        isSelected ? 'bg-amber-50 border-amber-400' : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="px-2 py-0.5 rounded-full bg-[#0F172A] text-amber-300 text-[10px] font-mono font-bold">
                            {asgn.subject_code}
                          </span>
                          <span className="text-[10px] font-bold text-slate-500">
                            {asgn.my_submission ? 'SUBMITTED' : `Due ${new Date(asgn.due_at).toLocaleDateString()}`}
                          </span>
                        </div>
                        <div className="font-bold text-cu-navy">{asgn.title}</div>
                        <div className="text-[11px] text-slate-600 mt-0.5 line-clamp-2">{asgn.description}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveAssignment(asgn);
                          handleSubjectSelect(asgn.subject_code);
                          if (asgn.unit_topic) setSelectedTopic(asgn.unit_topic);
                          setSessionKey((prev) => prev + 1);
                        }}
                        className="self-start px-3 py-1 rounded-lg bg-[#0F172A] text-amber-300 text-[11px] font-bold hover:bg-[#1e293b]"
                      >
                        {isSelected ? 'Active in Sandbox' : 'Practice in Sandbox'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          <MonacoWebIDE
            key={`free-${resumedProject?.id || activeAssignment?.id || 'fresh'}-${sessionKey}`}
            initialSubjectCode={selectedSubjectCode}
            subjectName={currentSubject?.name}
            topic={selectedTopic}
            activeProject={resumedProject}
            onProjectSaved={handleProjectSaved}
            onRunCode={handleRunCode}
          />
        </div>
      )}

      {/* MODE 3: RECENT PROJECTS */}
      {practiceMode === 'recent' && (
        <RecentProjectsView
          projects={recentProjects}
          loading={loadingProjects}
          onResumeProject={handleResumeProject}
          onRenameProject={handleRenameProject}
          onDeleteProject={handleDeleteProject}
          onStartFreePractice={() => {
            setResumedProject(null);
            setSessionKey((prev) => prev + 1);
            setPracticeMode('free');
          }}
        />
      )}
    </div>
  );
};

export default StudentPracticeView;
