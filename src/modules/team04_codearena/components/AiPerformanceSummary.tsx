import React from 'react';
import { Sparkles, RotateCcw, AlertTriangle, CheckCircle2, Clock, Code2, Layers, Bug } from 'lucide-react';

export interface PracticeSessionMetrics {
  subjectCode: string;
  topic: string;
  totalRuns: number;
  logicCorrections: number;
  codeReusabilityScore: number; // 0-100
  syntaxErrors: number;
  runtimeErrors: number;
  logicErrors: number;
  avgBugFixSeconds: number;
  totalBugFixSeconds: number;
  passedRuns: number;
  sessionSeconds: number;
}

interface AiPerformanceSummaryProps {
  metrics: PracticeSessionMetrics;
  onStartNewSession: () => void;
}

export const AiPerformanceSummary: React.FC<AiPerformanceSummaryProps> = ({
  metrics,
  onStartNewSession,
}) => {
  const totalErrors = metrics.syntaxErrors + metrics.runtimeErrors + metrics.logicErrors;

  // Normalize 4 metrics to 0..100 for Radar & Bar Chart visualization
  const logicCorrectionScore = Math.min(100, Math.max(35, 100 - Math.max(0, metrics.logicCorrections - 2) * 8));
  const reusabilityScore = Math.min(100, Math.max(15, metrics.codeReusabilityScore));
  const errorResilienceScore = Math.min(100, Math.max(20, 100 - totalErrors * 14));
  const bugFixSpeedScore =
    metrics.avgBugFixSeconds <= 0
      ? 92
      : Math.min(100, Math.max(20, Math.round(100 - Math.min(80, metrics.avgBugFixSeconds * 0.6))));

  const axes = [
    { label: 'Logic Correction', score: logicCorrectionScore, detail: `${metrics.logicCorrections} revisions` },
    { label: 'Code Reusability', score: reusabilityScore, detail: `${reusabilityScore}% modularity` },
    { label: 'Error Resilience', score: errorResilienceScore, detail: `${totalErrors} errors` },
    { label: 'Bug Fix Speed', score: bugFixSpeedScore, detail: `${metrics.avgBugFixSeconds}s avg` },
  ];

  // 4-axis SVG Radar Chart coordinates (center 120,120, max radius 82)
  const cx = 120;
  const cy = 120;
  const maxR = 82;
  const radarPoints = axes.map((a, idx) => {
    const angle = (-Math.PI / 2) + (idx * Math.PI) / 2;
    const r = (a.score / 100) * maxR;
    return {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
      lx: cx + (maxR + 18) * Math.cos(angle),
      ly: cy + (maxR + 18) * Math.sin(angle),
      label: a.label,
      score: a.score,
    };
  });
  const polygonPoints = radarPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  // Generate personalized AI improvement feedback
  const improvements: string[] = [];
  if (metrics.avgBugFixSeconds > 45 || metrics.logicErrors > 1) {
    improvements.push(
      `High bug-fixing time (${metrics.avgBugFixSeconds}s avg) or edge-case logic misses (${metrics.logicErrors} logical errors); dry-run boundary conditions and empty/single-element inputs before executing.`
    );
  }
  if (metrics.codeReusabilityScore < 70) {
    improvements.push(
      `Code Reusability is ${metrics.codeReusabilityScore}%; extract repeated loop or I/O parsing logic into small, well-named helper functions to improve DRY adherence.`
    );
  }
  if (metrics.syntaxErrors > 0) {
    improvements.push(
      `Encountered ${metrics.syntaxErrors} syntax error(s); verify indentation, delimiters, and variable scopes before running sandbox tests.`
    );
  }
  if (metrics.logicCorrections >= 4) {
    improvements.push(
      `Made ${metrics.logicCorrections} iterative logic revisions; outline time complexity and pseudocode steps first to reduce trial-and-error runs.`
    );
  }
  if (improvements.length === 0) {
    improvements.push(
      `Strong problem-solving flow on ${metrics.topic}! Try raising difficulty to HARD or optimizing memory footprint for larger input constraints.`
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-[#08172c] to-[#0f294d] rounded-2xl p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-400/30">
            <Sparkles size={20} />
          </div>
          <div>
            <h3 className="font-serif font-bold text-lg">AI Practice Session Performance Report</h3>
            <p className="text-xs text-slate-300">
              {metrics.subjectCode} · Topic: {metrics.topic} · {metrics.totalRuns} Sandbox Runs
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onStartNewSession}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 text-[#0a1e3b] font-bold text-xs hover:bg-amber-400 transition self-start sm:self-auto"
        >
          <RotateCcw size={14} />
          <span>Start New Practice Session</span>
        </button>
      </div>

      {/* 4 Tracked Parameter Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-1">
          <div className="text-xs font-semibold text-slate-500 flex items-center justify-between">
            <span>Logic Revisions</span>
            <Code2 size={15} className="text-sky-600" />
          </div>
          <div className="font-mono font-bold text-2xl text-cu-navy">{metrics.logicCorrections}</div>
          <div className="text-[11px] text-slate-500">Logic corrections across runs</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-1">
          <div className="text-xs font-semibold text-slate-500 flex items-center justify-between">
            <span>Code Reusability</span>
            <Layers size={15} className="text-purple-600" />
          </div>
          <div className="font-mono font-bold text-2xl text-purple-700">{metrics.codeReusabilityScore}%</div>
          <div className="text-[11px] text-slate-500">Modularity &amp; DRY adherence score</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-1">
          <div className="text-xs font-semibold text-slate-500 flex items-center justify-between">
            <span>Errors Tracked</span>
            <Bug size={15} className="text-red-500" />
          </div>
          <div className="font-mono font-bold text-2xl text-red-600">{totalErrors}</div>
          <div className="text-[11px] text-slate-500">
            Syntax: {metrics.syntaxErrors} · Runtime: {metrics.runtimeErrors} · Logic: {metrics.logicErrors}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-1">
          <div className="text-xs font-semibold text-slate-500 flex items-center justify-between">
            <span>Avg Bug Fix Time</span>
            <Clock size={15} className="text-amber-600" />
          </div>
          <div className="font-mono font-bold text-2xl text-amber-700">{metrics.avgBugFixSeconds}s</div>
          <div className="text-[11px] text-slate-500">
            Avg fix time ({metrics.totalBugFixSeconds}s total debugging)
          </div>
        </div>
      </div>

      {/* Visual Performance Chart + Improvement Zones */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Radar + Multi-Metric Bar Chart */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <h4 className="font-serif font-bold text-base text-cu-navy">
            4-Dimension Coding Telemetry Chart
          </h4>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            {/* SVG Radar Chart */}
            <div className="flex justify-center">
              <svg viewBox="0 0 240 240" className="w-56 h-56 overflow-visible">
                {[0.25, 0.5, 0.75, 1].map((ring) => {
                  const r = maxR * ring;
                  const ringPts = [0, 1, 2, 3]
                    .map((i) => {
                      const ang = -Math.PI / 2 + (i * Math.PI) / 2;
                      return `${(cx + r * Math.cos(ang)).toFixed(1)},${(cy + r * Math.sin(ang)).toFixed(1)}`;
                    })
                    .join(' ');
                  return (
                    <polygon
                      key={ring}
                      points={ringPts}
                      fill="none"
                      stroke="#e2e8f0"
                      strokeWidth="1"
                    />
                  );
                })}
                {[0, 1, 2, 3].map((i) => {
                  const ang = -Math.PI / 2 + (i * Math.PI) / 2;
                  return (
                    <line
                      key={i}
                      x1={cx}
                      y1={cy}
                      x2={cx + maxR * Math.cos(ang)}
                      y2={cy + maxR * Math.sin(ang)}
                      stroke="#cbd5e1"
                      strokeWidth="1"
                    />
                  );
                })}
                <polygon
                  points={polygonPoints}
                  fill="rgba(245, 158, 11, 0.25)"
                  stroke="#f59e0b"
                  strokeWidth="2.5"
                />
                {radarPoints.map((p) => (
                  <g key={p.label}>
                    <circle cx={p.x} cy={p.y} r="4" fill="#0a1e3b" stroke="#f59e0b" strokeWidth="2" />
                    <text
                      x={p.lx}
                      y={p.ly}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      className="fill-slate-700 text-[9px] font-bold"
                    >
                      {p.label.split(' ')[0]}
                    </text>
                  </g>
                ))}
              </svg>
            </div>

            {/* Multi-Metric Bar Breakdown */}
            <div className="space-y-3">
              {axes.map((a) => (
                <div key={a.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800">{a.label}</span>
                    <span className="font-mono font-bold text-cu-navy">
                      {a.score}% <span className="text-[10px] font-normal text-slate-500">({a.detail})</span>
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#0a1e3b] to-amber-500 transition-all duration-500"
                      style={{ width: `${a.score}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Improvement Zones & AI Feedback Card */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-amber-400/40 p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <AlertTriangle size={18} className="text-amber-600" />
            <h4 className="font-serif font-bold text-base text-cu-navy">
              Improvement Zones &amp; AI Feedback
            </h4>
          </div>

          <div className="space-y-2.5">
            {improvements.map((tip, idx) => (
              <div
                key={idx}
                className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 leading-relaxed flex items-start gap-2"
              >
                <CheckCircle2 size={14} className="text-amber-700 shrink-0 mt-0.5" />
                <span>{tip}</span>
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
            <span>Passing Runs: {metrics.passedRuns} / {metrics.totalRuns}</span>
            <span>Session Duration: {Math.floor(metrics.sessionSeconds / 60)}m {metrics.sessionSeconds % 60}s</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AiPerformanceSummary;
