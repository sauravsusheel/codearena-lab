import React from 'react';
import { Award, CheckCircle2, XCircle, Monitor, User, Hash, Clock, Code2, Sparkles, ArrowDown } from 'lucide-react';

export interface MarksheetRecord {
  grade_id: string;
  id?: string;
  attempt_id: string;
  assessment_id: string;
  assessment_title: string;
  course_code: string;
  course_title: string;
  course_language?: string;
  student_name: string;
  reg_no: string;
  system_no: string;
  total_marks: number;
  passed_cases: number;
  total_cases: number;
  quality_score: number;
  auto_logic_marks: number;
  auto_quality_marks: number;
  auto_total_marks: number;
  faculty_override_marks?: number | null;
  final_marks: number;
  grade_letter?: string;
  pass_status?: string;
  submitted_at?: string;
  updated_at?: string;
  re_eval_requested?: number | boolean;
  student_dispute_note?: string | null;
  faculty_override_reason?: string | null;
}

interface MarksheetPanelProps {
  marksheets: MarksheetRecord[];
  selectedGradeId: string;
  onSelectGradeId: (gradeId: string) => void;
  onRequestRevaluationClick?: (gradeId: string) => void;
}

function computeGradeMeta(finalMarks: number, totalMarks: number) {
  const pct = totalMarks > 0 ? (finalMarks / totalMarks) * 100 : 0;
  const letter =
    pct >= 90 ? 'A+' : pct >= 80 ? 'A' : pct >= 70 ? 'B+' : pct >= 60 ? 'B' : pct >= 50 ? 'C' : pct >= 40 ? 'D' : 'F';
  const passed = pct >= 40;
  return { letter, passed, pct: Math.round(pct) };
}

