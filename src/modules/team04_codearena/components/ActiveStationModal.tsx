import React, { useEffect, useState } from 'react';
import {
  X,
  Monitor,
  Wifi,
  Cpu,
  Clock,
  User,
  BookOpen,
  Code2,
  Send,
  PowerOff,
  CheckCircle2,
  AlertTriangle,
  Activity,
} from 'lucide-react';
import { codeArenaApi } from '../services/codeArenaApi';
import { StudentCodingStation } from '../types/codearena.types';

interface ActiveStationModalProps {
  station: StudentCodingStation | null;
  onClose: () => void;
  onSessionTerminated: () => void;
}

export const ActiveStationModal: React.FC<ActiveStationModalProps> = ({
  station,
  onClose,
  onSessionTerminated,
}) => {
  const [inspecting, setInspecting] = useState(false);
  const [liveCodeData, setLiveCodeData] = useState<any>(null);
  const [showWarningBox, setShowWarningBox] = useState(false);
  const [warningText, setWarningText] = useState('');
  const [sendingWarning, setSendingWarning] = useState(false);
  const [terminating, setTerminating] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setInspecting(false);
    setLiveCodeData(null);
    setShowWarningBox(false);
    setWarningText('');
    setFeedback(null);
  }, [station?.stationId]);

  useEffect(() => {
    if (!station) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [station, onClose]);

  if (!station) return null;

  const rawStation = station as any;
  const runtimeLabel = rawStation.sandbox_runtime || rawStation.sandboxRuntime || 'gVisor';
  const totalMinutes = Math.max(station.sessionMinutes || 0, 1);
  const activePct = Math.min(100, Math.round(((station.activeMinutes || 0) / totalMinutes) * 100));
  const passRate =
    station.totalSubmissions > 0
      ? Math.round((station.acceptedSubmissions / station.totalSubmissions) * 100)
      : 0;

  const handleInspectCode = async () => {
    setInspecting(true);
    setFeedback(null);
    try {
      const targetKey = station.sessionKey || station.stationId;
      const data = await codeArenaApi.stationLiveCode(targetKey);
      setLiveCodeData(data);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Unable to fetch live code snapshot' });
    } finally {
      setInspecting(false);
    }
  };

  const handleSendWarning = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!warningText.trim()) return;
    setSendingWarning(true);
    setFeedback(null);
    try {
      await codeArenaApi.createBroadcast({
        message: `[${station.stationId} · ${station.studentUsn || station.studentName}] ${warningText.trim()}`,
        severity: 'WARNING',
      });
      setFeedback({ type: 'success', text: `Warning / broadcast dispatched to ${station.studentName || station.stationId}.` });
      setWarningText('');
      setShowWarningBox(false);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to send warning broadcast' });
    } finally {
      setSendingWarning(false);
    }
  };

  const handleTerminateSession = async () => {
    const confirmed = window.confirm(
      `Terminate active sandbox session on ${station.stationId} (${station.studentName || station.studentUsn})?`
    );
    if (!confirmed) return;

    setTerminating(true);
    setFeedback(null);
    try {
      const targetKey = station.sessionKey || station.stationId;
      await codeArenaApi.terminateStationSession(targetKey);
      onSessionTerminated();
      onClose();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to terminate sandbox session' });
    } finally {
      setTerminating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-3 sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="active-station-modal-title"
    >
      <div
        className="bg-white w-full max-w-2xl rounded-2xl border border-amber-400/35 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-[#08172c] to-[#0f294d] px-5 py-4 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-400/30">
              <Monitor size={18} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center flex-wrap gap-2">
                <h3 id="active-station-modal-title" className="font-mono font-bold text-base">
                  {station.stationId}
                </h3>
                <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-500/25 text-amber-200 border border-amber-400/40">
                  Question Set #{station.assignedSetIndex || 1}
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-200 border border-sky-400/40">
                  <Activity size={10} />
                  {station.status === 'RUNNING' ? 'Executing Sandbox' : 'Active Coding'}
                </span>
              </div>
              <p className="text-xs text-slate-300 truncate">
                Live Laboratory Terminal Inspection &amp; Faculty Controls
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close station details"
            className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 space-y-5 overflow-y-auto">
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

          {/* Station & Network Info + Student & Course Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Wifi size={13} className="text-sky-600" />
                <span>Station &amp; Network Info</span>
              </div>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Station ID:</span>
                  <span className="font-mono font-bold text-slate-900">{station.stationId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Assigned Question Set:</span>
                  <span className="font-mono font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded border border-amber-300">
                    Set #{station.assignedSetIndex || 1}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">IP Address:</span>
                  <span className="font-mono font-semibold text-slate-800">{station.ipAddress || 'N/A'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Sandbox Runtime:</span>
                  <span className="font-mono font-bold text-cu-navy flex items-center gap-1">
                    <Cpu size={12} className="text-amber-600" />
                    {runtimeLabel}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 shrink-0">Last Heartbeat:</span>
                  <span className="font-mono text-[11px] text-slate-700 truncate" title={station.lastActiveTime}>
                    {station.lastActiveTime || 'Just now'}
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <User size={13} className="text-amber-600" />
                <span>Student &amp; Course Metadata</span>
              </div>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Student Name:</span>
                  <span className="font-bold text-slate-900">{station.studentName || 'Unassigned'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">USN:</span>
                  <span className="font-mono font-bold text-slate-800">{station.studentUsn || 'N/A'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Subject &amp; Language:</span>
                  <span className="font-mono font-bold text-cu-navy bg-white px-2 py-0.5 rounded border border-slate-200">
                    {station.subjectCode || 'PRG'} - {(station.language || 'python').toUpperCase()}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 shrink-0">Problem:</span>
                  <span className="font-semibold text-slate-800 truncate" title={station.currentProblemTitle}>
                    {station.currentProblemTitle || 'Active IDE Session'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Live Coding Telemetry */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Clock size={13} className="text-emerald-600" />
              <span>Live Coding Telemetry</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <div className="text-slate-500 text-[11px]">Active / Total Session</div>
                <div className="font-mono font-bold text-sm text-slate-900 mt-0.5">
                  {station.activeMinutes}m active / {station.sessionMinutes}m
                </div>
                <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden mt-2">
                  <div className="bg-emerald-500 h-full rounded-full" style={{ width: `${activePct}%` }} />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <div className="text-slate-500 text-[11px]">Idle Time Breakdown</div>
                <div className="font-mono font-bold text-sm text-amber-700 mt-0.5">
                  {station.idleMinutes}m idle
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  {activePct}% active typing focus
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <div className="text-slate-500 text-[11px]">Test-Case Execution</div>
                <div className="font-mono font-bold text-sm text-emerald-700 mt-0.5 flex items-center gap-1">
                  <CheckCircle2 size={14} />
                  {station.acceptedSubmissions} / {station.totalSubmissions} accepted
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  {passRate}% recent pass rate
                </div>
              </div>
            </div>
          </div>

          {/* Quick Faculty Actions */}
          <div className="space-y-3">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              Quick Faculty Actions
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleInspectCode}
                disabled={inspecting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0a1e3b] text-amber-300 font-bold text-xs hover:bg-[#112d57] transition disabled:opacity-50"
              >
                <Code2 size={14} />
                <span>{inspecting ? 'Loading Live Code...' : 'Inspect Live Code'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowWarningBox((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500/15 text-amber-900 border border-amber-500/35 font-bold text-xs hover:bg-amber-500/25 transition"
              >
                <AlertTriangle size={14} />
                <span>Send Warning / Broadcast</span>
              </button>

              <button
                type="button"
                onClick={handleTerminateSession}
                disabled={terminating}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 text-white font-bold text-xs hover:bg-red-700 transition disabled:opacity-50 ml-auto"
              >
                <PowerOff size={14} />
                <span>{terminating ? 'Terminating...' : 'Terminate Sandbox Session'}</span>
              </button>
            </div>
          </div>

          {/* Inline Warning Broadcast Form */}
          {showWarningBox && (
            <form onSubmit={handleSendWarning} className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-2.5">
              <label className="block text-xs font-bold text-amber-950">
                Broadcast Warning to {station.studentName || station.stationId}
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={warningText}
                  onChange={(e) => setWarningText(e.target.value)}
                  placeholder="e.g., Please keep focus inside the lab sandbox window."
                  className="flex-1 border border-amber-300 rounded-xl px-3 py-2 text-xs bg-white"
                />
                <button
                  type="submit"
                  disabled={sendingWarning || !warningText.trim()}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 text-white font-bold text-xs hover:bg-amber-700 disabled:opacity-50"
                >
                  <Send size={13} />
                  <span>{sendingWarning ? 'Sending...' : 'Send Warning'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Live Code Inspection Viewer */}
          {liveCodeData && (
            <div className="rounded-xl border border-slate-700 bg-slate-950 overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between text-xs text-slate-300">
                <span className="flex items-center gap-2 font-mono font-bold text-amber-300">
                  <BookOpen size={13} />
                  {liveCodeData.problemTitle || station.currentProblemTitle} ({String(liveCodeData.language || station.language).toUpperCase()})
                </span>
                <span className="text-[11px] text-slate-400">
                  Source: {liveCodeData.source}
                </span>
              </div>
              <pre className="p-4 text-xs font-mono text-emerald-300 overflow-x-auto max-h-60 whitespace-pre-wrap">
                {liveCodeData.code}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ActiveStationModal;
