import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  ChevronRight,
  Cpu,
  Edit3,
  Layers,
  Plus,
  CheckCircle2,
  Trash2,
  X,
  Calendar,
  Target,
  AlertCircle,
} from 'lucide-react';
import { codeArenaApi } from '../services/codeArenaApi';
import { CourseOption, CourseSyllabus, CourseSyllabusUnit } from '../types/codearena.types';

export const CourseSubjectsView: React.FC = () => {
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [syllabi, setSyllabi] = useState<CourseSyllabus[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Edit / Add Syllabus Outline Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [draftOverview, setDraftOverview] = useState('');
  const [draftRuntime, setDraftRuntime] = useState('python');
  const [draftUnits, setDraftUnits] = useState<CourseSyllabusUnit[]>([]);
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [courseList, syllabusList] = await Promise.all([
        codeArenaApi.smartCourses(),
        codeArenaApi.courseSyllabi(),
      ]);
      const cArr = Array.isArray(courseList) ? courseList : [];
      const sArr = Array.isArray(syllabusList) ? syllabusList : [];
      setCourses(cArr);
      setSyllabi(sArr);
      if (cArr.length > 0 && !selectedCourseId) {
        setSelectedCourseId(cArr[0].id);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load subjects & syllabus outlines.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const activeCourse = courses.find((c) => c.id === selectedCourseId) || courses[0];
  const activeSyllabus = syllabi.find((s) => s.course_id === activeCourse?.id);

  const openEditModal = () => {
    if (!activeCourse) return;
    setDraftOverview(activeSyllabus?.overview || '');
    setDraftRuntime(activeSyllabus?.linked_runtime || activeCourse.language || 'python');
    const units = activeSyllabus?.modules?.length
      ? activeSyllabus.modules.map((m) => ({
          ...m,
          topics: [...(m.topics || [])],
          learningOutcomes: [...(m.learningOutcomes || [])],
        }))
      : [
          {
            unitNumber: 1,
            unitTitle: 'Unit 1: Core Concepts',
            topics: ['Asymptotic complexity', 'Core data structures'],
            learningOutcomes: ['Implement clean problem-solving patterns'],
            weeklyLabSchedule: 'Weeks 1–3 · CodeArena Sandbox Lab',
          },
        ];
    setDraftUnits(units);
    setModalOpen(true);
  };

  const handleSaveSyllabus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCourse) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await codeArenaApi.updateCourseSyllabus(activeCourse.id, {
        overview: draftOverview,
        linked_runtime: draftRuntime,
        modules: draftUnits.map((u, idx) => ({
          ...u,
          unitNumber: idx + 1,
        })),
      });
      setSyllabi((prev) => {
        const exists = prev.some((s) => s.course_id === updated.course_id);
        return exists
          ? prev.map((s) => (s.course_id === updated.course_id ? updated : s))
          : [...prev, updated];
      });
      setModalOpen(false);
    } catch (err: any) {
      setError(err?.message || 'Failed to save syllabus outline.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-cu-border pb-5">
        <div>
          <nav aria-label="Breadcrumb" className="flex items-center flex-wrap gap-1.5 text-xs font-semibold text-slate-500 mb-2">
            <span className="text-cu-navy font-bold">LMS Portal</span>
            <ChevronRight size={13} className="text-slate-400" />
            <span className="text-cu-navy font-bold">Course</span>
            <ChevronRight size={13} className="text-slate-400" />
            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-900 border border-amber-500/30 font-bold">
              Subjects
            </span>
          </nav>
          <h2 className="text-2xl font-bold text-cu-navy flex items-center gap-2">
            <BookOpen size={24} className="text-amber-600" />
            <span>Subjects &amp; Structured Syllabus Outlines</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Inspect unit-wise syllabus modules, learning outcomes, weekly lab schedules, and linked execution runtimes.
          </p>
        </div>

        {activeCourse && (
          <button
            type="button"
            onClick={openEditModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F172A] text-amber-300 font-bold text-xs shadow-sm hover:bg-[#1e293b] transition self-start"
          >
            <Edit3 size={14} />
            <span>Edit / Add Syllabus Outline</span>
          </button>
        )}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700 flex items-center gap-2">
          <AlertCircle size={15} />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="p-10 text-center text-xs text-slate-500 bg-white rounded-2xl border border-slate-200">
          Loading subjects &amp; syllabus outlines...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Enrolled Subjects Column */}
          <div className="lg:col-span-4 space-y-3">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 px-1">
              Enrolled Courses ({courses.length})
            </h3>
            {courses.map((c) => {
              const isSelected = c.id === activeCourse?.id;
              const syl = syllabi.find((s) => s.course_id === c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCourseId(c.id)}
                  className={`w-full text-left p-4 rounded-2xl border transition-all ${
                    isSelected
                      ? 'bg-[#0F172A] text-white border-amber-400 shadow-lg shadow-amber-500/10'
                      : 'bg-white text-slate-800 border-slate-200 hover:border-amber-400/60 hover:bg-amber-50/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold ${
                        isSelected ? 'bg-amber-500 text-[#0F172A]' : 'bg-slate-100 text-cu-navy'
                      }`}
                    >
                      {c.code}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
                        isSelected ? 'bg-white/10 text-amber-200' : 'bg-sky-50 text-sky-800 border border-sky-200'
                      }`}
                    >
                      <Cpu size={11} />
                      {String(syl?.linked_runtime || c.language || 'python').toUpperCase()}
                    </span>
                  </div>
                  <div className="font-serif font-bold text-sm">{c.title}</div>
                  <div className={`text-[11px] mt-1 ${isSelected ? 'text-slate-300' : 'text-slate-500'}`}>
                    {syl?.modules?.length || 0} Syllabus Unit{(syl?.modules?.length || 0) === 1 ? '' : 's'} · {c.semester || 'Active Term'}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Syllabus Modules Detail Column */}
          <div className="lg:col-span-8 space-y-4">
            {activeCourse ? (
              <>
                <div className="rounded-2xl border border-amber-400/35 bg-gradient-to-r from-[#0F172A] to-[#1e293b] text-white p-5 shadow-md space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-500 text-[#0F172A] text-xs font-extrabold">
                      {activeCourse.code} · {activeSyllabus?.modules?.length || 0} Modules
                    </span>
                    <span className="text-xs font-mono text-amber-200 bg-white/10 px-3 py-1 rounded-full">
                      Linked Sandbox Runtime: {String(activeSyllabus?.linked_runtime || activeCourse.language || 'python').toUpperCase()}
                    </span>
                  </div>
                  <h3 className="font-serif font-bold text-xl">{activeCourse.title}</h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {activeSyllabus?.overview || 'Click "Edit / Add Syllabus Outline" to document learning outcomes and unit schedules.'}
                  </p>
                </div>

                <div className="space-y-3">
                  {(activeSyllabus?.modules || []).map((mod) => (
                    <div
                      key={mod.unitNumber}
                      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3 hover:border-amber-300 transition"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                        <div className="flex items-center gap-2.5">
                          <span className="w-7 h-7 rounded-lg bg-[#0F172A] text-amber-300 font-mono font-bold text-xs flex items-center justify-center">
                            U{mod.unitNumber}
                          </span>
                          <h4 className="font-serif font-bold text-sm text-cu-navy">{mod.unitTitle}</h4>
                        </div>
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-full">
                          <Calendar size={12} />
                          {mod.weeklyLabSchedule}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                        <div>
                          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 flex items-center gap-1">
                            <Layers size={12} className="text-cu-navy" />
                            <span>Unit Topics</span>
                          </div>
                          <ul className="space-y-1">
                            {(mod.topics || []).map((t, idx) => (
                              <li key={idx} className="flex items-start gap-1.5 text-slate-700">
                                <span className="text-amber-500 font-bold">•</span>
                                <span>{t}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div>
                          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 flex items-center gap-1">
                            <Target size={12} className="text-emerald-600" />
                            <span>Learning Outcomes</span>
                          </div>
                          <ul className="space-y-1">
                            {(mod.learningOutcomes || []).map((o, idx) => (
                              <li key={idx} className="flex items-start gap-1.5 text-slate-700">
                                <CheckCircle2 size={13} className="text-emerald-600 shrink-0 mt-0.5" />
                                <span>{o}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>
                  ))}
                  {(!activeSyllabus?.modules || activeSyllabus.modules.length === 0) && (
                    <div className="p-8 text-center text-xs text-slate-400 bg-white rounded-2xl border border-dashed border-slate-300">
                      No syllabus units defined yet. Click &ldquo;Edit / Add Syllabus Outline&rdquo; above to add units.
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* Edit / Add Syllabus Outline Modal */}
      {modalOpen && activeCourse && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setModalOpen(false)}>
          <div className="bg-white rounded-2xl border border-amber-400/40 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="bg-[#0F172A] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <h3 className="font-serif font-bold text-base">
                  Edit / Add Syllabus Outline · {activeCourse.code}
                </h3>
                <p className="text-xs text-slate-300">{activeCourse.title}</p>
              </div>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveSyllabus} className="p-5 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">Course Overview</label>
                  <textarea
                    rows={2}
                    value={draftOverview}
                    onChange={(e) => setDraftOverview(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Linked Runtime</label>
                  <select
                    value={draftRuntime}
                    onChange={(e) => setDraftRuntime(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono bg-slate-50"
                  >
                    <option value="python">Python 3.12</option>
                    <option value="java">Java 21</option>
                    <option value="cpp">C++ 20</option>
                    <option value="c">C 17</option>
                    <option value="javascript">Node.js</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Syllabus Units ({draftUnits.length})
                </h4>
                <button
                  type="button"
                  onClick={() =>
                    setDraftUnits((prev) => [
                      ...prev,
                      {
                        unitNumber: prev.length + 1,
                        unitTitle: `Unit ${prev.length + 1}: New Topic`,
                        topics: ['Topic 1'],
                        learningOutcomes: ['Outcome 1'],
                        weeklyLabSchedule: `Weeks ${prev.length * 3 + 1}–${prev.length * 3 + 3}`,
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500/15 text-amber-900 border border-amber-500/30 text-xs font-bold hover:bg-amber-500/25"
                >
                  <Plus size={13} />
                  <span>Add Unit</span>
                </button>
              </div>

              <div className="space-y-3">
                {draftUnits.map((unit, idx) => (
                  <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={unit.unitTitle}
                        onChange={(e) =>
                          setDraftUnits((prev) =>
                            prev.map((u, i) => (i === idx ? { ...u, unitTitle: e.target.value } : u))
                          )
                        }
                        placeholder="Unit Title"
                        className="flex-1 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold bg-white"
                      />
                      <input
                        type="text"
                        value={unit.weeklyLabSchedule}
                        onChange={(e) =>
                          setDraftUnits((prev) =>
                            prev.map((u, i) => (i === idx ? { ...u, weeklyLabSchedule: e.target.value } : u))
                          )
                        }
                        placeholder="Weekly Lab Schedule"
                        className="w-48 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                      />
                      {draftUnits.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setDraftUnits((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-red-500 hover:text-red-700 p-1"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-0.5">Topics (comma or line separated)</label>
                        <textarea
                          rows={2}
                          value={(unit.topics || []).join('\n')}
                          onChange={(e) =>
                            setDraftUnits((prev) =>
                              prev.map((u, i) =>
                                i === idx
                                  ? { ...u, topics: e.target.value.split(/\n|,/).map((s) => s.trim()).filter(Boolean) }
                                  : u
                              )
                            )
                          }
                          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-0.5">Learning Outcomes (comma or line separated)</label>
                        <textarea
                          rows={2}
                          value={(unit.learningOutcomes || []).join('\n')}
                          onChange={(e) =>
                            setDraftUnits((prev) =>
                              prev.map((u, i) =>
                                i === idx
                                  ? { ...u, learningOutcomes: e.target.value.split(/\n|,/).map((s) => s.trim()).filter(Boolean) }
                                  : u
                              )
                            )
                          }
                          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
                >
                  {saving ? 'Saving Syllabus...' : 'Save Syllabus Outline'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default CourseSubjectsView;
