import React, { useState, useEffect } from 'react';
import { Code2, Trophy, GitCompare, Play, Monitor, Clock, ShieldCheck, Laptop, GraduationCap, BookOpen, AlertTriangle, PenSquare } from 'lucide-react';
import { ModuleErrorBoundary } from '../../core/resilience/ModuleErrorBoundary';
import { FaultSimulatorButton } from '../../core/resilience/FaultSimulatorButton';
import { judgeService } from './services/judgeService';
import { MonacoWebIDE } from './components/MonacoWebIDE';
import { PlagiarismAuditView } from './components/PlagiarismAuditView';
import { TimeAnalysisView } from './components/TimeAnalysisView';
import { ExamView } from './components/ExamView';
import { StudentExamView } from './components/StudentExamView';
import { StudentPracticeView } from './components/StudentPracticeView';
import { LabWorkstationInventory } from './components/LabWorkstationInventory';
import { PlagiarismComparison, SupportedLanguage, TestCaseResult } from './types/codearena.types';
import { CodeArenaOperationsDashboard } from './components/CodeArenaOperationsDashboard';
import { LMSCourseDashboard } from './components/LMSCourseDashboard';
import { SmartLMSAssessmentStudio } from './components/SmartLMSAssessmentStudio';
import { StudentLMSDashboard, StudentGradesView } from './components/StudentLMSDashboard';
import { FacultyProctorQueue } from './components/FacultyProctorQueue';
import { ProctoredAssessmentIDE } from './components/ProctoredAssessmentIDE';
import { CourseSubjectsView } from './components/CourseSubjectsView';
import { CourseNotesView } from './components/CourseNotesView';
import { CourseAssignmentsView } from './components/CourseAssignmentsView';
import { useAuth } from '../../context/AuthContext';

interface CodeArenaModuleProps {
  activeRoute?: string;
}

