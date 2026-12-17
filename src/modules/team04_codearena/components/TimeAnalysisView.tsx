import React, { useState, useEffect, useRef } from 'react';
import {
  Monitor, Clock, CheckCircle2, Filter, Download, Search,
  TrendingUp, Laptop, RefreshCw, Shield, ChevronRight, ChevronDown, UserCheck, Code2
} from 'lucide-react';
import { judgeService } from '../services/judgeService';
import { codeArenaApi, getCodeArenaWsUrl, normalizeStation } from '../services/codeArenaApi';
import { practiceLogsService } from '../services/practiceLogsService';
import { CurriculumSubject, PracticeModeSessionLog, StudentCodingStation } from '../types/codearena.types';
import { ActiveStationModal } from './ActiveStationModal';

const LANGUAGE_BADGE_MAP: Record<string, string> = {
  python: 'PYTHON 3.12',
  java: 'JAVA 21',
  c: 'C17',
  cpp: 'C++ 20',
  javascript: 'NODE.JS 20',
  html: 'HTML5',
  css: 'CSS3',
  sql: 'SQL / SQLITE',
  php: 'PHP 8.3',
  r: 'R',
};

const isActiveStationSession = (station: StudentCodingStation) =>
  (station.status === 'ACTIVE' || station.status === 'RUNNING') &&
  Boolean(station.studentUsn || station.studentName);

