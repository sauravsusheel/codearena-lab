import React, { useEffect, useState } from 'react';
import {
  FileText,
  ChevronRight,
  Upload,
  CheckCircle2,
  Eye,
  Trash2,
  X,
  Database,
  Sparkles,
  AlertCircle,
} from 'lucide-react';
import { codeArenaApi } from '../services/codeArenaApi';
import { CourseNote, CourseNoteCategory, CourseOption } from '../types/codearena.types';
import { extractDocumentText } from '../utils/documentParser';

const CATEGORIES: CourseNoteCategory[] = ['Lab Manual', 'Reading Material', 'Practice Material'];

export const CourseNotesView: React.FC = () => {
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [notes, setNotes] = useState<CourseNote[]>([]);
  const [filterSubjectCode, setFilterSubjectCode] = useState<string>('ALL');
  const [filterCategory, setFilterCategory] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Upload form state
  const [courseId, setCourseId] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<CourseNoteCategory>('Lab Manual');
  const [unitTopic, setUnitTopic] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileType, setFileType] = useState('pdf');
  const [fileSizeBytes, setFileSizeBytes] = useState(0);
  const [extractedText, setExtractedText] = useState('');
  const [base64Content, setBase64Content] = useState<string | undefined>(undefined);
  const [extractingFile, setExtractingFile] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Preview Modal
  const [previewNote, setPreviewNote] = useState<CourseNote | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [cList, nList] = await Promise.all([
        codeArenaApi.smartCourses(),
        codeArenaApi.courseNotes(),
      ]);
      const cArr = Array.isArray(cList) ? cList : [];
      setCourses(cArr);
      setNotes(Array.isArray(nList) ? nList : []);
      if (cArr.length > 0 && !courseId) {
        setCourseId(cArr[0].id);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load course notes repository.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setExtractingFile(true);
    try {
      const parsed = await extractDocumentText(file, true);
      setFileName(parsed.fileName);
      setFileType(parsed.fileType);
      setFileSizeBytes(parsed.fileSizeBytes);
      setExtractedText(parsed.extractedText);
      setBase64Content(parsed.base64Content);
      if (!title.trim()) {
        setTitle(parsed.fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
      }
      if (!parsed.extractedText) {
        setError('Could not extract readable text from file; please paste key notes content manually below.');
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to parse document.');
    } finally {
      setExtractingFile(false);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    if (!courseId || !title.trim() || !extractedText.trim()) {
      setError('Select a subject, enter a note title, and upload/provide extracted text content.');
      return;
    }

    setUploading(true);
    try {
      const created = await codeArenaApi.uploadCourseNote({
        course_id: courseId,
        title: title.trim(),
        category,
        unit_topic: unitTopic.trim() || 'General Unit',
        file_name: fileName || `${title.trim().replace(/\s+/g, '_')}.md`,
        file_type: fileType || 'md',
        file_size_bytes: fileSizeBytes || extractedText.length,
        extracted_text: extractedText.trim(),
        content_base64: base64Content,
      });
      setNotes((prev) => [created, ...prev]);
      setSuccessMsg(`Indexed "${created.title}" into ${created.r2_key} for AI Exam Generator grounding.`);
      setTitle('');
      setUnitTopic('');
      setFileName('');
      setExtractedText('');
      setBase64Content(undefined);
    } catch (err: any) {
      setError(err?.message || 'Failed to upload course note.');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (noteId: string) => {
    try {
      await codeArenaApi.deleteCourseNote(noteId);
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
    } catch (err: any) {
      setError(err?.message || 'Failed to delete note.');
    }
  };

  const filteredNotes = notes.filter((n) => {
    const matchSubject = filterSubjectCode === 'ALL' || n.subject_code === filterSubjectCode;
    const matchCategory = filterCategory === 'ALL' || n.category === filterCategory;
    return matchSubject && matchCategory;
  });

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
              Notes
            </span>
          </nav>
          <h2 className="text-2xl font-bold text-cu-navy flex items-center gap-2">
            <FileText size={24} className="text-amber-600" />
            <span>Course Notes &amp; Lab Manuals Repository</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Upload .pdf, .docx, .md, or .txt materials stored under <code className="font-mono text-cu-navy">courses/{'{subjectCode}'}/notes/</code> and indexed strictly for the AI Exam Question Generator.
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
        {/* Upload Course Note Form */}
        <form onSubmit={handleUpload} className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4 h-fit">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="font-serif font-bold text-base text-cu-navy flex items-center gap-2">
              <Upload size={17} className="text-amber-600" />
              <span>Upload &amp; Index Note</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Supported formats: .pdf, .docx, .md, .txt
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Subject *</label>
              <select
                value={courseId}
                onChange={(e) => setCourseId(e.target.value)}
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
              <label className="block text-xs font-bold text-slate-700 mb-1">Category *</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as CourseNoteCategory)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold bg-slate-50"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Note Title *</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Unit 2: Recursion Lab Manual"
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Unit / Topic Tag</label>
              <input
                type="text"
                value={unitTopic}
                onChange={(e) => setUnitTopic(e.target.value)}
                placeholder="e.g., Unit 2: Recursion & Backtracking"
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
              />
            </div>
          </div>

          <label className="block rounded-xl border-2 border-dashed border-amber-400/60 bg-amber-50/40 p-4 text-center cursor-pointer hover:bg-amber-50 transition">
            <input
              type="file"
              accept=".pdf,.docx,.md,.txt"
              onChange={handleFileChange}
              className="hidden"
            />
            <Upload size={20} className="mx-auto text-amber-600 mb-1" />
            <div className="text-xs font-bold text-cu-navy">
              {extractingFile ? 'Extracting document text...' : fileName ? `Selected: ${fileName}` : 'Choose .pdf, .docx, .md, or .txt file'}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Text is extracted locally and indexed in Course Notes &amp; R2 manifest
            </div>
          </label>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Extracted Syllabus Text (Editable before Indexing) *
            </label>
            <textarea
              rows={5}
              value={extractedText}
              onChange={(e) => setExtractedText(e.target.value)}
              placeholder="Upload a file above or paste syllabus/manual text to index for AI Question Generator..."
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
            />
          </div>

          <button
            type="submit"
            disabled={uploading || extractingFile}
            className="w-full py-2.5 px-4 rounded-xl bg-[#0F172A] text-amber-300 font-bold text-xs hover:bg-[#1e293b] transition disabled:opacity-50"
          >
            {uploading ? 'Indexing & Saving Note...' : 'Upload & Index for AI Generator'}
          </button>
        </form>

        {/* Notes Repository Cards */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filterSubjectCode}
                onChange={(e) => setFilterSubjectCode(e.target.value)}
                className="border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-semibold bg-slate-50"
              >
                <option value="ALL">All Subjects</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.code}>
                    {c.code}: {c.title}
                  </option>
                ))}
              </select>
              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-semibold bg-slate-50"
              >
                <option value="ALL">All Categories</option>
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <span className="text-xs font-mono font-bold text-slate-500">
              {filteredNotes.length} Note{filteredNotes.length === 1 ? '' : 's'} Indexed
            </span>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500 bg-white rounded-2xl border border-slate-200">
              Loading Course Notes...
            </div>
          ) : (
            <div className="space-y-3">
              {filteredNotes.map((note) => (
                <div key={note.id} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-full bg-[#0F172A] text-amber-300 text-[10px] font-mono font-bold">
                          {note.subject_code}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">
                          {note.category}
                        </span>
                        {note.unit_topic && (
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold">
                            {note.unit_topic}
                          </span>
                        )}
                      </div>
                      <h4 className="font-serif font-bold text-sm text-cu-navy">{note.title}</h4>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPreviewNote(note)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                      >
                        <Eye size={13} />
                        <span>Preview</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(note.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold"
                      >
                        <Trash2 size={13} />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 line-clamp-2 font-mono bg-slate-50 rounded-lg p-2 border border-slate-100">
                    {note.extracted_text}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                      <Sparkles size={11} />
                      {note.indexed_for_ai ? 'Indexed for AI Exam Generator' : 'Pending Index'}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-slate-500">
                      <Database size={11} />
                      R2: {note.r2_key}
                    </span>
                  </div>
                </div>
              ))}
              {filteredNotes.length === 0 && (
                <div className="p-8 text-center text-xs text-slate-400 bg-white rounded-2xl border border-dashed border-slate-300">
                  No course notes match this filter yet.
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Preview Modal */}
      {previewNote && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setPreviewNote(null)}>
          <div className="bg-white rounded-2xl border border-amber-400/40 w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="bg-[#0F172A] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <h3 className="font-serif font-bold text-base">{previewNote.title}</h3>
                <p className="text-[11px] font-mono text-amber-300">{previewNote.r2_key}</p>
              </div>
              <button type="button" onClick={() => setPreviewNote(null)} className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3">
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold">{previewNote.category}</span>
                <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold">{previewNote.unit_topic}</span>
              </div>
              <pre className="whitespace-pre-wrap text-xs font-mono text-slate-800 bg-slate-50 p-4 rounded-xl border border-slate-200">
                {previewNote.extracted_text}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CourseNotesView;