export const MarksheetPanel: React.FC<MarksheetPanelProps> = ({
  marksheets,
  selectedGradeId,
  onSelectGradeId,
  onRequestRevaluationClick,
}) => {
  if (marksheets.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center shadow-sm">
        <Award size={42} className="mx-auto text-slate-300 mb-3" />
        <h3 className="font-serif font-bold text-lg text-cu-navy">No Marksheet Generated Yet</h3>
        <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
          Enroll in an available assessment and click <strong>Submit &amp; Run</strong> to trigger automated gVisor test-suite evaluation and generate your official marksheet.
        </p>
      </div>
    );
  }

  const active =
    marksheets.find((m) => (m.grade_id || m.id) === selectedGradeId) || marksheets[0];
  const activeId = active.grade_id || active.id || '';
  const totalMarks = Number(active.total_marks || 100);
  const finalMarks = Number(active.final_marks ?? 0);
  const computed = computeGradeMeta(finalMarks, totalMarks);
  const gradeLetter = active.grade_letter || computed.letter;
  const isPass = active.pass_status ? active.pass_status === 'PASS' : computed.passed;
  const qualityScore = Number(
    active.quality_score ||
      (totalMarks > 0 ? Math.round((Number(active.auto_quality_marks || 0) / (totalMarks * 0.3)) * 100) : 0)
  );
  const timestamp = active.submitted_at || active.updated_at || new Date().toISOString();

  return (
    <div className="bg-white rounded-2xl border border-amber-500/25 shadow-sm overflow-hidden">
      {/* Banner Header */}
      <div className="bg-gradient-to-r from-[#08172c] to-[#0f294d] px-5 py-4 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-400/30">
            <Award size={20} />
          </div>
          <div>
            <h3 className="font-serif font-bold text-lg">Official CodeArena Evaluation Marksheet</h3>
            <p className="text-xs text-slate-300">
              Automated gVisor Sandbox Test-Suite &amp; Code Quality Assessment Report
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {marksheets.length > 1 && (
            <select
              value={activeId}
              onChange={(e) => onSelectGradeId(e.target.value)}
              className="bg-[#16284F] text-white border border-amber-400/35 rounded-xl px-3 py-1.5 text-xs font-semibold"
            >
              {marksheets.map((m) => {
                const gid = m.grade_id || m.id || '';
                return (
                  <option key={gid} value={gid}>
                    {m.course_code} · {m.assessment_title}
                  </option>
                );
              })}
            </select>
          )}
          <span
            className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-extrabold ${
              isPass
                ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                : 'bg-red-500/20 text-red-200 border border-red-400/40'
            }`}
          >
            {isPass ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
            Grade {gradeLetter} · {isPass ? 'PASS' : 'FAIL'}
          </span>
        </div>
      </div>

      {/* Student & Assessment Metadata */}
      <div className="p-5 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-slate-500 flex items-center gap-1.5 text-[11px] font-semibold">
              <User size={12} className="text-cu-navy" />
              <span>Student Name</span>
            </div>
            <div className="font-bold text-slate-900 mt-1">{active.student_name}</div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-slate-500 flex items-center gap-1.5 text-[11px] font-semibold">
              <Hash size={12} className="text-cu-navy" />
              <span>Registration No (USN)</span>
            </div>
            <div className="font-mono font-bold text-slate-900 mt-1">{active.reg_no || '—'}</div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-slate-500 flex items-center gap-1.5 text-[11px] font-semibold">
              <Monitor size={12} className="text-cu-navy" />
              <span>Lab System No</span>
            </div>
            <div className="font-mono font-bold text-cu-navy mt-1">{active.system_no || 'Cloud Sandbox'}</div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-slate-500 flex items-center gap-1.5 text-[11px] font-semibold">
              <Clock size={12} className="text-cu-navy" />
              <span>Evaluated Timestamp</span>
            </div>
            <div className="font-mono text-[11px] font-semibold text-slate-800 mt-1">
              {new Date(timestamp).toLocaleString()}
            </div>
          </div>
        </div>

        {/* Subject & Assessment Banner */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#0a1e3b] text-amber-300 text-[11px] font-bold">
                {active.course_code}
              </span>
              <span className="text-xs font-semibold text-slate-600">{active.course_title}</span>
            </div>
            <div className="font-serif font-bold text-base text-cu-navy mt-1">
              {active.assessment_title}
            </div>
          </div>

          {active.faculty_override_marks !== null && active.faculty_override_marks !== undefined && (
            <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold self-start sm:self-auto">
              Faculty Revaluation Applied
            </span>
          )}
        </div>

        {/* Marks & Metrics Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-1">
            <div className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
              <Code2 size={14} className="text-sky-600" />
              <span>Test Cases Passed</span>
            </div>
            <div className="font-mono font-bold text-2xl text-slate-900">
              {active.passed_cases ?? 0} <span className="text-sm text-slate-500">/ {active.total_cases ?? 0}</span>
            </div>
            <div className="text-[11px] text-slate-500">
              Logic Marks: <span className="font-mono font-bold text-slate-800">{Number(active.auto_logic_marks || 0).toFixed(2)}</span>
            </div>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-1">
            <div className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
              <Sparkles size={14} className="text-purple-600" />
              <span>Code Quality Score</span>
            </div>
            <div className="font-mono font-bold text-2xl text-purple-700">
              {Math.min(100, Math.max(0, qualityScore))}%
            </div>
            <div className="text-[11px] text-slate-500">
              Quality Marks: <span className="font-mono font-bold text-slate-800">{Number(active.auto_quality_marks || 0).toFixed(2)}</span>
            </div>
          </div>

          <div className="p-4 rounded-xl border border-amber-400/50 bg-gradient-to-br from-amber-50 to-white space-y-1">
            <div className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
              <Award size={14} className="text-amber-600" />
              <span>Total Marks Awarded</span>
            </div>
            <div className="font-mono font-bold text-2xl text-cu-navy">
              {finalMarks.toFixed(2)} <span className="text-sm text-slate-500">/ {totalMarks}</span>
            </div>
            <div className="text-[11px] font-bold text-emerald-700">
              Status: {gradeLetter} ({isPass ? 'PASS' : 'FAIL'})
            </div>
          </div>
        </div>

        {/* Action link to Revaluation below */}
        {onRequestRevaluationClick && (
          <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
            <span className="text-slate-500">
              Need edge-case logic review or partial marks clarification?
            </span>
            <button
              type="button"
              onClick={() => onRequestRevaluationClick(activeId)}
              className="inline-flex items-center gap-1.5 font-bold text-cu-navy hover:text-amber-700 transition"
            >
              <span>Request Revaluation Below</span>
              <ArrowDown size={13} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default MarksheetPanel;