function formatActiveDuration(station: StudentCodingStation, nowMs: number): { durationText: string; startedText: string } {
  let elapsedSeconds = 0;
  let startDate: Date | null = null;
  if (station.startedAt) {
    const parsed = Date.parse(station.startedAt);
    if (Number.isFinite(parsed)) {
      startDate = new Date(parsed);
      elapsedSeconds = Math.max(0, Math.floor((nowMs - parsed) / 1000));
    }
  }
  if (!startDate) {
    const baseMins = Math.max(1, Number(station.activeMinutes || station.sessionMinutes || 1));
    elapsedSeconds = baseMins * 60;
    startDate = new Date(nowMs - elapsedSeconds * 1000);
  }
  const hrs = Math.floor(elapsedSeconds / 3600);
  const mins = Math.floor((elapsedSeconds % 3600) / 60);
  const secs = elapsedSeconds % 60;
  const durationText =
    hrs > 0 ? `Active for ${hrs}h ${mins}m ${secs}s` : `Active for ${mins}m ${secs}s`;
  const startedText = `Started ${startDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  return { durationText, startedText };
}

function formatLogDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s >= 3600) {
    return `${(s / 3600).toFixed(2)} hrs`;
  }
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  if (mins > 0) return `${mins}m ${rem}s`;
  return `${rem}s`;
}

function formatTotalKpiTime(totalSeconds: number): { value: string; unit: string } {
  const s = Math.max(0, Math.round(totalSeconds));
  if (s >= 3600) {
    return { value: (s / 3600).toFixed(1), unit: 'hours' };
  }
  const mins = Math.round(s / 60);
  return { value: String(mins), unit: mins === 1 ? 'min' : 'mins' };
}

export const TimeAnalysisView: React.FC = () => {
  const [subjects, setSubjects] = useState<CurriculumSubject[]>([]);
  const [stations, setStations] = useState<StudentCodingStation[]>([]);
  const [practiceLogs, setPracticeLogs] = useState<PracticeModeSessionLog[]>([]);
  const [selectedSubjectCode, setSelectedSubjectCode] = useState<string>('ALL');
  const [practiceModeFilter, setPracticeModeFilter] = useState<'ALL' | 'AI Practice' | 'Free Practice' | 'Exam'>('ALL');
  const [activeView, setActiveView] = useState<'stations' | 'timeTable'>('stations');
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [lastAlert, setLastAlert] = useState<string | null>(null);
  const [selectedStation, setSelectedStation] = useState<StudentCodingStation | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (filtersRef.current && !filtersRef.current.contains(e.target as Node)) {
        setFiltersOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const activeFiltersCount =
    (selectedSubjectCode !== 'ALL' ? 1 : 0) +
    (practiceModeFilter !== 'ALL' ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0);

  const resetFilters = () => {
    setSelectedSubjectCode('ALL');
    setPracticeModeFilter('ALL');
    setSearchQuery('');
  };

  const loadData = async () => {
    setRefreshing(true);
    try {
      const [subjs, telemetryData] = await Promise.all([
        judgeService.getSubjects(),
        codeArenaApi.getTelemetry().catch(async () => {
          const [activeRes, localLogs] = await Promise.all([
            codeArenaApi.activeSessions().catch(() => []),
            practiceLogsService.listAllLogs().catch(() => []),
          ]);
          return { activeSessions: activeRes, logs: localLogs };
        }),
      ]);
      setSubjects(subjs);
      setStations((telemetryData.activeSessions || []).filter(isActiveStationSession));
      setPracticeLogs(Array.isArray(telemetryData.logs) ? telemetryData.logs : []);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, []);

  useEffect(() => {
    loadData();
    const poll = window.setInterval(() => {
      if (!wsConnected) void loadData();
    }, 10_000);
    return () => window.clearInterval(poll);
  }, [selectedSubjectCode, wsConnected]);

  // Connect to Real-time WebSocket Telemetry Stream with polling fallback
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimeout: any = null;

    const connect = () => {
      try {
        const token =
          localStorage.getItem('codearena_access_token') ||
          localStorage.getItem('codearena_auth_token') ||
          localStorage.getItem('unisphere_access_token') ||
          '';
        const wsUrl = getCodeArenaWsUrl(`/ws/telemetry?role=faculty&token=${encodeURIComponent(token)}`);
        ws = new WebSocket(wsUrl);

        ws.onopen = () => {
          setWsConnected(true);
        };

        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            if (data.type === 'ACTIVE_SESSIONS_SNAPSHOT' && Array.isArray(data.payload?.sessions)) {
              setStations(data.payload.sessions.map(normalizeStation).filter(isActiveStationSession));
            } else if (data.type === 'FLEET_SNAPSHOT') {
              if (Array.isArray(data.activeSessions)) {
                setStations(data.activeSessions.map(normalizeStation).filter(isActiveStationSession));
              } else if (Array.isArray(data.stations)) {
                setStations(data.stations.map(normalizeStation).filter(isActiveStationSession));
              }
            } else if (data.type === 'STATION_HEARTBEAT' && data.station) {
              const updated = normalizeStation(data.station);
              const updatedKey = updated.sessionKey || updated.stationId;
              setStations((prev) => {
                const idx = prev.findIndex((s) => (s.sessionKey || s.stationId) === updatedKey);
                if (!isActiveStationSession(updated)) {
                  return idx >= 0 ? prev.filter((_, i) => i !== idx) : prev;
                }
                if (idx >= 0) {
                  const next = [...prev];
                  next[idx] = { ...next[idx], ...updated };
                  return next;
                }
                return [...prev, updated];
              });
            } else if (data.type === 'PRACTICE_LOG_UPDATED' && data.payload?.entry) {
              const incoming: PracticeModeSessionLog = data.payload.entry;
              setPracticeLogs((prev) => {
                const idx = prev.findIndex((item) => item.id === incoming.id);
                const next = idx >= 0 ? prev.map((item, i) => (i === idx ? incoming : item)) : [incoming, ...prev];
                return next.sort((a, b) => Date.parse(b.timestamp || '') - Date.parse(a.timestamp || ''));
              });
            } else if (data.type === 'PLAGIARISM_ALERT' && data.payload) {
              setLastAlert(
                `Automated Plagiarism Alert: Problem "${data.payload.problemTitle || data.payload.problemId}" flagged with ${data.payload.similarity}% similarity`
              );
            }
          } catch {}
        };

        ws.onclose = () => {
          setWsConnected(false);
          reconnectTimeout = setTimeout(connect, 4000);
        };

        ws.onerror = () => {
          setWsConnected(false);
          try { ws?.close(); } catch {}
        };
      } catch {
        setWsConnected(false);
        reconnectTimeout = setTimeout(connect, 4000);
      }
    };

    connect();

    return () => {
      clearTimeout(reconnectTimeout);
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
    };
  }, []);

  // Compute Top 4 KPI Statistics strictly from real logged student telemetry
  const totalLoggedSeconds = practiceLogs.reduce(
    (acc, l) => acc + Math.max(0, Number(l.activeSeconds ?? l.timeSpentSeconds ?? 0)),
    0
  );
  const totalTimeDisplay = formatTotalKpiTime(totalLoggedSeconds);

  const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const weeklyLogs = practiceLogs.filter((l) => {
    const t = Date.parse(l.timestamp || l.sessionStartedAt || '');
    return !Number.isFinite(t) || t >= sevenDaysAgoMs;
  });
  const weeklySeconds = weeklyLogs.reduce(
    (acc, l) => acc + Math.max(0, Number(l.activeSeconds ?? l.timeSpentSeconds ?? 0)),
    0
  );
  const uniqueWeeklyStudents = new Set(weeklyLogs.map((l) => l.studentUsn).filter(Boolean)).size;
  const avgWeeklyHoursNum = uniqueWeeklyStudents > 0 ? weeklySeconds / 3600 / uniqueWeeklyStudents : 0;
  const avgWeeklyHours = avgWeeklyHoursNum.toFixed(1);
  const meetsUgcBenchmark = avgWeeklyHoursNum >= 4.0;

  const activeStationsCount = stations.filter(isActiveStationSession).length;

  // Weighted accuracy: (totalPassedTests / totalEvaluatedTests) * 100 (excluding scratchpad runs with 0 test cases)
  let totalPassedTestsSum = 0;
  let totalEvaluatedTestsSum = 0;
  for (const log of practiceLogs) {
    const tCount = Number(log.totalTests || 0);
    const pCount = Number(log.passedTests || 0);
    if (tCount > 0) {
      totalEvaluatedTestsSum += tCount;
      totalPassedTestsSum += pCount;
    } else if (log.testPassRate !== null && log.testPassRate !== undefined) {
      totalEvaluatedTestsSum += 100;
      totalPassedTestsSum += Number(log.testPassRate);
    }
  }
  const hasEvaluatedAccuracy = totalEvaluatedTestsSum > 0;
  const avgAccuracy = hasEvaluatedAccuracy
    ? Math.round((totalPassedTestsSum / totalEvaluatedTestsSum) * 100)
    : 0;

  // Filtered active student sessions only (never show standby/inactive stations)
  const activeStudents = stations.filter(isActiveStationSession);
  const filteredStations = activeStudents.filter((s) => {
    const matchesSubject = selectedSubjectCode === 'ALL' || s.subjectCode === selectedSubjectCode;
    const station = s as any;
    const studentName = String(station.studentName ?? station.student_name ?? '').toLowerCase();
    const studentUsn = String(station.studentUsn ?? station.student_usn ?? '').toLowerCase();
    const stationId = String(station.stationId ?? station.id ?? '').toLowerCase();
    const langText = String(station.language ?? '').toLowerCase();
    const topicText = String(station.currentProblemTitle ?? '').toLowerCase();
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      !q ||
      studentName.includes(q) ||
      studentUsn.includes(q) ||
      stationId.includes(q) ||
      langText.includes(q) ||
      topicText.includes(q);
    return matchesSubject && matchesSearch;
  });

  const filteredPracticeLogs = practiceLogs.filter((log) => {
    const matchesSubject = selectedSubjectCode === 'ALL' || log.subjectCode === selectedSubjectCode;
    const matchesMode = practiceModeFilter === 'ALL' || log.practiceMode === practiceModeFilter;
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      !q ||
      String(log.studentName || '').toLowerCase().includes(q) ||
      String(log.studentUsn || '').toLowerCase().includes(q) ||
      String(log.topicOrProject || '').toLowerCase().includes(q) ||
      String(log.language || '').toLowerCase().includes(q) ||
      String(log.stationId || '').toLowerCase().includes(q) ||
      String(log.practiceMode || '').toLowerCase().includes(q);
    return matchesSubject && matchesMode && matchesSearch;
  });

  const handleExportCSV = () => {
    const headers = 'USN,Student Name,School,Subject Code,Practice Mode,Language,Topic / Project,Active Duration,Hours Spent,Active Typing %,Runs,Tests Passed,Test Pass Rate,Station,Status,Timestamp\n';
    const practiceCsvRows = filteredPracticeLogs.map((l) => {
      const activeSec = Number(l.activeSeconds ?? l.timeSpentSeconds ?? 0);
      const testInfo = l.totalTests && l.totalTests > 0 ? `${l.passedTests || 0}/${l.totalTests}` : '-';
      const passRateStr = l.testPassRate === null ? 'N/A' : `${l.testPassRate}%`;
      const hrsRounded = (activeSec / 3600).toFixed(2);
      const stLabel = l.stationId || (l.practiceMode === 'AI Practice' ? 'AI Studio' : l.practiceMode === 'Exam' ? 'Remote' : 'Free Sandbox');
      return `"${l.studentUsn}","${l.studentName}","${l.school}","${l.subjectCode}","${l.practiceMode}","${String(l.language).toUpperCase()}","${l.topicOrProject}","${formatLogDuration(activeSec)}",${hrsRounded},${l.activeTypingRatio}%,${l.runsCount},"${testInfo}","${passRateStr}","${stLabel}","${l.status}","${l.timestamp}"`;
    });
    const blob = new Blob([headers + practiceCsvRows.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Chanakya_Lab_Coding_Time_Telemetry_${selectedSubjectCode}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const getStatusBadge = (station: StudentCodingStation) => {
    if (!isActiveStationSession(station)) {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200">
          Completed / Offline
        </span>
      );
    }

    if (station.status === 'RUNNING') {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-50 text-sky-800 border border-sky-300">
          <RefreshCw size={10} className="animate-spin text-sky-600" />
          Executing Sandbox
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-300">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
        Active Coding
      </span>
    );
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-5 max-w-7xl mx-auto">
      {/* Persistent Breadcrumb & Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-cu-border pb-4">
        <div>
          <nav aria-label="Breadcrumb" className="flex items-center flex-wrap gap-1.5 text-xs font-semibold text-slate-500 mb-2">
            <span className="text-cu-navy font-bold">LMS Portal</span>
            <ChevronRight size={13} className="text-slate-400" />
            <span className="text-cu-navy font-bold">CodeArena Lab Station</span>
            <ChevronRight size={13} className="text-slate-400" />
            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-900 border border-amber-500/30 font-bold">
              Time Analysis
            </span>
          </nav>
          <h2 className="text-2xl font-bold text-cu-navy">
            Faculty Coding Stations &amp; Student Time Telemetry
          </h2>
          <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
            Real-time terminal station telemetry, active student coding hours, accuracy rates, and curriculum language sandboxes.
          </p>
        </div>
      </div>

      {lastAlert && (
        <div className="bg-red-50 border border-red-200 p-3.5 rounded-xl flex items-center justify-between gap-3 text-xs text-red-800 animate-pulse shadow-sm">
          <div className="flex items-center gap-2">
            <Shield size={16} className="text-red-600 shrink-0" />
            <span className="font-semibold">{lastAlert}</span>
          </div>
          <button type="button" onClick={() => setLastAlert(null)} className="text-red-500 hover:text-red-700 font-bold px-2 py-0.5 rounded">
            Dismiss
          </button>
        </div>
      )}

      {/* TOP KPI CARDS: Real-time Student Coding Time & Station Telemetry */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-amber-900/15 shadow-sm space-y-1">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Total Coding Time Logged</span>
            <Clock size={16} className="text-amber-600" />
          </div>
          <div className="font-serif font-bold text-2xl text-slate-900">
            {totalTimeDisplay.value} <span className="text-xs font-normal text-slate-500">{totalTimeDisplay.unit}</span>
          </div>
          <div className="text-[11px] text-emerald-700 font-bold flex items-center gap-1">
            <TrendingUp size={12} />
            <span>{practiceLogs.length > 0 ? `${practiceLogs.length} live student session${practiceLogs.length === 1 ? '' : 's'} logged` : 'Awaiting student sessions'}</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-amber-900/15 shadow-sm space-y-1">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Avg Weekly Time / Student</span>
            <Laptop size={16} className="text-purple-600" />
          </div>
          <div className="font-serif font-bold text-2xl text-slate-900">
            {avgWeeklyHours} <span className="text-xs font-normal text-slate-500">hrs / week</span>
          </div>
          <div className={`text-[11px] font-bold ${meetsUgcBenchmark ? 'text-emerald-700' : 'text-amber-700'}`}>
            {meetsUgcBenchmark ? 'Target met (≥ 4.0 hrs UGC benchmark)' : 'Below 4.0 hrs UGC target'}
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-amber-900/15 shadow-sm space-y-1">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Active Student Sessions</span>
            <UserCheck size={16} className="text-sky-600" />
          </div>
          <div className="font-serif font-bold text-2xl text-slate-900">
            {activeStationsCount} <span className="text-xs font-normal text-slate-500">Online Now</span>
          </div>
          <div className="text-[11px] text-sky-700 font-bold">
            Live Practice &amp; Assessment sandboxes
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-amber-900/15 shadow-sm space-y-1">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Avg Test Suite Accuracy</span>
            <CheckCircle2 size={16} className="text-emerald-600" />
          </div>
          <div className="font-serif font-bold text-2xl text-slate-900">
            {hasEvaluatedAccuracy ? `${avgAccuracy}%` : '—'} <span className="text-xs font-normal text-slate-500">{hasEvaluatedAccuracy ? 'pass rate' : ''}</span>
          </div>
          <div className="text-[11px] text-slate-500">
            {hasEvaluatedAccuracy ? `${totalPassedTestsSum} / ${totalEvaluatedTestsSum} evaluated test cases` : 'No evaluated test runs yet'}
          </div>
        </div>
      </div>

      {/* Compact Single-Line Toolbar: Tabs, Collapsible Filters Dropdown & Export */}
      <div className="bg-white px-4 py-3 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex bg-slate-100 p-1 rounded-xl text-xs font-bold shrink-0">
          <button
            type="button"
            onClick={() => setActiveView('stations')}
            className={`px-3 py-1.5 rounded-lg transition ${
              activeView === 'stations' ? 'bg-white text-cu-navy shadow-sm' : 'text-slate-600 hover:text-cu-navy'
            }`}
          >
            Active Students ({filteredStations.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveView('timeTable')}
            className={`px-3 py-1.5 rounded-lg transition ${
              activeView === 'timeTable' ? 'bg-white text-cu-navy shadow-sm' : 'text-slate-600 hover:text-cu-navy'
            }`}
          >
            Time Spent Logs
          </button>
        </div>

        <div className="flex items-center gap-2.5 ml-auto">
          <div className="relative" ref={filtersRef}>
            <button
              type="button"
              onClick={() => setFiltersOpen((prev) => !prev)}
              aria-expanded={filtersOpen}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition ${
                filtersOpen || activeFiltersCount > 0
                  ? 'bg-amber-50 text-amber-950 border-amber-400 shadow-sm'
                  : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <Filter size={13} className="text-amber-600 shrink-0" />
              <span>
                Filters{activeFiltersCount > 0 ? ` (${activeFiltersCount})` : ''}
              </span>
              <ChevronDown
                size={13}
                className={`text-slate-500 transition-transform ${filtersOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {filtersOpen && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-2xl border border-slate-200 p-4 z-40 space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Subject &amp; Language
                  </label>
                  <select
                    value={selectedSubjectCode}
                    onChange={(e) => setSelectedSubjectCode(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 text-xs font-semibold text-slate-800 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-amber-400"
                  >
                    <option value="ALL">All Enrolled Programming Subjects</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.code}>
                        {s.code}: {s.name} ({s.primaryLanguage.toUpperCase()})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Practice / Exam Mode
                  </label>
                  <div
                    className="grid grid-cols-2 sm:grid-cols-4 gap-1 bg-slate-100 p-1 rounded-xl text-[11px] font-bold"
                    role="group"
                    aria-label="Filter by Practice Mode"
                  >
                    {(['ALL', 'AI Practice', 'Free Practice', 'Exam'] as const).map((modeOpt) => (
                      <button
                        key={modeOpt}
                        type="button"
                        onClick={() => setPracticeModeFilter(modeOpt)}
                        className={`px-2 py-1.5 rounded-lg transition text-center ${
                          practiceModeFilter === modeOpt
                            ? 'bg-[#0a1e3b] text-amber-300 shadow-sm'
                            : 'text-slate-600 hover:text-cu-navy'
                        }`}
                      >
                        {modeOpt === 'ALL' ? 'All Modes' : modeOpt}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Search
                  </label>
                  <div className="relative">
                    <Search size={13} className="absolute left-3 top-2.5 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search USN, student, or station..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-300 text-xs rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-400"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={resetFilters}
                    disabled={activeFiltersCount === 0}
                    className="text-xs font-semibold text-slate-500 hover:text-amber-700 disabled:opacity-40 disabled:pointer-events-none transition"
                  >
                    Reset Filters
                  </button>
                  <button
                    type="button"
                    onClick={() => setFiltersOpen(false)}
                    className="px-3.5 py-1.5 rounded-xl bg-[#0a1e3b] text-amber-300 text-xs font-bold hover:brightness-110 transition"
                  >
                    Apply / Done
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 text-amber-900 border border-amber-500/30 text-xs font-bold hover:bg-amber-500/25 transition shrink-0"
            title="Download CSV report of student coding time"
          >
            <Download size={13} />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* VIEW 1: ACTIVE STUDENTS ONLY */}
      {activeView === 'stations' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span className="font-bold text-slate-800">
              Showing Active Student Sessions ({filteredStations.length} Online)
            </span>
            <span className="text-[11px] text-slate-500">
              Click any active student card to inspect live session telemetry &amp; faculty controls
            </span>
          </div>

          {filteredStations.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3 shadow-sm">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400">
                <Monitor size={22} />
              </div>
              <div className="space-y-1">
                <h3 className="font-serif font-bold text-base text-slate-900">
                  No students are actively coding right now
                </h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Active students will appear here automatically as soon as they launch a Practice or Exam session in CodeArena.
                </p>
              </div>
              <button
                type="button"
                onClick={loadData}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0a1e3b] text-amber-300 text-xs font-bold hover:bg-[#112d57] transition disabled:opacity-50"
              >
                <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
                <span>Refresh Live Telemetry</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredStations.map((station) => {
                const { durationText, startedText } = formatActiveDuration(station, nowMs);
                const langKey = String(station.language || 'python').toLowerCase();
                const langBadge = LANGUAGE_BADGE_MAP[langKey] || langKey.toUpperCase();
                const modeLabel =
                  station.sessionMode === 'PRACTICE'
                    ? 'Practice'
                    : station.stationId === 'Remote'
                    ? 'Remote'
                    : station.stationId;

                return (
                  <div
                    key={station.sessionKey || station.stationId}
                    onClick={() => setSelectedStation(station)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedStation(station);
                      }
                    }}
                    title={`Click to inspect live session for ${station.studentName || station.studentUsn}`}
                    className="bg-white rounded-2xl border border-sky-200 hover:border-amber-500 hover:shadow-md cursor-pointer ring-1 ring-sky-100/70 p-4 shadow-sm transition space-y-3"
                  >
                    {/* 1 & 2. Student Name, Reg No (USN) & Status */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-slate-900 truncate">
                          {station.studentName || 'Active Student'}
                        </div>
                        <div className="text-xs font-mono font-semibold text-slate-500 mt-0.5">
                          {station.studentUsn || '—'}
                        </div>
                      </div>
                      {getStatusBadge(station)}
                    </div>

                    {/* 3. Active Duration + Session Start Time */}
                    <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-mono font-bold text-emerald-900">
                        <Clock size={13} className="text-emerald-600 shrink-0" />
                        <span>{durationText}</span>
                      </span>
                      <span className="text-[10px] font-medium text-emerald-700 shrink-0">
                        {startedText}
                      </span>
                    </div>

                    {/* 4. Practicing Language Badge, Problem/Topic & Station/Mode Tag */}
                    <div className="pt-2 border-t border-slate-100 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#0a1e3b] text-amber-300 font-mono font-bold text-[10px]">
                          <Code2 size={11} />
                          <span>{langBadge}</span>
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 font-mono font-bold text-[10px]">
                          <Monitor size={10} />
                          <span>{modeLabel}</span>
                        </span>
                      </div>
                      <div
                        className="font-semibold text-slate-700 text-[11px] truncate"
                        title={station.currentProblemTitle || 'Active Coding Session'}
                      >
                        {station.subjectCode ? `${station.subjectCode} · ` : ''}
                        {station.currentProblemTitle || 'Active Coding Session'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: COMPREHENSIVE STUDENT TIME SPENT CODING LOGS */}
      {activeView === 'timeTable' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-serif font-bold text-slate-900 text-sm">
                Student Coding Time Logs &amp; Activity Ledger
              </h3>
              <p className="text-xs text-slate-500">
                Real-time telemetry across Student AI Practice Mode, Free Practice Mode, and Exam / Lab Assessments.
              </p>
            </div>
            <span className="text-xs font-mono font-bold bg-amber-50 text-amber-900 px-2.5 py-1 rounded-xl border border-amber-200">
              {filteredPracticeLogs.length} Logged Session{filteredPracticeLogs.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Student USN &amp; Name</th>
                  <th className="px-4 py-3">Mode, Language &amp; Subject</th>
                  <th className="px-4 py-3">Time Spent Coding</th>
                  <th className="px-4 py-3">Weekly / Hours</th>
                  <th className="px-4 py-3">Active Typing Ratio</th>
                  <th className="px-4 py-3">Runs &amp; Test Pass Rate</th>
                  <th className="px-4 py-3">Station / Source</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {filteredPracticeLogs.map((log) => {
                  const langKey = String(log.language || 'python').toLowerCase();
                  const langBadge = LANGUAGE_BADGE_MAP[langKey] || langKey.toUpperCase();
                  const activeSec = Math.max(0, Number(log.activeSeconds ?? log.timeSpentSeconds ?? 0));
                  const hrsVal = (activeSec / 3600).toFixed(2);
                  const ratioPct = Math.min(100, Math.max(0, Math.round(Number(log.activeTypingRatio ?? 100))));
                  const isAiMode = log.practiceMode === 'AI Practice';
                  const isExamMode = log.practiceMode === 'Exam';
                  const stationLabel =
                    log.stationId || (isAiMode ? 'AI Studio' : isExamMode ? 'Remote' : 'Free Sandbox');
                  const testSummary =
                    log.totalTests && log.totalTests > 0
                      ? `${log.passedTests ?? 0}/${log.totalTests} Passed (${log.testPassRate ?? 0}%)`
                      : log.testPassRate === null
                      ? 'N/A (Scratchpad)'
                      : `${log.testPassRate}% Tests Passed`;

                  return (
                    <tr key={log.id} className="hover:bg-amber-50/30 transition bg-white">
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        <div>{log.studentName}</div>
                        <div className="text-[10px] text-slate-400 font-mono">{log.studentUsn}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              isExamMode
                                ? 'bg-amber-50 text-amber-900 border-amber-300'
                                : isAiMode
                                ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                : 'bg-teal-50 text-teal-800 border-teal-200'
                            }`}
                          >
                            {log.practiceMode}
                          </span>
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#0a1e3b] text-amber-300 font-mono font-bold text-[10px]">
                            {langBadge}
                          </span>
                          <span className="font-bold text-cu-navy text-[11px]">{log.subjectCode}</span>
                        </div>
                        <div className="text-[11px] font-semibold text-slate-700 truncate max-w-[230px]" title={log.topicOrProject}>
                          {log.topicOrProject}
                        </div>
                        <div className="text-[10px] text-slate-400">{log.school}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono font-bold text-slate-900 text-sm">
                          {formatLogDuration(activeSec)}
                        </span>
                        <div className="text-[10px] text-slate-400">
                          {new Date(log.timestamp).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono font-bold text-purple-700">
                          {activeSec >= 3600 ? `${hrsVal} hrs` : formatLogDuration(activeSec)}
                        </span>
                        <div className="text-[10px] text-slate-400">Logged Duration</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="w-16 bg-slate-100 h-2 rounded-full overflow-hidden">
                            <div
                              className="bg-emerald-500 h-full rounded-full"
                              style={{ width: `${ratioPct}%` }}
                            />
                          </div>
                          <span className="font-mono font-bold text-[11px] text-slate-800">
                            {ratioPct}%
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400">Active vs. Idle</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-800">{log.runsCount} runs</div>
                        <div className={`text-[10px] font-semibold ${log.testPassRate === null ? 'text-slate-500' : 'text-emerald-700'}`}>
                          {testSummary}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-slate-700">
                        {stationLabel}
                      </td>
                      <td className="px-4 py-3">
                        {log.status === 'In Progress' ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-300">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                            In Progress
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                            Completed
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filteredPracticeLogs.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-xs text-slate-500">
                      No real student telemetry sessions logged yet. Start an AI Practice, Free Practice, or Exam session in the Student Portal to see live logs here.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Active System Details Modal / Pop-up */}
      <ActiveStationModal
        station={selectedStation}
        onClose={() => setSelectedStation(null)}
        onSessionTerminated={loadData}
      />
    </div>
  );
};

export default TimeAnalysisView;
