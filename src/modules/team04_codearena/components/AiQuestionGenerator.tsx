import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  Send,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Code2,
  BookOpen,
  Layers,
  ShieldCheck,
} from 'lucide-react';
import { codeArenaApi } from '../services/codeArenaApi';
import { AssessmentTestCase, CodingAssessment, CourseNote, CourseOption } from '../types/codearena.types';

interface AiQuestionGeneratorProps {
  courses: CourseOption[];
  onPublished: (created: CodingAssessment) => Promise<void> | void;
}

const sanitizeQuestionText = (text: unknown): string =>
  String(text ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/`([^`]*)`/g, '$1')
    .trim();

interface GeneratedSetItem {
  set_index: number;
  title: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  problem_statement: string;
  input_output_format: string;
  constraints: string;
  starter_code: string;
  grounded_in: string[];
  test_cases: AssessmentTestCase[];
}

export const AiQuestionGenerator: React.FC<AiQuestionGeneratorProps> = ({ courses, onPublished }) => {
  const [courseId, setCourseId] = useState('');
  const [courseNotes, setCourseNotes] = useState<CourseNote[]>([]);
  const [selectedNoteIds, setSelectedNoteIds] = useState<string[]>([]);
  const [loadingNotes, setLoadingNotes] = useState(false);

  const [topic, setTopic] = useState('');
  const [difficulty, setDifficulty] = useState<'EASY' | 'MEDIUM' | 'HARD'>('MEDIUM');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [totalMarks, setTotalMarks] = useState(100);
  const [numTestCases, setNumTestCases] = useState(4);
  const [numSets, setNumSets] = useState(3);
  const [customPrompt, setCustomPrompt] = useState('');

  const [generating, setGenerating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [draft, setDraft] = useState<{
    course_id: string;
    course_code: string;
    course_title: string;
    course_language: string;
    duration_minutes: number;
    total_marks: number;
    grounded_in: string[];
    grounded_notes: Array<{ id: string; title: string; subject_code?: string; category?: string; unit_topic?: string }>;
    sets: GeneratedSetItem[];
  } | null>(null);
  const [activeSetIdx, setActiveSetIdx] = useState(0);

  useEffect(() => {
    if (courses.length > 0 && !courseId) {
      setCourseId(courses[0].id);
    }
  }, [courses, courseId]);

  useEffect(() => {
    if (!courseId) return;
    setLoadingNotes(true);
    codeArenaApi
      .courseNotes({ courseId })
      .then((rows) => {
        const list = Array.isArray(rows) ? rows : [];
        setCourseNotes(list);
        setSelectedNoteIds(list.length > 0 ? [list[0].id] : []);
        if (list.length > 0 && !topic) {
          setTopic(list[0].unit_topic || list[0].title);
        }
      })
      .catch(() => {
        setCourseNotes([]);
        setSelectedNoteIds([]);
      })
      .finally(() => setLoadingNotes(false));
  }, [courseId]);

  const selectedCourse = courses.find((c) => c.id === courseId) || courses[0];

  const toggleNoteSelection = (noteId: string) => {
    setSelectedNoteIds((prev) =>
      prev.includes(noteId) ? prev.filter((id) => id !== noteId) : [...prev, noteId]
    );
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse) {
      setFeedback({ type: 'error', text: 'No programming course available.' });
      return;
    }
    if (selectedNoteIds.length === 0) {
      setFeedback({
        type: 'error',
        text: 'Select at least one Course Reference Note from Course > Notes (strict notes-only grounding required).',
      });
      return;
    }

    setGenerating(true);
    setFeedback(null);
    try {
      const effectiveTopic =
        topic.trim() ||
        courseNotes.find((n) => n.id === selectedNoteIds[0])?.unit_topic ||
        selectedCourse.title;

      const res = await codeArenaApi.smartGenerateAssessmentAI({
        course_id: selectedCourse.id,
        note_ids: selectedNoteIds,
        require_notes: true,
        num_sets: Number(numSets) || 1,
        topic: effectiveTopic,
        difficulty,
        language: selectedCourse.language || 'python',
        total_marks: Number(totalMarks) || 100,
        duration_minutes: Number(durationMinutes) || 60,
        num_test_cases: Number(numTestCases) || 4,
        custom_prompt: customPrompt.trim(),
      });

      const groundedIn: string[] = Array.isArray(res.grounded_in) && res.grounded_in.length
        ? res.grounded_in
        : courseNotes.filter((n) => selectedNoteIds.includes(n.id)).map((n) => n.title);

      const rawSets = Array.isArray(res.sets) && res.sets.length > 0
        ? res.sets
        : [{ set_index: 1, question: res.draft }];

      const normalizedSets: GeneratedSetItem[] = rawSets.map((s: any, idx: number) => {
        const q = s.question || s;
        return {
          set_index: Number(s.set_index || idx + 1),
          title: String(q.title || `Set ${idx + 1}: ${effectiveTopic}`),
          difficulty,
          problem_statement: sanitizeQuestionText(q.problem_statement || ''),
          input_output_format: sanitizeQuestionText(q.input_output_format || ''),
          constraints: sanitizeQuestionText(q.constraints || ''),
          starter_code: String(q.starter_code || ''),
          grounded_in: Array.isArray(q.grounded_in) && q.grounded_in.length ? q.grounded_in : groundedIn,
          test_cases: Array.isArray(q.test_cases)
            ? q.test_cases.map((tc: any, tcIdx: number) => ({
                input_data: String(tc.input_data ?? tc.input ?? ''),
                expected_output: String(tc.expected_output ?? ''),
                is_hidden: tc.is_hidden !== undefined ? Boolean(tc.is_hidden) : tcIdx >= 2,
                marks_weight: Number(tc.marks_weight || 1),
              }))
            : [],
        };
      });

      setActiveSetIdx(0);
      setDraft({
        course_id: selectedCourse.id,
        course_code: selectedCourse.code,
        course_title: selectedCourse.title,
        course_language: selectedCourse.language || 'python',
        duration_minutes: Number(durationMinutes) || 60,
        total_marks: Number(totalMarks) || 100,
        grounded_in: groundedIn,
        grounded_notes: Array.isArray(res.grounded_notes) ? res.grounded_notes : [],
        sets: normalizedSets,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to generate AI coding problem.' });
    } finally {
      setGenerating(false);
    }
  };

  const activeSet = draft?.sets[activeSetIdx] || draft?.sets[0] || null;

  const updateActiveSet = (patch: Partial<GeneratedSetItem>) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            sets: prev.sets.map((s, idx) => (idx === activeSetIdx ? { ...s, ...patch } : s)),
          }
        : null
    );
  };

  const handlePublish = async () => {
    if (!draft || draft.sets.length === 0) return;
    for (const s of draft.sets) {
      if (!s.title.trim() || !s.problem_statement.trim()) {
        setFeedback({ type: 'error', text: `Set ${s.set_index}: Title and problem statement cannot be empty.` });
        return;
      }
      if (s.test_cases.length === 0 || s.test_cases.some((tc) => !tc.expected_output.trim())) {
        setFeedback({ type: 'error', text: `Set ${s.set_index}: Include at least one test case with expected output.` });
        return;
      }
    }

    const firstSet = draft.sets[0];
    setPublishing(true);
    setFeedback(null);
    try {
      const created = await codeArenaApi.smartCreateAssessment({
        course_id: draft.course_id,
        title: firstSet.title.trim(),
        assessment_type: 'LAB_TEST',
        creation_mode: 'AI_TOPIC',
        topic_tags: topic.trim() || draft.grounded_in.join(', '),
        difficulty: firstSet.difficulty,
        problem_statement: firstSet.problem_statement,
        input_output_format: firstSet.input_output_format,
        constraints: firstSet.constraints,
        starter_code: firstSet.starter_code,
        total_marks: Number(draft.total_marks) || 100,
        logic_weight_pct: 70,
        quality_weight_pct: 30,
        duration_minutes: Number(draft.duration_minutes) || 60,
        strict_tab_lock: true,
        is_published: true,
        test_cases: firstSet.test_cases,
        total_sets: draft.sets.length,
        grounded_notes: draft.grounded_notes,
        question_sets: draft.sets.map((s) => ({
          set_index: s.set_index,
          questions: [
            {
              id: `set_${s.set_index}_q1`,
              set_index: s.set_index,
              title: s.title,
              difficulty: s.difficulty,
              marks: Number(draft.total_marks) || 100,
              problem_statement: s.problem_statement,
              input_output_format: s.input_output_format,
              constraints: s.constraints,
              starter_code: s.starter_code,
              grounded_in: s.grounded_in,
              test_cases: s.test_cases,
            },
          ],
        })),
      });

      setFeedback({
        type: 'success',
        text: `Published ${draft.sets.length} station-mapped Question Set(s) for ${draft.course_code} grounded in: ${draft.grounded_in.join(', ')}!`,
      });
      setDraft(null);
      await onPublished(created);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to publish assessment.' });
    } finally {
      setPublishing(false);
    }
  };

  const updateDraftTestCase = (idx: number, patch: Partial<AssessmentTestCase>) => {
    if (!activeSet) return;
    updateActiveSet({
      test_cases: activeSet.test_cases.map((tc, i) => (i === idx ? { ...tc, ...patch } : tc)),
    });
  };

  return (
    <div className="space-y-6">
      {/* Generator Input Controls */}
      <form onSubmit={handleGenerate} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-serif font-bold text-lg text-cu-navy flex items-center gap-2">
              <Sparkles size={18} className="text-amber-600" />
              AI Topic-Wise Question Generator
            </h3>
            <p className="text-xs text-slate-500">
              Generate a curriculum-aligned problem statement, starter code, and sample + hidden test cases, then publish directly to Students.
            </p>
          </div>
          {selectedCourse && (
            <span className="px-3 py-1 rounded-full bg-[#0a1e3b] text-amber-300 text-xs font-mono font-bold self-start">
              Runtime: {String(selectedCourse.language || 'python').toUpperCase()}
            </span>
          )}
        </div>

        {feedback && (
          <div
            className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {feedback.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Subject Selection *</label>
            <select
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold bg-slate-50"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code}: {c.title} ({String(c.language || 'python').toUpperCase()})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Topic / Concept *</label>
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g., Dynamic Programming, Trees & Graphs, Recursion"
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Difficulty Level</label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as 'EASY' | 'MEDIUM' | 'HARD')}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold bg-slate-50"
            >
              <option value="EASY">Easy</option>
              <option value="MEDIUM">Medium</option>
              <option value="HARD">Hard</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Duration (mins)</label>
            <input
              type="number"
              min={10}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value) || 60)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Total Marks</label>
            <input
              type="number"
              min={10}
              value={totalMarks}
              onChange={(e) => setTotalMarks(Number(e.target.value) || 100)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Test Cases Count</label>
            <input
              type="number"
              min={2}
              max={8}
              value={numTestCases}
              onChange={(e) => setNumTestCases(Number(e.target.value) || 4)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Number of Unique Question Sets *</label>
            <select
              value={numSets}
              onChange={(e) => setNumSets(Number(e.target.value) || 1)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold bg-slate-50"
            >
              <option value={1}>1 Set (Shared)</option>
              <option value={2}>2 Unique Sets (PC-01 / PC-02 alternating)</option>
              <option value={3}>3 Unique Sets (PC-01 / PC-02 / PC-03)</option>
              <option value={4}>4 Unique Sets (Anti-Copy Lab Rotation)</option>
              <option value={5}>5 Unique Sets</option>
            </select>
          </div>
        </div>

        {/* Strict Course Notes Reference Multi-Select */}
        <div className="rounded-xl border border-amber-300/60 bg-amber-50/40 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-bold text-cu-navy flex items-center gap-1.5">
              <BookOpen size={14} className="text-amber-600" />
              <span>Select Course &amp; Reference Notes (Required · Strictly Grounded) *</span>
            </label>
            <span className="text-[11px] font-mono font-bold text-amber-900">
              {selectedNoteIds.length} Selected
            </span>
          </div>
          {loadingNotes ? (
            <div className="text-xs text-slate-500 py-2">Loading indexed notes from Course &gt; Notes...</div>
          ) : courseNotes.length === 0 ? (
            <div className="text-xs text-red-600 font-semibold py-2">
              No notes indexed for {selectedCourse?.code}. Upload notes in LMS Portal &gt; Course &gt; Notes first.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {courseNotes.map((note) => {
                const checked = selectedNoteIds.includes(note.id);
                return (
                  <label
                    key={note.id}
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition ${
                      checked
                        ? 'bg-[#0F172A] text-white border-amber-400 shadow-sm'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-amber-300'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleNoteSelection(note.id)}
                      className="mt-0.5 accent-amber-500"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-bold truncate">{note.title}</div>
                      <div className={`text-[10px] ${checked ? 'text-amber-300' : 'text-slate-500'}`}>
                        {note.category} · {note.unit_topic}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            Prompt / Custom Constraints (Optional)
          </label>
          <textarea
            rows={2}
            value={customPrompt}
            onChange={(e) => setCustomPrompt(e.target.value)}
            placeholder="e.g., Focus on O(N) space optimization and negative integer edge cases..."
            className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
          />
        </div>

        <button
          type="submit"
          disabled={generating}
          className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#08172c] to-[#0f294d] text-amber-300 font-bold text-xs hover:from-[#0f294d] hover:to-[#163a6b] transition flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <Sparkles size={15} />
          <span>{generating ? 'Generating Notes-Grounded Sets...' : 'Generate Syllabus-Grounded Sets'}</span>
        </button>
      </form>

      {/* Editable Multi-Set AI Generated Preview Card */}
      {draft && activeSet && (
        <div className="bg-white rounded-2xl border-2 border-amber-400/60 p-5 shadow-md space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-bold">
                  <Code2 size={12} />
                  Editable AI Preview · {draft.course_code} ({draft.course_language.toUpperCase()})
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 text-[11px] font-bold">
                  <ShieldCheck size={12} />
                  Grounded in: {activeSet.grounded_in.join(', ')}
                </span>
              </div>
              <h4 className="font-serif font-bold text-base text-cu-navy">
                Review &amp; Customize {draft.sets.length} Station-Mapped Set{draft.sets.length > 1 ? 's' : ''} Before Publishing
              </h4>
            </div>
            <button
              type="button"
              onClick={handlePublish}
              disabled={publishing}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition disabled:opacity-50"
            >
              <Send size={14} />
              <span>{publishing ? 'Publishing...' : `Publish ${draft.sets.length} Set(s) to Assessments`}</span>
            </button>
          </div>

          {draft.sets.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 bg-slate-100 p-1.5 rounded-xl">
              {draft.sets.map((s, idx) => (
                <button
                  key={s.set_index}
                  type="button"
                  onClick={() => setActiveSetIdx(idx)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                    idx === activeSetIdx
                      ? 'bg-[#0F172A] text-amber-300 shadow-sm'
                      : 'bg-white text-slate-600 hover:text-cu-navy'
                  }`}
                >
                  <Layers size={12} />
                  <span>Set {s.set_index} (PC-{String(s.set_index).padStart(2, '0')}...)</span>
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Set {activeSet.set_index} Assessment Title *
              </label>
              <input
                type="text"
                value={activeSet.title}
                onChange={(e) => updateActiveSet({ title: e.target.value })}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Duration (m)</label>
                <input
                  type="number"
                  value={draft.duration_minutes}
                  onChange={(e) => setDraft({ ...draft, duration_minutes: Number(e.target.value) || 60 })}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Marks</label>
                <input
                  type="number"
                  value={draft.total_marks}
                  onChange={(e) => setDraft({ ...draft, total_marks: Number(e.target.value) || 100 })}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Problem Statement *</label>
            <textarea
              rows={6}
              value={activeSet.problem_statement}
              onChange={(e) => updateActiveSet({ problem_statement: e.target.value })}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Input / Output Format</label>
              <textarea
                rows={3}
                value={activeSet.input_output_format}
                onChange={(e) => updateActiveSet({ input_output_format: e.target.value })}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Constraints</label>
              <textarea
                rows={3}
                value={activeSet.constraints}
                onChange={(e) => updateActiveSet({ constraints: e.target.value })}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Starter Code Template ({draft.course_language.toUpperCase()})
            </label>
            <textarea
              rows={5}
              value={activeSet.starter_code}
              onChange={(e) => updateActiveSet({ starter_code: e.target.value })}
              spellCheck={false}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono bg-slate-950 text-emerald-300"
            />
          </div>

          {/* Sample & Hidden Test Cases */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h5 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Sample &amp; Hidden Test Cases ({activeSet.test_cases.length})
              </h5>
              <button
                type="button"
                onClick={() =>
                  updateActiveSet({
                    test_cases: [
                      ...activeSet.test_cases,
                      { input_data: '', expected_output: '', is_hidden: true, marks_weight: 1 },
                    ],
                  })
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500/15 text-amber-900 border border-amber-500/30 text-xs font-bold hover:bg-amber-500/25"
              >
                <Plus size={13} />
                <span>Add Test Case</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {activeSet.test_cases.map((tc, idx) => (
                <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-700">
                      Test Case #{idx + 1} · {tc.is_hidden ? 'Hidden Evaluation' : 'Sample (Visible)'}
                    </span>
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={tc.is_hidden}
                          onChange={(e) => updateDraftTestCase(idx, { is_hidden: e.target.checked })}
                        />
                        {tc.is_hidden ? <EyeOff size={12} /> : <Eye size={12} />}
                        <span>Hidden</span>
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={tc.marks_weight}
                        onChange={(e) => updateDraftTestCase(idx, { marks_weight: Number(e.target.value) || 1 })}
                        className="w-14 border border-slate-300 rounded px-1.5 py-0.5 text-[11px] font-mono bg-white"
                        title="Weightage"
                      />
                      {activeSet.test_cases.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            updateActiveSet({
                              test_cases: activeSet.test_cases.filter((_, i) => i !== idx),
                            })
                          }
                          className="text-red-500 hover:text-red-700"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <textarea
                      rows={2}
                      placeholder="stdin"
                      value={tc.input_data}
                      onChange={(e) => updateDraftTestCase(idx, { input_data: e.target.value })}
                      className="w-full border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-mono bg-white"
                    />
                    <textarea
                      rows={2}
                      placeholder="expected_stdout"
                      value={tc.expected_output}
                      onChange={(e) => updateDraftTestCase(idx, { expected_output: e.target.value })}
                      className="w-full border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-mono bg-white"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AiQuestionGenerator;
