import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle,
  FileText,
  User,
  Clock,
  Edit,
  Monitor,
  Play,
  XCircle,
  Hash,
  Wifi,
} from 'lucide-react';
import { codeArenaApi } from '../services/codeArenaApi';
import { RemoteAssessmentRequest } from '../types/codearena.types';

interface TerminatedAttempt {
  id: string;
  assessment_title: string;
  student_name: string;
  usn: string;
  reg_no?: string;
  system_no?: string;
  remaining_seconds?: number;
  course_code: string;
  violation_reason: string;
  appeal_reason?: string;
  appeal_status: 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED';
  updated_at: string;
}

interface GradeDispute {
  id: string;
  assessment_title: string;
  student_name: string;
  usn: string;
  course_code: string;
  auto_logic_marks: number;
  auto_quality_marks: number;
  auto_total_marks: number;
  final_marks: number;
  student_dispute_note: string;
  updated_at: string;
}

const formatMMSS = (seconds?: number) => {
  const s = Math.max(0, Number(seconds ?? 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
};

export const FacultyProctorQueue: React.FC = () => {
  const [tab, setTab] = useState<'terminated' | 'remote' | 'disputes'>('terminated');
  const [terminated, setTerminated] = useState<TerminatedAttempt[]>([]);
  const [remoteRequests, setRemoteRequests] = useState<RemoteAssessmentRequest[]>([]);
  const [disputes, setDisputes] = useState<GradeDispute[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadQueue();
    const interval = setInterval(loadQueue, 5000);
    return () => clearInterval(interval);
  }, []);

  const loadQueue = async () => {
    try {
      const data = await codeArenaApi.smartProctorQueue();
      setTerminated(data.terminated_attempts || []);
      setRemoteRequests(data.remote_requests || []);
      setDisputes(data.grade_disputes || []);
    } catch (error) {
      console.error('Failed to load queue:', error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4 mb-6">
        <div>
          <h2 className="text-xl font-bold text-cu-navy flex items-center gap-2">
            <AlertTriangle size={22} className="text-orange-500" />
            Faculty Proctor &amp; Re-evaluation Queue
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Review tab-switch terminated sessions and incoming student grade disputes in real time
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab('terminated')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
              tab === 'terminated'
                ? 'bg-red-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Terminated ({terminated.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('remote')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
              tab === 'remote'
                ? 'bg-amber-500 text-[#0a1e3b] shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Remote Requests ({remoteRequests.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('disputes')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
              tab === 'disputes'
                ? 'bg-[#0a1e3b] text-amber-300 shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Disputes ({disputes.length})
          </button>
        </div>
      </div>

      {loading ? (
        <div className="text-center py-12 text-xs text-slate-500">Loading proctor queue...</div>
      ) : tab === 'terminated' ? (
        <TerminatedQueue attempts={terminated} onActionDone={loadQueue} />
      ) : tab === 'remote' ? (
        <RemoteRequestsQueue requests={remoteRequests} onActionDone={loadQueue} />
      ) : (
        <DisputesQueue disputes={disputes} onOverride={loadQueue} />
      )}
    </div>
  );
};

const RemoteRequestsQueue: React.FC<{ requests: RemoteAssessmentRequest[]; onActionDone: () => void }> = ({
  requests,
  onActionDone,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleApprove = async (reqItem: RemoteAssessmentRequest) => {
    setBusyId(reqItem.id);
    setFeedback(null);
    try {
      await codeArenaApi.smartApproveRemoteRequest(
        reqItem.id,
        'Approved by Faculty for AI Webcam & Audio Proctored Remote Exam'
      );
      setFeedback(`Approved Remote Access for ${reqItem.student_name} (${reqItem.usn}).`);
      onActionDone();
    } catch (err: any) {
      alert(err?.message || 'Failed to approve remote access.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (reqItem: RemoteAssessmentRequest) => {
    setBusyId(reqItem.id);
    setFeedback(null);
    try {
      await codeArenaApi.smartRejectRemoteRequest(reqItem.id, 'Declined — please check in from an on-campus lab PC');
      setFeedback(`Declined remote request for ${reqItem.student_name} (${reqItem.usn}).`);
      onActionDone();
    } catch (err: any) {
      alert(err?.message || 'Failed to reject remote request.');
    } finally {
      setBusyId(null);
    }
  };

  if (requests.length === 0) {
    return (
      <div className="text-center py-12 text-slate-500 text-xs">
        <Wifi size={40} className="mx-auto mb-3 text-emerald-500 opacity-60" />
        <p className="font-semibold">No pending Remote Assessment requests</p>
        <p className="text-[11px] text-slate-400 mt-1">
          Students requesting off-campus AI-proctored access appear here in real time.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
          {feedback}
        </div>
      )}
      {requests.map((r) => (
        <div key={r.id} className="rounded-2xl border border-amber-300 bg-amber-50/60 p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="px-2 py-0.5 rounded-full bg-[#0a1e3b] text-amber-300 text-[10px] font-bold">
                  {r.course_code || 'LAB'}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-amber-200 text-amber-950 text-[10px] font-bold">
                  REMOTE ACCESS REQUEST
                </span>
              </div>
              <h4 className="font-bold text-slate-900 text-sm">{r.assessment_title}</h4>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 mt-1">
                <span className="inline-flex items-center gap-1 font-semibold">
                  <User size={12} />
                  {r.student_name}
                </span>
                <span className="inline-flex items-center gap-1 font-mono font-bold text-cu-navy">
                  <Hash size={12} />
                  {r.usn}
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-slate-500">
                  <Clock size={12} />
                  {new Date(r.created_at).toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          {r.reason && (
            <div className="bg-white rounded-xl border border-amber-200 p-2.5 text-xs text-slate-700">
              <span className="font-bold text-slate-900">Student Note:</span> {r.reason}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyId === r.id}
              onClick={() => handleApprove(r)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition disabled:opacity-50"
            >
              <CheckCircle size={13} />
              <span>{busyId === r.id ? 'Updating...' : 'Approve Remote Access'}</span>
            </button>
            <button
              type="button"
              disabled={busyId === r.id}
              onClick={() => handleReject(r)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-red-50 text-red-700 border border-red-300 font-bold text-xs transition disabled:opacity-50"
            >
              <XCircle size={13} />
              <span>Decline</span>
            </button>
          </div>
        </div>
      ))}
    </div>
  );
};

const TerminatedQueue: React.FC<{ attempts: TerminatedAttempt[]; onActionDone: () => void }> = ({
  attempts,
  onActionDone,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleGrantResume = async (attempt: TerminatedAttempt) => {
    setBusyId(attempt.id);
    setFeedback(null);
    try {
      const customNote = (notesById[attempt.id] || '').trim();
      await codeArenaApi.smartResumeAttempt(
        attempt.id,
        customNote || 'Faculty proctor granted permission to resume test'
      );
      setFeedback(`Permission granted — ${attempt.student_name} (${attempt.reg_no || attempt.usn}) can now resume their exam.`);
      onActionDone();
    } catch (error: any) {
      alert(error.message || 'Failed to resume assessment');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmTermination = async (attempt: TerminatedAttempt) => {
    if (!confirm(`Confirm permanent termination for ${attempt.student_name} (${attempt.reg_no || attempt.usn})?`)) {
      return;
    }
    setBusyId(attempt.id);
    setFeedback(null);
    try {
      await codeArenaApi.smartConfirmTermination(
        attempt.id,
        (notesById[attempt.id] || '').trim() || 'Permanent termination confirmed by faculty proctor'
      );
      setFeedback(`Permanent termination confirmed for ${attempt.student_name}.`);
      onActionDone();
    } catch (error: any) {
      alert(error.message || 'Failed to confirm permanent termination');
    } finally {
      setBusyId(null);
    }
  };

  if (attempts.length === 0) {
    return (
      <div className="space-y-3">
        {feedback && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
            {feedback}
          </div>
        )}
        <div className="text-center py-12 text-slate-500 text-xs">
          <CheckCircle size={42} className="mx-auto mb-3 opacity-30" />
          <p>No terminated assessments pending review</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
          {feedback}
        </div>
      )}

      {attempts.map((attempt) => {
        const isBusy = busyId === attempt.id;
        return (
          <div key={attempt.id} className="border border-red-200 rounded-2xl p-4 bg-red-50/70 space-y-3">
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
              <div>
                <h4 className="font-bold text-slate-900 text-sm">{attempt.assessment_title}</h4>
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 mt-1.5">
                  <span className="flex items-center gap-1 font-semibold text-slate-900">
                    <User size={13} className="text-cu-navy" />
                    {attempt.student_name}
                  </span>
                  <span className="flex items-center gap-1 font-mono bg-white px-2 py-0.5 rounded border border-slate-200">
                    <Hash size={11} />
                    {attempt.reg_no || attempt.usn}
                  </span>
                  {attempt.system_no && (
                    <span className="flex items-center gap-1 font-mono font-bold text-cu-navy bg-white px-2 py-0.5 rounded border border-slate-200">
                      <Monitor size={11} />
                      {attempt.system_no}
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded bg-[#0a1e3b] text-amber-300 font-bold text-[10px]">
                    {attempt.course_code}
                  </span>
                  <span className="flex items-center gap-1 font-mono text-red-700 font-bold">
                    <Clock size={12} />
                    Remaining: {formatMMSS(attempt.remaining_seconds)}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {new Date(attempt.updated_at).toLocaleString()}
                  </span>
                </div>
              </div>

              <span
                className={`px-3 py-1 rounded-full text-[11px] font-bold self-start shrink-0 ${
                  attempt.appeal_status === 'PENDING'
                    ? 'bg-amber-100 text-amber-900 border border-amber-300'
                    : 'bg-red-100 text-red-800 border border-red-200'
                }`}
              >
                {attempt.appeal_status === 'PENDING' ? 'Justification Submitted' : 'Awaiting Justification'}
              </span>
            </div>

            <div className="bg-white rounded-xl border border-red-100 p-3.5 text-xs space-y-2">
              <div>
                <span className="font-bold text-red-700 uppercase text-[10px] tracking-wider">
                  Violation Type &amp; Reason
                </span>
                <p className="text-slate-800 font-semibold mt-0.5">{attempt.violation_reason}</p>
              </div>

              <div className="pt-2 border-t border-slate-100">
                <span className="font-bold text-slate-700 uppercase text-[10px] tracking-wider">
                  Student&apos;s Submitted Justification
                </span>
                <p className="text-slate-700 mt-0.5 italic">
                  {attempt.appeal_reason || 'No justification submitted yet by the student.'}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <input
                type="text"
                value={notesById[attempt.id] || ''}
                onChange={(e) => setNotesById((prev) => ({ ...prev, [attempt.id]: e.target.value }))}
                placeholder="Optional proctor note (e.g., Verified genuine system alert)"
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
              />
              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleGrantResume(attempt)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 bg-emerald-600 text-white font-bold text-xs py-2.5 px-4 rounded-xl hover:bg-emerald-700 transition disabled:opacity-50"
                >
                  <Play size={13} />
                  <span>{isBusy ? 'Processing...' : 'Grant Permission & Resume Test'}</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleConfirmTermination(attempt)}
                  className="inline-flex items-center justify-center gap-1.5 bg-red-600 text-white font-bold text-xs py-2.5 px-4 rounded-xl hover:bg-red-700 transition disabled:opacity-50"
                >
                  <XCircle size={13} />
                  <span>Confirm Permanent Termination</span>
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

const DisputesQueue: React.FC<{ disputes: GradeDispute[]; onOverride: () => void }> = ({
  disputes,
  onOverride,
}) => {
  const [selectedDispute, setSelectedDispute] = useState<string | null>(null);
  const [overrideMarks, setOverrideMarks] = useState('');
  const [overrideReason, setOverrideReason] = useState('');

  const handleOverride = async (dispute: GradeDispute) => {
    const marks = parseFloat(overrideMarks);

    if (isNaN(marks) || marks < 0) {
      alert('Please enter a valid marks value');
      return;
    }

    if (!overrideReason || overrideReason.length < 10) {
      alert('Please provide an override reason (minimum 10 characters)');
      return;
    }

    if (!confirm(`Override grade to ${marks} marks?`)) {
      return;
    }

    try {
      await codeArenaApi.smartOverrideGrade(dispute.id, marks, overrideReason);

      alert('Grade overridden successfully');
      setSelectedDispute(null);
      setOverrideMarks('');
      setOverrideReason('');
      onOverride();
    } catch (error: any) {
      alert(error.message || 'Failed to override grade');
    }
  };

  if (disputes.length === 0) {
    return (
      <div className="text-center py-12 text-slate-500 text-xs">
        <FileText size={42} className="mx-auto mb-3 opacity-30" />
        <p>No grade disputes pending review</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {disputes.map((dispute) => (
        <div key={dispute.id} className="border border-blue-200 rounded-2xl p-4 bg-blue-50/70">
          <div className="flex items-start justify-between mb-3">
            <div>
              <h4 className="font-bold text-gray-800 text-sm">{dispute.assessment_title}</h4>
              <div className="flex items-center gap-4 text-xs text-gray-600 mt-1">
                <span className="flex items-center gap-1">
                  <User size={13} />
                  {dispute.student_name} ({dispute.usn})
                </span>
                <span>{dispute.course_code}</span>
              </div>
            </div>

            <div className="text-right">
              <div className="text-xs text-gray-600">Current Grade</div>
              <div className="text-xl font-bold text-blue-700">{dispute.final_marks?.toFixed(2)}</div>
            </div>
          </div>

          <div className="bg-white rounded-xl p-3 mb-3 text-xs space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <span className="font-semibold text-gray-600">Logic Marks:</span>
                <span className="ml-2">{dispute.auto_logic_marks?.toFixed(2)}</span>
              </div>
              <div>
                <span className="font-semibold text-gray-600">Quality Marks:</span>
                <span className="ml-2">{dispute.auto_quality_marks?.toFixed(2)}</span>
              </div>
            </div>

            <div className="pt-2 border-t">
              <span className="font-semibold text-gray-700">Student Note:</span>
              <p className="text-gray-600 mt-1">{dispute.student_dispute_note}</p>
            </div>
          </div>

          {selectedDispute === dispute.id ? (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    New Marks (0-100)
                  </label>
                  <input
                    type="number"
                    value={overrideMarks}
                    onChange={(e) => setOverrideMarks(e.target.value)}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs"
                    placeholder="Enter new marks"
                    step="0.01"
                  />
                </div>
                <div className="text-xs text-gray-600 pt-6">
                  Original: {dispute.auto_total_marks?.toFixed(2)}
                </div>
              </div>

              <textarea
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                className="w-full border border-gray-300 rounded-lg p-3 text-xs"
                rows={2}
                placeholder="Override reason (required, min 10 characters)..."
              />

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handleOverride(dispute)}
                  className="flex-1 bg-blue-600 text-white font-bold text-xs py-2 rounded-lg hover:bg-blue-700 transition flex items-center justify-center gap-2"
                >
                  <Edit size={14} />
                  Override Grade
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDispute(null);
                    setOverrideMarks('');
                    setOverrideReason('');
                  }}
                  className="flex-1 bg-gray-200 text-gray-700 font-bold text-xs py-2 rounded-lg hover:bg-gray-300 transition"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setSelectedDispute(dispute.id);
                setOverrideMarks(dispute.final_marks.toFixed(2));
              }}
              className="w-full bg-blue-600 text-white font-semibold text-xs py-2 rounded-lg hover:bg-blue-700 transition flex items-center justify-center gap-2"
            >
              <Edit size={14} />
              Review &amp; Override
            </button>
          )}
        </div>
      ))}
    </div>
  );
};
