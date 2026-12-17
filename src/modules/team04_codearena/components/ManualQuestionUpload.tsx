import React, { useEffect, useState } from 'react';
import {
  Plus,
  Trash2,
  Eye,
  EyeOff,
  Upload,
  CheckCircle2,
  AlertCircle,
  BookOpen,
  FileText,
  Sparkles,
  Send,
} from 'lucide-react';
import { codeArenaApi } from '../services/codeArenaApi';
import {
  AssessmentTestCase,
  CodingAssessment,
  CourseOption,
  ExtractedQuestionCard,
} from '../types/codearena.types';
import { extractDocumentText } from '../utils/documentParser';

interface ManualQuestionUploadProps {
  courses: CourseOption[];
  assessments: CodingAssessment[];
  initialCourseId?: string;
  onPublished: (created: CodingAssessment) => Promise<void> | void;
}

const STARTER_TEMPLATES: Record<string, string> = {
  python: `import sys\n\ndef solve():\n    data = sys.stdin.read().split()\n    if not data:\n        return\n    # Write your Python solution here\n\nif __name__ == "__main__":\n    solve()\n`,
  java: `import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        // Write your Java solution here\n    }\n}\n`,
  c: `#include <stdio.h>\n\nint main() {\n    // Write your C17 solution here\n    return 0;\n}\n`,
  cpp: `#include <iostream>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    // Write your C++ 20 solution here\n    return 0;\n}\n`,
  javascript: `const fs = require('fs');\nconst input = fs.readFileSync(0, 'utf8').trim();\n\nfunction solve() {\n  // Write your Node.js solution here\n}\n\nsolve();\n`,
};

