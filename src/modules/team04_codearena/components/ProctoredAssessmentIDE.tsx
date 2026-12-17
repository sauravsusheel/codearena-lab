import React, { useState, useEffect, useRef, useCallback } from 'react';
import { AlertTriangle, Shield, Clock, Send, RotateCcw, XCircle } from 'lucide-react';
import { useProctorGuard } from '../hooks/useProctorGuard';
import { codeArenaApi } from '../services/codeArenaApi';
import { CampusEventBus } from '../../../core/resilience/EventBus';

interface Assessment {
  id: string;
  title: string;
  problem_statement: string;
  starter_code: string;
  total_marks: number;
  duration_minutes: number;
  strict_tab_lock: boolean;
  assigned_set_index?: number;
}

interface AttemptState {
  attempt_id: string;
  status: 'IN_PROGRESS' | 'SUBMITTED' | 'TERMINATED_VIOLATION' | 'GRADED';
  remaining_seconds: number;
  current_code: string;
  system_no?: string;
  assigned_set_index?: number;
  assessment: Assessment;
}

interface Props {
  attemptId: string;
  onExit?: () => void;
}

export const ProctoredAssessmentIDE: React.FC<Props> = ({ attemptId, onExit }) => {
  const [state, setState] = useState<AttemptState | null>(null);
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [terminated, setTerminated] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [grade, setGrade] = useState<any>(null);
  const [appeal, setAppeal] = useState({ visible: false, reason: '', submitted: false });
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [timeLeft, setTimeLeft] = useState(0);

  useEffect(() => {
    loadAttempt();
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [attemptId]);

  useEffect(() => {
    const active = Boolean(state && state.status === 'IN_PROGRESS' && !terminated);
    CampusEventBus.publish('CODEARENA_CHATBOT_LOCK', 'codearena', { locked: active });
    return () => {
      CampusEventBus.publish('CODEARENA_CHATBOT_LOCK', 'codearena', { locked: false });
    };
  }, [state?.status, terminated]);

  const loadAttempt = async () => {
    try {
      const data = await codeArenaApi.smartGetAttempt(attemptId);
      setState(data);
      setCode(data.current_code || data.assessment.starter_code || '');
      const secs = Number(data.remaining_seconds || 0);
      setTimeLeft(secs);
      if (data.status === 'TERMINATED_VIOLATION') {
        setTerminated(true);
      } else if (data.status === 'IN_PROGRESS') {
        startTimer(secs);
      }
    } catch (error) {
      console.error('Failed to load attempt:', error);
    } finally {
      setLoading(false);
    }
  };

  const startTimer = (seconds: number) => {
    setTimeLeft(seconds);
    if (timerRef.current) clearInterval(timerRef.current);
    
    timerRef.current = setInterval(() => {
      setTimeLeft(prev => {
        if (prev <= 0) {
          if (timerRef.current) clearInterval(timerRef.current);
          handleAutoSubmit();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const handleAutoSubmit = async () => {
    if (timerRef.current) clearInterval(timerRef.current);
    await submitAssessment();
  };

  const handleTerminated = useCallback((reason: string) => {
    if (timerRef.current) clearInterval(timerRef.current);
    setTerminated(true);
    setState(prev => prev ? { ...prev, status: 'TERMINATED_VIOLATION' } : null);
  }, []);

  useProctorGuard({
    attemptId,
    currentCode: code,
    enabled: !terminated && state?.status === 'IN_PROGRESS' && !!(state?.assessment?.strict_tab_lock),
    onTerminated: handleTerminated
  });

  const submitAssessment = async () => {
    if (submitting) return;
    setSubmitting(true);

    // Save current code first
    await codeArenaApi.smartAutosaveAttempt(attemptId, code).catch(console.error);

    try {
      const result = await codeArenaApi.smartSubmitAttempt(attemptId, code);

      if (timerRef.current) clearInterval(timerRef.current);
      setGrade(result);
      setState(prev => prev ? { ...prev, status: 'GRADED' } : null);
    } catch (error: any) {
      alert(error.message || 'Failed to submit');
    } finally {
      setSubmitting(false);
    }
  };

  const submitAppeal = async () => {
    if (appeal.reason.length < 20) {
      alert('Please provide a detailed appeal reason (at least 20 characters)');
      return;
    }

    try {
      await codeArenaApi.smartAppealAttempt(attemptId, appeal.reason);

      setAppeal({ ...appeal, submitted: true, visible: false });
    } catch (error: any) {
      alert(error.message || 'Failed to submit appeal');
    }
  };

  const formatTime = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return h > 0 
      ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-gray-900">
        <div className="text-white text-xl">Loading Assessment...</div>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-gray-900 gap-4">
        <div className="text-red-400 text-xl">Assessment not found</div>
        {onExit && (
          <button onClick={onExit} className="px-4 py-2 bg-gray-700 text-white rounded-lg hover:bg-gray-600">
            Back to My Courses
          </button>
        )}
      </div>
    );
  }

  // Terminated View
  if (terminated && state.status === 'TERMINATED_VIOLATION') {
    return (
      <div className="flex items-center justify-center h-screen bg-gray-900">
        <div className="bg-white rounded-xl shadow-2xl p-8 max-w-lg w-full mx-4">
          <div className="text-center mb-6">
            <XCircle size={64} className="text-red-500 mx-auto mb-4" />
            <h2 className="text-2xl font-bold text-gray-800 mb-2">Session Terminated</h2>
            <p className="text-gray-600">
              Your assessment was terminated due to a proctoring violation. 
              Your work has been saved.
            </p>
          </div>

          {!appeal.submitted ? (
            <>
              <p className="text-sm text-gray-700 mb-4">
                If you experienced a genuine emergency (power outage, hardware failure, 
                medical emergency), you may submit an emergency resume appeal.
              </p>

              {appeal.visible ? (
                <div className="space-y-3">
                  <textarea
                    value={appeal.reason}
                    onChange={(e) => setAppeal({ ...appeal, reason: e.target.value })}
                    className="w-full border border-gray-300 rounded-lg p-3 h-32 text-sm"
                    placeholder="Explain the emergency (minimum 20 characters)..."
                  />
                  <div className="flex gap-3">
                    <button
                      onClick={submitAppeal}
                      className="flex-1 bg-orange-600 text-white font-bold py-2 rounded-lg hover:bg-orange-700 transition"
                    >
                      Submit Appeal
                    </button>
                    <button
                      onClick={() => setAppeal({ ...appeal, visible: false })}
                      className="flex-1 bg-gray-200 text-gray-700 font-bold py-2 rounded-lg hover:bg-gray-300 transition"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => setAppeal({ ...appeal, visible: true })}
                  className="w-full bg-orange-600 text-white font-bold py-3 rounded-lg hover:bg-orange-700 transition flex items-center justify-center gap-2"
                >
                  <RotateCcw size={18} />
                  Submit Emergency Resume Appeal
                </button>
              )}
            </>
          ) : (
            <div className="bg-green-100 text-green-800 rounded-lg p-4 text-center">
              <p className="font-semibold">Appeal submitted successfully!</p>
              <p className="text-sm mt-1">Your faculty will review your request.</p>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Graded View
  if (state.status === 'GRADED' && grade) {
    return (
      <div className="flex items-center justify-center h-screen bg-gray-900">
        <div className="bg-white rounded-xl shadow-2xl p-8 max-w-lg w-full mx-4">
          <div className="text-center mb-6">
            <Shield size={64} className="text-green-500 mx-auto mb-4" />
            <h2 className="text-2xl font-bold text-gray-800 mb-2">Assessment Submitted</h2>
            <p className="text-gray-600">Your assessment has been graded</p>
          </div>

          <div className="bg-gray-50 rounded-lg p-4 space-y-3">
            <div className="flex justify-between">
              <span className="text-gray-600">Logic Marks:</span>
              <span className="font-bold">{grade.auto_logic_marks?.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Code Quality Marks:</span>
              <span className="font-bold">{grade.auto_quality_marks?.toFixed(2)}</span>
            </div>
            <div className="flex justify-between border-t pt-2">
              <span className="text-gray-800 font-bold">Total:</span>
              <span className="font-bold text-blue-700 text-lg">{grade.final_marks?.toFixed(2)}</span>
            </div>
          </div>

          {grade.quality_details && (
            <div className="mt-4">
              <h4 className="font-semibold text-gray-700 mb-2">Code Quality Analysis</h4>
              <div className="grid grid-cols-3 gap-2">
                {Object.entries(grade.quality_details).map(([key, val]) => (
                  <div key={key} className={`text-xs px-2 py-1 rounded text-center font-semibold ${
                    val === 'GOOD' || val === 'EXCELLENT' ? 'bg-green-100 text-green-800' :
                    val === 'FAIR' || val === 'ADEQUATE' || val === 'MODERATE' ? 'bg-yellow-100 text-yellow-800' :
                    'bg-red-100 text-red-800'
                  }`}>
                    {key.replace('Grade', '')}: {String(val)}
                  </div>
                ))}
              </div>
            </div>
          )}

          <p className="text-xs text-gray-500 text-center mt-4">
            Unsatisfied with your grade? Use the "Request Faculty Review" option in My Grades.
          </p>
          {onExit && (
            <button
              onClick={onExit}
              className="mt-4 w-full bg-blue-600 text-white font-bold py-2.5 rounded-lg hover:bg-blue-700 transition"
            >
              Back to My Courses
            </button>
          )}
        </div>
      </div>
    );
  }

  // Active Assessment IDE
  return (
    <div className="h-screen bg-gray-900 flex flex-col">
      {/* Proctor Header */}
      <div className={`flex items-center justify-between px-6 py-3 ${
        timeLeft < 300 ? 'bg-red-700' : 'bg-gray-800'
      }`}>
        <div className="flex items-center gap-3 flex-wrap">
          <Shield size={20} className="text-green-400" />
          <span className="text-white font-bold">{state.assessment.title}</span>
          <span className="bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-xs font-mono font-bold px-2.5 py-0.5 rounded-full">
            Set #{state.assigned_set_index || state.assessment?.assigned_set_index || 1}
          </span>
          {state.system_no && (
            <span className="bg-sky-500/20 border border-sky-400/40 text-sky-200 text-xs font-mono font-bold px-2.5 py-0.5 rounded-full">
              {state.system_no}
            </span>
          )}
          {state.assessment.strict_tab_lock && (
            <span className="bg-red-500 text-white text-xs px-2 py-1 rounded flex items-center gap-1">
              <AlertTriangle size={12} />
              PROCTORED
            </span>
          )}
        </div>

        <div className="flex items-center gap-4">
          <div className={`flex items-center gap-2 font-mono font-bold text-lg ${
            timeLeft < 300 ? 'text-red-200 animate-pulse' : 'text-white'
          }`}>
            <Clock size={20} />
            {formatTime(timeLeft)}
          </div>
          <button
            onClick={() => {
              if (confirm('Are you sure you want to submit? This cannot be undone.')) {
                submitAssessment();
              }
            }}
            disabled={submitting}
            className="bg-green-600 text-white font-bold px-4 py-2 rounded-lg hover:bg-green-700 transition flex items-center gap-2 disabled:opacity-50"
          >
            <Send size={16} />
            {submitting ? 'Submitting...' : 'Submit'}
          </button>
        </div>
      </div>

      {/* IDE Body */}
      <div className="flex flex-1 overflow-hidden">
        {/* Problem Statement */}
        <div className="w-2/5 bg-gray-900 border-r border-gray-700 p-6 overflow-y-auto">
          <h3 className="text-white font-bold text-lg mb-4">Problem Statement</h3>
          <div className="text-gray-300 text-sm whitespace-pre-wrap font-mono">
            {state.assessment.problem_statement}
          </div>
          
          <div className="mt-6 bg-gray-800 rounded-lg p-3">
            <div className="text-xs text-gray-400 mb-2">Marks Distribution</div>
            <div className="text-sm text-gray-300">
              <div>Total: {state.assessment.total_marks} marks</div>
            </div>
          </div>
        </div>

        {/* Code Editor */}
        <div className="w-3/5 flex flex-col">
          <div className="bg-gray-800 px-4 py-2 flex items-center justify-between">
            <span className="text-gray-400 text-sm">Code Editor</span>
            <span className="text-gray-500 text-xs">{code.split('\n').length} lines</span>
          </div>
          <textarea
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="flex-1 bg-gray-950 text-green-400 font-mono text-sm p-4 resize-none outline-none"
            placeholder="// Write your solution here..."
            spellCheck={false}
          />
        </div>
      </div>
    </div>
  );
};
