import React, { useState, useEffect } from 'react';
import {
  X,
  ShieldCheck,
  Monitor,
  Play,
  AlertTriangle,
  Wifi,
  Clock,
  CheckCircle2,
  XCircle,
  Send,
} from 'lucide-react';
import { CodingAssessment } from '../types/codearena.types';
import { codeArenaApi } from '../services/codeArenaApi';

export type StudentAssessmentItem = CodingAssessment;

interface ExamEnrollmentModalProps {
  assessment: CodingAssessment | null;
  defaultRegNo: string;
  onClose: () => void;
  onConfirmStart: (params: {
    regNo: string;
    systemNo: string;
    assessmentMode: 'LAB' | 'REMOTE';
  }) => Promise<void>;
}

const LAB_STATIONS = Array.from({ length: 60 }, (_, idx) => `PC-${String(idx + 1).padStart(2, '0')}`);

export const ExamEnrollmentModal: React.FC<ExamEnrollmentModalProps> = ({
  assessment,
  defaultRegNo,
  onClose,
  onConfirmStart,
}) => {
  const [assessmentMode, setAssessmentMode] = useState<'LAB' | 'REMOTE'>('LAB');
  const [systemNo, setSystemNo] = useState('PC-01');
  const [remoteReason, setRemoteReason] = useState('');
  const [remoteStatus, setRemoteStatus] = useState<'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED'>('NONE');
  const [reviewerNote, setReviewerNote] = useState<string | null>(null);
  const [requestingRemote, setRequestingRemote] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Silently bind authenticated student's USN without a manual form field
  const boundRegNo = String(assessment?.reg_no || defaultRegNo || '').trim();

  useEffect(() => {
    if (!assessment) return;
    setAssessmentMode(assessment.assessment_mode === 'REMOTE' ? 'REMOTE' : 'LAB');
    setSystemNo(assessment.system_no && assessment.system_no !== 'REMOTE-PROCTOR' ? assessment.system_no : 'PC-01');
    setRemoteStatus((assessment.remote_request_status as any) || 'NONE');
    setReviewerNote(null);
    setError(null);

    void codeArenaApi
      .smartGetRemoteRequestStatus(assessment.id)
      .then((res) => {
        if (res?.status) setRemoteStatus(res.status);
        if (res?.request?.reviewer_note) setReviewerNote(res.request.reviewer_note);
      })
      .catch(() => {});
  }, [assessment?.id]);

  // Poll faculty approval status while Remote Assessment is pending
  useEffect(() => {
    if (!assessment || assessmentMode !== 'REMOTE' || remoteStatus !== 'PENDING') return;
    const interval = setInterval(() => {
      codeArenaApi
        .smartGetRemoteRequestStatus(assessment.id)
        .then((res) => {
          if (res?.status) setRemoteStatus(res.status);
          if (res?.request?.reviewer_note) setReviewerNote(res.request.reviewer_note);
        })
        .catch(() => {});
    }, 3000);
    return () => clearInterval(interval);
  }, [assessment?.id, assessmentMode, remoteStatus]);

  if (!assessment) return null;

  const handleRequestRemotePermission = async () => {
    setRequestingRemote(true);
    setError(null);
    try {
      const res = await codeArenaApi.smartRequestRemoteAssessment(assessment.id, {
        usn: boundRegNo,
        reason: remoteReason.trim() || 'Requesting off-campus remote workstation exam access',
        location_note: 'AI Webcam & Audio Proctoring Ready',
      });
      setRemoteStatus((res?.status as any) || 'PENDING');
      setReviewerNote(null);
    } catch (err: any) {
      setError(err?.message || 'Failed to send remote assessment permission request.');
    } finally {
      setRequestingRemote(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (assessmentMode === 'REMOTE') {
      if (remoteStatus !== 'APPROVED') {
        setError('Faculty approval is required before launching a Remote Assessment.');
        return;
      }
      setSubmitting(true);
      setError(null);
      try {
        await onConfirmStart({
          regNo: boundRegNo,
          systemNo: 'REMOTE-PROCTOR',
          assessmentMode: 'REMOTE',
        });
      } catch (err: any) {
        setError(err?.message || 'Failed to launch remote assessment.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const trimmedSys = systemNo.trim().toUpperCase();
    if (!trimmedSys) {
      setError('Please select your assigned Lab Workstation.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onConfirmStart({
        regNo: boundRegNo,
        systemNo: trimmedSys,
        assessmentMode: 'LAB',
      });
    } catch (err: any) {
      setError(err?.message || 'Failed to enroll and start assessment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="exam-enroll-modal-title"
    >
      <div
        className="bg-white w-full max-w-md rounded-2xl border border-amber-400/35 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-[#08172c] to-[#0f294d] px-5 py-4 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-400/30">
              <ShieldCheck size={18} />
            </div>
            <div className="min-w-0">
              <h3 id="exam-enroll-modal-title" className="font-serif font-bold text-base truncate">
                Exam Verification &amp; Mode Check-In
              </h3>
              <p className="text-[11px] text-amber-300 font-semibold truncate">
                {assessment.course_code} · {assessment.title}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close enrollment modal"
            className="p-1 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 flex items-start gap-2.5 text-xs text-amber-950">
            <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Sandboxed Exam Mode Lock</p>
              <p className="text-[11px] text-amber-800 mt-0.5">
                Starting locks the IDE into proctored exam mode for {assessment.duration_minutes} minutes with station-mapped anti-copy question sets.
              </p>
            </div>
          </div>

          {/* Assessment Mode Dropdown */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
              <Wifi size={13} className="text-cu-navy" />
              <span>Assessment Mode *</span>
            </label>
            <select
              value={assessmentMode}
              onChange={(e) => {
                setAssessmentMode(e.target.value as 'LAB' | 'REMOTE');
                setError(null);
              }}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-amber-400"
            >
              <option value="LAB">Lab Assessment (On-Campus Workstation Check-In)</option>
              <option value="REMOTE">Remote Assessment (Faculty Approval + AI Webcam/Audio Proctor)</option>
            </select>
          </div>

          {assessmentMode === 'LAB' ? (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <Monitor size={13} className="text-cu-navy" />
                <span>Lab Workstation (Station ID) *</span>
              </label>
              <select
                value={systemNo}
                onChange={(e) => setSystemNo(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono font-semibold text-slate-900 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-amber-400"
              >
                {LAB_STATIONS.map((st) => (
                  <option key={st} value={st}>
                    {st} — CodeArena Lab Workstation
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">Faculty Remote Authorization</span>
                {remoteStatus === 'PENDING' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold">
                    <Clock size={11} className="animate-spin" />
                    Pending Faculty Remote Approval...
                  </span>
                )}
                {remoteStatus === 'APPROVED' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-[11px] font-bold">
                    <CheckCircle2 size={11} />
                    Remote Approved
                  </span>
                )}
                {remoteStatus === 'REJECTED' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300 text-[11px] font-bold">
                    <XCircle size={11} />
                    Declined
                  </span>
                )}
              </div>

              {reviewerNote && (
                <p className="text-[11px] text-slate-600 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200">
                  Faculty note: {reviewerNote}
                </p>
              )}

              {(remoteStatus === 'NONE' || remoteStatus === 'REJECTED') && (
                <>
                  <input
                    type="text"
                    value={remoteReason}
                    onChange={(e) => setRemoteReason(e.target.value)}
                    placeholder="Reason / location note (optional, e.g. Home workstation)"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
                  />
                  <button
                    type="button"
                    onClick={handleRequestRemotePermission}
                    disabled={requestingRemote}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#0a1e3b] text-amber-300 font-bold text-xs hover:bg-[#112d57] transition disabled:opacity-50"
                  >
                    <Send size={13} />
                    <span>
                      {requestingRemote
                        ? 'Sending Request to Faculty...'
                        : 'Request Remote Assessment Permission'}
                    </span>
                  </button>
                </>
              )}

              {remoteStatus === 'PENDING' && (
                <p className="text-[11px] text-slate-500">
                  Waiting for your faculty proctor to approve remote access in Faculty Portal &gt; Proctor Queue &gt; Remote Requests. This status refreshes automatically.
                </p>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 transition"
            >
              Cancel
            </button>
            {assessmentMode === 'LAB' ? (
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-[#0a1e3b] font-bold text-xs shadow-sm hover:from-amber-400 hover:to-amber-500 transition disabled:opacity-50"
              >
                <Play size={14} />
                <span>{submitting ? 'Starting Exam...' : 'Start Assessment'}</span>
              </button>
            ) : remoteStatus === 'APPROVED' ? (
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition disabled:opacity-50"
              >
                <Play size={14} />
                <span>{submitting ? 'Launching Proctored Exam...' : 'Remote Approved — Launch Proctored Exam'}</span>
              </button>
            ) : null}
          </div>
        </form>
      </div>
    </div>
  );
};

export default ExamEnrollmentModal;