export const ManualQuestionUpload: React.FC<ManualQuestionUploadProps> = ({
  courses,
  assessments,
  initialCourseId,
  onPublished,
}) => {
  const [courseId, setCourseId] = useState(initialCourseId || '');
  const [title, setTitle] = useState('');
  const [difficulty, setDifficulty] = useState<'EASY' | 'MEDIUM' | 'HARD'>('MEDIUM');
  const [topicTags, setTopicTags] = useState('Algorithms');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [totalMarks, setTotalMarks] = useState(100);
  const [problemStatement, setProblemStatement] = useState('');
  const [constraints, setConstraints] = useState('Time Limit: 2000ms · Memory Limit: 256MB');
  const [starterCode, setStarterCode] = useState('');
  const [testCases, setTestCases] = useState<AssessmentTestCase[]>([
    { input_data: '', expected_output: '', is_hidden: false, marks_weight: 1 },
  ]);
  const [publishing, setPublishing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // AI PDF / DOCX Question Extractor state
  const [extractingDoc, setExtractingDoc] = useState(false);
  const [extractedFileName, setExtractedFileName] = useState('');
  const [docNumSets, setDocNumSets] = useState(3);
  const [docDurationMinutes, setDocDurationMinutes] = useState(60);
  const [extractedCards, setExtractedCards] = useState<ExtractedQuestionCard[]>([]);
  const [publishingExtracted, setPublishingExtracted] = useState(false);

  useEffect(() => {
    if (initialCourseId) {
      setCourseId(initialCourseId);
    } else if (courses.length > 0 && !courseId) {
      setCourseId(courses[0].id);
    }
  }, [courses, initialCourseId, courseId]);

  const selectedCourse = courses.find((c) => c.id === courseId) || courses[0];

  useEffect(() => {
    if (!selectedCourse) return;
    const langKey = String(selectedCourse.language || 'python').toLowerCase();
    const isEmptyOrDefault =
      !starterCode.trim() || Object.values(STARTER_TEMPLATES).some((tpl) => tpl.trim() === starterCode.trim());
    if (isEmptyOrDefault && STARTER_TEMPLATES[langKey]) {
      setStarterCode(STARTER_TEMPLATES[langKey]);
    }
  }, [selectedCourse?.id, selectedCourse?.language]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!selectedCourse || !title.trim() || !problemStatement.trim()) {
      setFeedback({ type: 'error', text: 'Subject, Assessment Title, and Problem Description are required.' });
      return;
    }
    if (testCases.length === 0 || testCases.some((tc) => !tc.expected_output.trim())) {
      setFeedback({ type: 'error', text: 'Add at least one test case with an expected output.' });
      return;
    }

    const combinedStatement = constraints.trim()
      ? `${problemStatement.trim()}\n\n### Constraints\n${constraints.trim()}`
      : problemStatement.trim();

    setPublishing(true);
    try {
      const created = await codeArenaApi.smartCreateAssessment({
        course_id: selectedCourse.id,
        title: title.trim(),
        assessment_type: 'LAB_TEST',
        creation_mode: 'MANUAL',
        topic_tags: topicTags.trim(),
        difficulty,
        problem_statement: combinedStatement,
        constraints: constraints.trim(),
        starter_code: starterCode,
        total_marks: Number(totalMarks) || 100,
        logic_weight_pct: 70,
        quality_weight_pct: 30,
        duration_minutes: Number(durationMinutes) || 60,
        strict_tab_lock: true,
        is_published: true,
        test_cases: testCases,
      });

      setFeedback({
        type: 'success',
        text: `Assessment "${title.trim()}" published to Student Portal (${selectedCourse.code})!`,
      });
      setTitle('');
      setProblemStatement('');
      setStarterCode('');
      setTestCases([{ input_data: '', expected_output: '', is_hidden: false, marks_weight: 1 }]);
      await onPublished(created);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to publish manual assessment.' });
    } finally {
      setPublishing(false);
    }
  };

  const updateTestCase = (idx: number, patch: Partial<AssessmentTestCase>) => {
    setTestCases((prev) => prev.map((tc, i) => (i === idx ? { ...tc, ...patch } : tc)));
  };

  const handleDocumentExtractUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedCourse) return;
    setFeedback(null);
    setExtractingDoc(true);
    try {
      const parsed = await extractDocumentText(file, false);
      setExtractedFileName(parsed.fileName);
      if (!parsed.extractedText) {
        setFeedback({ type: 'error', text: 'Uploaded document has no readable text.' });
        return;
      }
      const res = await codeArenaApi.extractQuestionDocument({
        course_id: selectedCourse.id,
        file_name: parsed.fileName,
        extracted_text: parsed.extractedText,
        num_sets: docNumSets,
        default_marks: 50,
      });
      const cards: ExtractedQuestionCard[] = Array.isArray(res.questions) ? res.questions : [];
      setExtractedCards(cards);
      setFeedback({
        type: 'success',
        text: `AI extracted ${cards.length} structured question card(s) from "${parsed.fileName}". Review, tweak marks/sets, and publish!`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to parse question document.' });
    } finally {
      setExtractingDoc(false);
    }
  };

  const updateExtractedCard = (cardIdx: number, patch: Partial<ExtractedQuestionCard>) => {
    setExtractedCards((prev) => prev.map((c, i) => (i === cardIdx ? { ...c, ...patch } : c)));
  };

  const handlePublishExtractedSets = async () => {
    if (!selectedCourse || extractedCards.length === 0) return;
    setPublishingExtracted(true);
    setFeedback(null);
    try {
      const groupedBySet = new Map<number, ExtractedQuestionCard[]>();
      for (const card of extractedCards) {
        const setNum = Math.max(1, Number(card.set_index || 1));
        if (!groupedBySet.has(setNum)) groupedBySet.set(setNum, []);
        groupedBySet.get(setNum)!.push(card);
      }

      const sortedSetNums = [...groupedBySet.keys()].sort((a, b) => a - b);
      const questionSets = sortedSetNums.map((setNum, idx) => ({
        set_index: idx + 1,
        questions: groupedBySet.get(setNum)!,
      }));

      const primary = questionSets[0]?.questions[0] || extractedCards[0];
      const totalMarksSum = questionSets[0]?.questions.reduce((acc, q) => acc + Number(q.marks || 50), 0) || 100;

      const created = await codeArenaApi.smartCreateAssessment({
        course_id: selectedCourse.id,
        title: extractedFileName
          ? `${extractedFileName.replace(/\.[^.]+$/, '')} (${questionSets.length} Station Sets)`
          : primary.title,
        assessment_type: 'LAB_TEST',
        creation_mode: 'MANUAL',
        topic_tags: `Extracted Document, ${selectedCourse.code}`,
        difficulty: primary.difficulty || 'MEDIUM',
        problem_statement: primary.problem_statement,
        input_output_format: primary.input_output_format,
        constraints: primary.constraints,
        starter_code: primary.starter_code,
        total_marks: totalMarksSum,
        logic_weight_pct: 70,
        quality_weight_pct: 30,
        duration_minutes: Number(docDurationMinutes) || 60,
        strict_tab_lock: true,
        is_published: true,
        test_cases: primary.test_cases,
        total_sets: questionSets.length,
        question_sets: questionSets,
      });

      setFeedback({
        type: 'success',
        text: `Published ${extractedCards.length} extracted question(s) across ${questionSets.length} station-mapped set(s) to Student Assessments!`,
      });
      setExtractedCards([]);
      setExtractedFileName('');
      await onPublished(created);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to publish extracted question sets.' });
    } finally {
      setPublishingExtracted(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2 space-y-6">
        {/* AI-Powered .docx & .pdf Document Extractor Dropzone */}
        <div className="bg-white rounded-2xl border border-amber-300/70 p-5 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="font-serif font-bold text-base text-cu-navy flex items-center gap-2">
                <Sparkles size={17} className="text-amber-600" />
                <span>Upload Question Document (.pdf / .docx) — AI Framing Mode</span>
              </h3>
              <p className="text-xs text-slate-500">
                Automatically detects questions, problem descriptions, constraints, I/O formats, and test cases into editable cards grouped into Question Sets.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <label className="text-[11px] font-bold text-slate-600">Sets:</label>
              <select
                value={docNumSets}
                onChange={(e) => setDocNumSets(Number(e.target.value) || 3)}
                className="border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold bg-slate-50"
              >
                <option value={1}>1 Set</option>
                <option value={2}>2 Sets</option>
                <option value={3}>3 Sets</option>
                <option value={4}>4 Sets</option>
              </select>
            </div>
          </div>

          <label className="block rounded-xl border-2 border-dashed border-amber-400/70 bg-amber-50/40 p-5 text-center cursor-pointer hover:bg-amber-50 transition">
            <input
              type="file"
              accept=".pdf,.docx,.txt,.md"
              onChange={handleDocumentExtractUpload}
              className="hidden"
            />
            <FileText size={24} className="mx-auto text-amber-600 mb-1.5" />
            <div className="text-xs font-bold text-cu-navy">
              {extractingDoc
                ? 'AI Parsing & Framing Document Questions...'
                : extractedFileName
                ? `Loaded: ${extractedFileName} (Drop another .pdf / .docx to replace)`
                : 'Click or Drop .pdf / .docx Question Paper Here'}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Powered by pdfjs-dist + mammoth + AI Question Framing Parser
            </div>
          </label>

          {extractedCards.length > 0 && (
            <div className="space-y-4 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-cu-navy">
                    Detected Questions ({extractedCards.length})
                  </h4>
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                    <span>Duration (m):</span>
                    <input
                      type="number"
                      min={10}
                      value={docDurationMinutes}
                      onChange={(e) => setDocDurationMinutes(Number(e.target.value) || 60)}
                      className="w-16 border border-slate-300 rounded-lg px-2 py-1 text-xs font-mono"
                    />
                  </label>
                </div>
                <button
                  type="button"
                  onClick={handlePublishExtractedSets}
                  disabled={publishingExtracted}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm disabled:opacity-50"
                >
                  <Send size={13} />
                  <span>
                    {publishingExtracted ? 'Publishing Sets...' : 'Publish Extracted Question Sets'}
                  </span>
                </button>
              </div>

              <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1">
                {extractedCards.map((card, cardIdx) => (
                  <div key={card.id || cardIdx} className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                        <span className="px-2 py-0.5 rounded-full bg-[#0F172A] text-amber-300 text-[10px] font-mono font-bold">
                          Q{cardIdx + 1}
                        </span>
                        <input
                          type="text"
                          value={card.title}
                          onChange={(e) => updateExtractedCard(cardIdx, { title: e.target.value })}
                          className="flex-1 border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-bold bg-white"
                        />
                      </div>

                      <div className="flex items-center gap-2">
                        <select
                          value={card.set_index}
                          onChange={(e) => updateExtractedCard(cardIdx, { set_index: Number(e.target.value) || 1 })}
                          className="border border-amber-400 rounded-lg px-2 py-1 text-xs font-bold bg-amber-50 text-amber-950"
                        >
                          {Array.from({ length: Math.max(docNumSets, 4) }, (_, idx) => idx + 1).map((setNum) => (
                            <option key={setNum} value={setNum}>
                              Assign to Set {setNum}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={5}
                          value={card.marks}
                          onChange={(e) => updateExtractedCard(cardIdx, { marks: Number(e.target.value) || 50 })}
                          className="w-16 border border-slate-300 rounded-lg px-2 py-1 text-xs font-mono bg-white"
                          title="Marks"
                        />
                        <button
                          type="button"
                          onClick={() => setExtractedCards((prev) => prev.filter((_, i) => i !== cardIdx))}
                          className="text-red-500 hover:text-red-700 p-1"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    <textarea
                      rows={3}
                      value={card.problem_statement}
                      onChange={(e) => updateExtractedCard(cardIdx, { problem_statement: e.target.value })}
                      className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono bg-white"
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {card.test_cases.map((tc, tcIdx) => (
                        <div key={tcIdx} className="rounded-lg border border-slate-200 bg-white p-2 space-y-1">
                          <div className="flex items-center justify-between text-[10px] font-bold text-slate-500">
                            <span>Case #{tcIdx + 1} ({tc.is_hidden ? 'Hidden' : 'Sample'})</span>
                            <label className="inline-flex items-center gap-1 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={tc.is_hidden}
                                onChange={(e) =>
                                  updateExtractedCard(cardIdx, {
                                    test_cases: card.test_cases.map((t, k) =>
                                      k === tcIdx ? { ...t, is_hidden: e.target.checked } : t
                                    ),
                                  })
                                }
                              />
                              Hidden
                            </label>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              type="text"
                              value={tc.input_data}
                              onChange={(e) =>
                                updateExtractedCard(cardIdx, {
                                  test_cases: card.test_cases.map((t, k) =>
                                    k === tcIdx ? { ...t, input_data: e.target.value } : t
                                  ),
                                })
                              }
                              placeholder="stdin"
                              className="border border-slate-200 rounded px-1.5 py-1 text-[11px] font-mono"
                            />
                            <input
                              type="text"
                              value={tc.expected_output}
                              onChange={(e) =>
                                updateExtractedCard(cardIdx, {
                                  test_cases: card.test_cases.map((t, k) =>
                                    k === tcIdx ? { ...t, expected_output: e.target.value } : t
                                  ),
                                })
                              }
                              placeholder="expected_output"
                              className="border border-slate-200 rounded px-1.5 py-1 text-[11px] font-mono"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <form
          onSubmit={handlePublish}
          className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4"
        >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-serif font-bold text-lg text-cu-navy flex items-center gap-2">
              <Upload size={18} className="text-amber-600" />
              Manual Question Upload &amp; Publishing
            </h3>
            <p className="text-xs text-slate-500">
              Author coding assessments with sample &amp; hidden test cases and publish directly to Student Portal &gt; Exam &gt; Assessments.
            </p>
          </div>
          {selectedCourse && (
            <span className="px-3 py-1 rounded-full bg-[#0a1e3b] text-amber-300 text-xs font-mono font-bold self-start">
              {selectedCourse.code} - {String(selectedCourse.language || 'python').toUpperCase()}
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Subject Code &amp; Language *</label>
            <select
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold bg-slate-50"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} - {String(c.language || 'python').toUpperCase()} ({c.title})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Assessment Title *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Lab Assessment 3: Binary Search Trees"
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Difficulty</label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as 'EASY' | 'MEDIUM' | 'HARD')}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-slate-50"
            >
              <option value="EASY">EASY</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="HARD">HARD</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Syllabus Topic Tags</label>
            <input
              type="text"
              value={topicTags}
              onChange={(e) => setTopicTags(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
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
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Problem Description *</label>
          <textarea
            rows={4}
            value={problemStatement}
            onChange={(e) => setProblemStatement(e.target.value)}
            placeholder="Describe the problem statement, input format, and output format..."
            className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Constraints</label>
          <input
            type="text"
            value={constraints}
            onChange={(e) => setConstraints(e.target.value)}
            className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Starter Code</label>
          <textarea
            rows={4}
            value={starterCode}
            onChange={(e) => setStarterCode(e.target.value)}
            spellCheck={false}
            placeholder="def solve():\n    pass"
            className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono bg-slate-950 text-emerald-300"
          />
        </div>

        {/* Dynamic Test Case Builder */}
        <div className="space-y-3 pt-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Dynamic Test Case Builder ({testCases.length})
            </h4>
            <button
              type="button"
              onClick={() =>
                setTestCases((prev) => [
                  ...prev,
                  { input_data: '', expected_output: '', is_hidden: true, marks_weight: 1 },
                ])
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500/15 text-amber-900 border border-amber-500/30 text-xs font-bold hover:bg-amber-500/25 transition"
            >
              <Plus size={13} />
              <span>+ Add Test Case</span>
            </button>
          </div>

          {testCases.map((tc, idx) => (
            <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700">
                  Test Case #{idx + 1} ({tc.is_hidden ? 'Hidden' : 'Sample'})
                </span>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={tc.is_hidden}
                      onChange={(e) => updateTestCase(idx, { is_hidden: e.target.checked })}
                    />
                    {tc.is_hidden ? <EyeOff size={12} /> : <Eye size={12} />}
                    <span>{tc.is_hidden ? 'Hidden' : 'Sample'}</span>
                  </label>
                  <div className="flex items-center gap-1 text-xs text-slate-600">
                    <span>Weight:</span>
                    <input
                      type="number"
                      min={1}
                      value={tc.marks_weight}
                      onChange={(e) => updateTestCase(idx, { marks_weight: Number(e.target.value) || 1 })}
                      className="w-14 border border-slate-300 rounded px-1.5 py-0.5 text-xs font-mono bg-white"
                    />
                  </div>
                  {testCases.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setTestCases((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-red-500 hover:text-red-700"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <textarea
                  rows={2}
                  placeholder="stdin (input_data)"
                  value={tc.input_data}
                  onChange={(e) => updateTestCase(idx, { input_data: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono bg-white"
                />
                <textarea
                  rows={2}
                  placeholder="expected_stdout (expected_output) *"
                  value={tc.expected_output}
                  onChange={(e) => updateTestCase(idx, { expected_output: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono bg-white"
                />
              </div>
            </div>
          ))}
        </div>

        <button
          type="submit"
          disabled={publishing}
          className="w-full py-2.5 px-4 rounded-xl bg-[#0a1e3b] text-amber-300 font-bold text-xs hover:bg-[#112d57] transition disabled:opacity-50"
        >
          {publishing ? 'Publishing Assessment...' : 'Save & Publish Assessment'}
        </button>
      </form>
      </div>

      {/* Published Student Assessments List */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3 h-fit">
        <h4 className="font-serif font-bold text-sm text-cu-navy flex items-center gap-2">
          <BookOpen size={15} className="text-amber-600" />
          <span>Published Student Assessments ({assessments.length})</span>
        </h4>
        <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
          {assessments.map((a) => (
            <div key={a.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="px-2 py-0.5 rounded-full bg-[#0a1e3b] text-amber-300 text-[10px] font-bold">
                  {a.course_code}
                </span>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    a.creation_mode === 'AI_TOPIC'
                      ? 'bg-purple-100 text-purple-800'
                      : 'bg-sky-100 text-sky-800'
                  }`}
                >
                  {a.creation_mode === 'AI_TOPIC' ? 'AI Generated' : 'Manual'}
                </span>
              </div>
              <div className="font-bold text-xs text-slate-900">{a.title}</div>
              <div className="text-[11px] text-slate-500 flex items-center justify-between">
                <span>{a.test_cases?.length ?? 0} test cases · {a.duration_minutes}m</span>
                <span className="font-mono font-bold text-cu-navy">{a.total_marks} pts</span>
              </div>
            </div>
          ))}
          {assessments.length === 0 && (
            <p className="text-xs text-slate-400 text-center py-6">No assessments published yet.</p>
          )}
        </div>
      </div>
    </div>
  );
};

export default ManualQuestionUpload;
