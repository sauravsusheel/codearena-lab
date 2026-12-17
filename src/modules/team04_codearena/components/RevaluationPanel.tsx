import React, { useEffect, useState } from 'react';
import { FileEdit, Send, Clock, CheckCircle2, AlertCircle } from 'lucide-react';
import { codeArenaApi } from '../services/codeArenaApi';
import { CampusEventBus } from '../../../core/resilience/EventBus';
import { IsolatedStorage } from '../../../core/resilience/IsolatedStorage';
import { useAuth } from '../../../context/AuthContext';
import { MarksheetRecord } from './MarksheetPanel';

interface RevaluationPanelProps {
  marksheets: MarksheetRecord[];
  selectedGradeId: string;
  onSelectGradeId: (gradeId: string) => void;
  onSubmitted: () => Promise<void> | void;
}

const approvalsStorage = new IsolatedStorage('approvals');

export const RevaluationPanel: React.FC<RevaluationPanelProps> = ({
  marksheets,
  selectedGradeId,
  onSelectGradeId,
  onSubmitted,
}) => {
  const { user } = useAuth();
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const activeMarksheet =
    marksheets.find((m) => (m.grade_id || m.id) === selectedGradeId) || marksheets[0] || null;
  const activeGradeId = activeMarksheet ? activeMarksheet.grade_id || activeMarksheet.id || '' : '';

  useEffect(() => {
    setFeedback(null);
  }, [activeGradeId]);

  const isReviewed =
    activeMarksheet &&
    activeMarksheet.faculty_override_marks !== null &&
    activeMarksheet.faculty_override_marks !== undefined;
  const isPending = Boolean(activeMarksheet?.re_eval_requested) && !isReviewed;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGradeId || !activeMarksheet) return;
    if (reason.trim().length < 20) {
      setFeedback({
        type: 'error',
        text: 'Please provide a detailed revaluation reason (minimum 20 characters).',
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      await codeArenaApi.smartDisputeGrade(activeGradeId, reason.trim());

      // Sync incoming revaluation ticket into Faculty Approvals Queue storage & event bus
      const existing = approvalsStorage.getItem<any[]>('items_queue', []);
      const ticketId = `reval-${activeGradeId}`;
      const newTicket = {
        id: ticketId,
        type: 'EXAM_MODERATION',
        applicantName: user?.name || activeMarksheet.student_name,
        applicantRole: user?.roleTitle || 'MCA Student',
        applicantCode: activeMarksheet.reg_no || user?.employeeId || 'STUDENT',
        title: `CodeArena Revaluation: ${activeMarksheet.course_code} — ${activeMarksheet.assessment_title}`,
        details: `Score: ${Number(activeMarksheet.final_marks || 0).toFixed(2)}/${activeMarksheet.total_marks} (System: ${activeMarksheet.system_no || 'Sandbox'}). Reason: ${reason.trim()}`,
        submittedAt: new Date().toISOString(),
        status: 'PENDING',
        priority: 'HIGH',
      };
      const filtered = Array.isArray(existing) ? existing.filter((i) => i.id !== ticketId) : [];
      approvalsStorage.setItem('items_queue', [newTicket, ...filtered]);
      CampusEventBus.publish('CODEARENA_REVALUATION_REQUESTED', 'codearena', {
        gradeId: activeGradeId,
        studentName: user?.name,
        courseCode: activeMarksheet.course_code,
      });

      setReason('');
      setFeedback({
        type: 'success',
        text: 'Revaluation request submitted! Status is now Pending Faculty Review.',
      });
      await onSubmitted();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to submit revaluation request.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div id="student-revaluation-section" className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h3 className="font-serif font-bold text-lg text-cu-navy flex items-center gap-2">
            <FileEdit size={18} className="text-amber-600" />
            Revaluation Request
          </h3>
          <p className="text-xs text-slate-500">
            Submit an edge-case logic clarification, partial step marks request, or test-case dispute to your faculty.
          </p>
        </div>

        {activeMarksheet && (
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold self-start sm:self-auto ${
              isReviewed
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : isPending
                ? 'bg-amber-50 text-amber-900 border border-amber-300'
                : 'bg-slate-100 text-slate-600 border border-slate-200'
            }`}
          >
            {isReviewed ? (
              <>
                <CheckCircle2 size={13} className="text-emerald-600" />
                <span>Reviewed</span>
              </>
            ) : isPending ? (
              <>
                <Clock size={13} className="text-amber-600" />
                <span>Pending Faculty Review</span>
              </>
            ) : (
              <>
                <AlertCircle size={13} className="text-slate-500" />
                <span>Eligible for Revaluation</span>
              </>
            )}
          </span>
        )}
      </div>

      {marksheets.length === 0 ? (
        <p className="text-xs text-slate-500 py-4 text-center">
          Complete an evaluated assessment above to unlock revaluation requests.
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {feedback && (
            <div
              className={`p-3 rounded-xl border text-xs font-semibold ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Evaluated Assessment
            </label>
            <select
              value={activeGradeId}
              onChange={(e) => onSelectGradeId(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold bg-slate-50 text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-400"
            >
              {marksheets.map((m) => {
                const gid = m.grade_id || m.id || '';
                return (
                  <option key={gid} value={gid}>
                    {m.course_code} — {m.assessment_title} (Awarded: {Number(m.final_marks || 0).toFixed(2)}/{m.total_marks})
                  </option>
                );
              })}
            </select>
          </div>

          {isPending && activeMarksheet?.student_dispute_note && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 space-y-1">
              <div className="font-bold">Submitted Request Note (Pending Faculty Review):</div>
              <p className="text-amber-900">{activeMarksheet.student_dispute_note}</p>
            </div>
          )}

          {isReviewed && activeMarksheet?.faculty_override_reason && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950 space-y-1">
              <div className="font-bold">Faculty Review Outcome:</div>
              <p>{activeMarksheet.faculty_override_reason}</p>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Reason for Revaluation (minimum 20 characters)
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain edge-case logic, partial step marks, or test-case output discrepancy..."
              className="w-full border border-slate-300 rounded-xl p-3 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting || isPending}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0a1e3b] text-amber-300 font-bold text-xs hover:bg-[#112d57] transition disabled:opacity-50"
            >
              <Send size={14} />
              <span>
                {submitting
                  ? 'Submitting...'
                  : isPending
                  ? 'Pending Faculty Review'
                  : 'Submit Revaluation Request'}
              </span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

export default RevaluationPanel;
