import React, { useEffect, useState } from 'react';
import {
  ClipboardList,
  ChevronRight,
  Plus,
  Calendar,
  FileText,
  Users,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { codeArenaApi } from '../services/codeArenaApi';
import { ClassAssignment, CourseNote, CourseOption } from '../types/codearena.types';

export const CourseAssignmentsView: React.FC = () => {
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [notes, setNotes] = useState<CourseNote[]>([]);
  const [assignments, setAssignments] = useState<ClassAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Form state
  const [courseId, setCourseId] = useState('');
  const [noteId, setNoteId] = useState('');
  const [unitTopic, setUnitTopic] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueAt, setDueAt] = useState(() => new Date(Date.now() + 7 * 86400 * 1000).toISOString().slice(0, 16));
  const [maxMarks, setMaxMarks] = useState(50);
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [cList, nList, aList] = await Promise.all([
        codeArenaApi.smartCourses(),
        codeArenaApi.courseNotes(),
        codeArenaApi.classAssignments(),
      ]);
      const cArr = Array.isArray(cList) ? cList : [];
      setCourses(cArr);
      setNotes(Array.isArray(nList) ? nList : []);
      setAssignments(Array.isArray(aList) ? aList : []);
      if (cArr.length > 0 && !courseId) {
        setCourseId(cArr[0].id);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load class assignments.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const courseNotes = notes.filter((n) => n.course_id === courseId);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    if (!courseId || !title.trim()) {
      setError('Subject and Assignment Title are required.');
      return;
    }

    const linkedNote = notes.find((n) => n.id === noteId);
    setSaving(true);
    try {
      const created = await codeArenaApi.createClassAssignment({
        course_id: courseId,
        note_id: noteId || null,
        unit_topic: unitTopic.trim() || linkedNote?.unit_topic || 'Classroom Assessment',
        title: title.trim(),
        description: description.trim(),
        due_at: dueAt ? new Date(dueAt).toISOString() : undefined,
        max_marks: Number(maxMarks) || 50,
      });
      setAssignments((prev) => [created, ...prev]);
      setSuccessMsg(`Scheduled "${created.title}" — synced with Student Free Practice / Classroom Assignments.`);
      setTitle('');
      setDescription('');
      setUnitTopic('');
      setNoteId('');
    } catch (err: any) {
      setError(err?.message || 'Failed to schedule assignment.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-cu-border pb-5">
        <div>
          <nav aria-label="Breadcrumb" className="flex items-center flex-wrap gap-1.5 text-xs font-semibold text-slate-500 mb-2">
            <span className="text-cu-navy font-bold">LMS Portal</span>
            <ChevronRight size={13} className="text-slate-400" />
            <span className="text-cu-navy font-bold">Course</span>
            <ChevronRight size={13} className="text-slate-400" />
            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-900 border border-amber-500/30 font-bold">
              Assignments
            </span>
          </nav>
          <h2 className="text-2xl font-bold text-cu-navy flex items-center gap-2">
            <ClipboardList size={24} className="text-amber-600" />
            <span>Class Assessments &amp; Lab Assignments</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Create, schedule, and track regular Class Assessments linked to Course Notes — automatically synced with Student Practice Workspace.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700 flex items-center gap-2">
          <AlertCircle size={15} />
          <span>{error}</span>
        </div>
      )}
      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 size={15} />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleCreate} className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4 h-fit">
          <h3 className="font-serif font-bold text-base text-cu-navy flex items-center gap-2 border-b border-slate-100 pb-3">
            <Plus size={17} className="text-amber-600" />
            <span>Schedule Class Assessment</span>
          </h3>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Subject *</label>
            <select
              value={courseId}
              onChange={(e) => {
                setCourseId(e.target.value);
                setNoteId('');
              }}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold bg-slate-50"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code}: {c.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Linked Notes Unit (Optional)</label>
            <select
              value={noteId}
              onChange={(e) => {
                setNoteId(e.target.value);
                const found = courseNotes.find((n) => n.id === e.target.value);
                if (found && !unitTopic) setUnitTopic(found.unit_topic);
              }}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold bg-slate-50"
            >
              <option value="">-- Select Course Note --</option>
              {courseNotes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.title} ({n.category})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Assignment Title *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Week 4 Recursion Practice Lab"
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Due Date</label>
              <input
                type="datetime-local"
                value={dueAt}
                onChange={(e) => setDueAt(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Max Marks</label>
              <input
                type="number"
                min={5}
                value={maxMarks}
                onChange={(e) => setMaxMarks(Number(e.target.value) || 50)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Instructions &amp; Scope</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Outline tasks aligned with the linked Course Notes..."
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 px-4 rounded-xl bg-[#0F172A] text-amber-300 font-bold text-xs hover:bg-[#1e293b] transition disabled:opacity-50"
          >
            {saving ? 'Scheduling Assignment...' : 'Create & Sync Class Assignment'}
          </button>
        </form>

        <div className="lg:col-span-7 space-y-3">
          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500 bg-white rounded-2xl border border-slate-200">
              Loading class assignments...
            </div>
          ) : (
            assignments.map((a) => (
              <div key={a.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#0F172A] text-amber-300 text-[10px] font-mono font-bold">
                      {a.subject_code}
                    </span>
                    {a.unit_topic && (
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">
                        {a.unit_topic}
                      </span>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                    <Users size={11} />
                    {a.submissions_count} Submission{a.submissions_count === 1 ? '' : 's'}
                  </span>
                </div>

                <h4 className="font-serif font-bold text-base text-cu-navy">{a.title}</h4>
                {a.description && <p className="text-xs text-slate-600">{a.description}</p>}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Calendar size={12} className="text-amber-600" />
                    Due: {new Date(a.due_at).toLocaleString()}
                  </span>
                  {a.note_title && (
                    <span className="inline-flex items-center gap-1 text-cu-navy font-semibold">
                      <FileText size={12} />
                      Notes: {a.note_title}
                    </span>
                  )}
                  <span className="font-mono font-bold text-cu-navy">{a.max_marks} Marks</span>
                </div>
              </div>
            ))
          )}
          {!loading && assignments.length === 0 && (
            <div className="p-8 text-center text-xs text-slate-400 bg-white rounded-2xl border border-dashed border-slate-300">
              No class assignments scheduled yet.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default CourseAssignmentsView;