const CodeArenaModuleContent: React.FC<CodeArenaModuleProps> = ({ activeRoute = 'codearena' }) => {
  const { user } = useAuth();
  const isFacultyOrAdmin = user?.role === 'FACULTY' || user?.role === 'LAB_INSTRUCTOR' || user?.role === 'SUPER_ADMIN' || user?.role === 'COORDINATOR';
  
  const getInitialTab = () => {
    if (user?.role === 'LAB_INSTRUCTOR') return 'inventory';
    if (isFacultyOrAdmin) return 'stations';
    return 'ide';
  };

  const [activeTab, setActiveTab] = useState<'stations' | 'inventory' | 'ide' | 'plagiarism' | 'operations' | 'lms' | 'smart_lms' | 'proctor_queue' | 'my_courses' | 'my_grades'>(getInitialTab());
  const [activeAttemptId, setActiveAttemptId] = useState<string | null>(null);
  const [audits, setAudits] = useState<PlagiarismComparison[]>([]);

  useEffect(() => {
    judgeService.getPlagiarismAudits().then(setAudits);
  }, []);

  const handleRunCode = async (lang: SupportedLanguage, code: string, problemId: string): Promise<TestCaseResult[]> => {
    return judgeService.evaluateCode(problemId, lang, code);
  };

  if (user?.role === 'STUDENT') {
    if (activeRoute === 'codearena:exam') {
      return <StudentExamView />;
    }
    if (activeRoute === 'codearena:practice' || activeRoute === 'codearena') {
      return <StudentPracticeView />;
    }
  }

  if (isFacultyOrAdmin && activeRoute === 'codearena:exam') {
    return <ExamView />;
  }

  if (isFacultyOrAdmin && activeRoute === 'codearena:course-subjects') {
    return <CourseSubjectsView />;
  }

  if (isFacultyOrAdmin && activeRoute === 'codearena:course-notes') {
    return <CourseNotesView />;
  }

  if (isFacultyOrAdmin && activeRoute === 'codearena:course-assignments') {
    return <CourseAssignmentsView />;
  }

  if (
    isFacultyOrAdmin &&
    (activeRoute === 'codearena:time-analysis' || (user?.role === 'FACULTY' && activeRoute === 'codearena'))
  ) {
    return <TimeAnalysisView />;
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Header & Resilience Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-cu-border pb-5">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cu-pill text-cu-navy text-xs font-semibold">
              <Code2 size={13} />
              EduCode Judge Module 04
            </span>
            <FaultSimulatorButton moduleName="EduCode Judge (Team 04)" />
          </div>
          <h2 className="text-2xl font-bold text-cu-navy">
            {isFacultyOrAdmin ? 'Faculty Coding Stations & Student Time Telemetry' : 'Cloud Code Execution Arena & Auto-Judge'}
          </h2>
          <p className="text-xs sm:text-sm text-gray-500">
            {isFacultyOrAdmin 
              ? 'Real-time terminal station telemetry, active student coding hours, accuracy rates, and curriculum language sandboxes.'
              : 'Multi-language sandbox (Python 3.12, Java 21, C++ 20), active coding session tracker, and automated test evaluations.'}
          </p>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap bg-gray-100 p-1 rounded-xl text-xs font-semibold gap-1">
          {isFacultyOrAdmin && (
            <>
              <button onClick={() => setActiveTab('operations')} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition ${activeTab === 'operations' ? 'bg-white text-cu-navy shadow-sm' : 'text-gray-600 hover:text-cu-navy'}`}><ShieldCheck size={13}/><span>Operations &amp; Exams</span></button>
              <button
                onClick={() => setActiveTab('inventory')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition ${
                  activeTab === 'inventory' ? 'bg-white text-cu-navy shadow-sm' : 'text-gray-600 hover:text-cu-navy'
                }`}
              >
                <Laptop size={13} />
                <span>Lab Hardware (PC 01-60)</span>
              </button>
              <button
                onClick={() => setActiveTab('stations')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition ${
                  activeTab === 'stations' ? 'bg-white text-cu-navy shadow-sm' : 'text-gray-600 hover:text-cu-navy'
                }`}
              >
                <Monitor size={13} />
                <span>Faculty Stations &amp; Time Analytics</span>
              </button>
            </>
          )}

          <button
            onClick={() => setActiveTab('lms')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition ${activeTab === 'lms' ? 'bg-white text-cu-navy shadow-sm' : 'text-gray-600 hover:text-cu-navy'}`}
          >
            <GraduationCap size={13} />
            <span>LMS Courses</span>
          </button>

          {isFacultyOrAdmin && (
            <>
              <button
                onClick={() => setActiveTab('smart_lms')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition ${activeTab === 'smart_lms' ? 'bg-white text-cu-navy shadow-sm' : 'text-gray-600 hover:text-cu-navy'}`}
              >
                <PenSquare size={13} />
                <span>Assessment Studio</span>
              </button>
              <button
                onClick={() => setActiveTab('proctor_queue')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition ${activeTab === 'proctor_queue' ? 'bg-white text-cu-navy shadow-sm' : 'text-gray-600 hover:text-cu-navy'}`}
              >
                <AlertTriangle size={13} />
                <span>Proctor Queue</span>
              </button>
            </>
          )}

          {user?.role === 'STUDENT' && (
            <>
              <button
                onClick={() => setActiveTab('my_courses')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition ${activeTab === 'my_courses' ? 'bg-white text-cu-navy shadow-sm' : 'text-gray-600 hover:text-cu-navy'}`}
              >
                <BookOpen size={13} />
                <span>My Courses</span>
              </button>
              <button
                onClick={() => setActiveTab('my_grades')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition ${activeTab === 'my_grades' ? 'bg-white text-cu-navy shadow-sm' : 'text-gray-600 hover:text-cu-navy'}`}
              >
                <Trophy size={13} />
                <span>My Grades</span>
              </button>
            </>
          )}

          <button
            onClick={() => setActiveTab('ide')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition ${
              activeTab === 'ide' ? 'bg-white text-cu-navy shadow-sm' : 'text-gray-600 hover:text-cu-navy'
            }`}
          >
            <Play size={13} />
            <span>Practice Arena &amp; IDE</span>
          </button>

          {isFacultyOrAdmin && (
            <button
              onClick={() => setActiveTab('plagiarism')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition ${
                activeTab === 'plagiarism' ? 'bg-white text-cu-navy shadow-sm' : 'text-gray-600 hover:text-cu-navy'
              }`}
            >
              <GitCompare size={13} />
              <span>AST Plagiarism Audit</span>
            </button>
          )}
        </div>
      </div>

      {/* Tab Renderers */}
      {activeAttemptId ? (
        <ProctoredAssessmentIDE
          attemptId={activeAttemptId}
          onExit={() => setActiveAttemptId(null)}
        />
      ) : (
        <>
          {activeTab === 'operations' && isFacultyOrAdmin && <CodeArenaOperationsDashboard />}
          {activeTab === 'lms' && <LMSCourseDashboard />}
          {activeTab === 'smart_lms' && isFacultyOrAdmin && <SmartLMSAssessmentStudio />}
          {activeTab === 'proctor_queue' && isFacultyOrAdmin && <FacultyProctorQueue />}
          {activeTab === 'my_courses' && user?.role === 'STUDENT' && (
            <StudentLMSDashboard onStartAttempt={(id) => setActiveAttemptId(id)} />
          )}
          {activeTab === 'my_grades' && user?.role === 'STUDENT' && <StudentGradesView />}
          {activeTab === 'inventory' && isFacultyOrAdmin && <LabWorkstationInventory />}
          {activeTab === 'stations' && isFacultyOrAdmin && <TimeAnalysisView />}
          {activeTab === 'ide' && <MonacoWebIDE onRunCode={handleRunCode} />}
          {activeTab === 'plagiarism' && isFacultyOrAdmin && <PlagiarismAuditView audits={audits} onAuditsUpdated={setAudits} />}
        </>
      )}
    </div>
  );
};

export const CodeArenaModule: React.FC<CodeArenaModuleProps> = ({ activeRoute = 'codearena' }) => {
  return (
    <ModuleErrorBoundary
      moduleId="codearena"
      moduleName="EduCode Judge (Arena & Auto-Judge)"
      teamName="Team 04"
    >
      <CodeArenaModuleContent activeRoute={activeRoute} />
    </ModuleErrorBoundary>
  );
};

export default CodeArenaModule;
