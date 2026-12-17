import React, { useMemo, useState, useRef, useEffect } from 'react';
import {
  Check,
  Clock,
  Code2,
  Download,
  FileCode,
  FolderOpen,
  Pencil,
  Play,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatExactTimestamp,
  formatRelativeTimestamp,
  PracticeProject,
} from '../services/practiceProjectsService';
import { downloadProjectZip } from '../utils/zipExport';

interface RecentProjectsViewProps {
  projects: PracticeProject[];
  loading?: boolean;
  onResumeProject: (project: PracticeProject) => void;
  onRenameProject: (projectId: string, newName: string) => Promise<void> | void;
  onDeleteProject: (projectId: string) => Promise<void> | void;
  onStartFreePractice: () => void;
}

export const RecentProjectsView: React.FC<RecentProjectsViewProps> = ({
  projects,
  loading = false,
  onResumeProject,
  onRenameProject,
  onDeleteProject,
  onStartFreePractice,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [savingRenameId, setSavingRenameId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingId) {
      window.setTimeout(() => {
        renameInputRef.current?.focus();
        renameInputRef.current?.select();
      }, 10);
    }
  }, [editingId]);

  const startRename = (project: PracticeProject) => {
    setConfirmDeleteId(null);
    setEditingId(project.id);
    setEditingTitle(project.projectName);
    setRenameError(null);
  };

  const cancelRename = () => {
    setEditingId(null);
    setEditingTitle('');
    setRenameError(null);
  };

  const handleSaveRename = async (project: PracticeProject) => {
    const trimmed = editingTitle.trim();
    if (!trimmed) {
      setRenameError('Project name cannot be blank.');
      renameInputRef.current?.focus();
      return;
    }
    if (trimmed === project.projectName) {
      cancelRename();
      return;
    }
    setSavingRenameId(project.id);
    setRenameError(null);
    try {
      await onRenameProject(project.id, trimmed);
      setEditingId(null);
      setEditingTitle('');
    } catch (err: any) {
      setRenameError(err?.message || 'Failed to rename project.');
    } finally {
      setSavingRenameId(null);
    }
  };

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter((p) => {
      return (
        p.projectName.toLowerCase().includes(q) ||
        p.subjectCode.toLowerCase().includes(q) ||
        p.subjectName.toLowerCase().includes(q) ||
        p.topic.toLowerCase().includes(q) ||
        p.language.toLowerCase().includes(q) ||
        p.languageLabel.toLowerCase().includes(q) ||
        p.files.some((f) => f.name.toLowerCase().includes(q))
      );
    });
  }, [projects, searchQuery]);

  const handleDownloadZip = (project: PracticeProject) => {
    setDownloadingId(project.id);
    try {
      downloadProjectZip(project);
    } finally {
      window.setTimeout(() => setDownloadingId(null), 500);
    }
  };

  const handleConfirmDelete = async (projectId: string) => {
    setDeletingId(projectId);
    try {
      await onDeleteProject(projectId);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  if (loading && projects.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center shadow-sm">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500">
          <Clock size={15} className="animate-spin text-amber-600" />
          <span>Loading saved Free Practice projects...</span>
        </div>
      </div>
    );
  }

  if (projects.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center shadow-sm space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 text-[#0F172A] flex items-center justify-center">
          <FolderOpen size={26} className="text-amber-600" />
        </div>
        <div className="max-w-md mx-auto space-y-1.5">
          <h3 className="font-serif font-bold text-lg text-cu-navy">No Saved Projects Yet</h3>
          <p className="text-xs text-slate-500 leading-relaxed">
            Any code you write, edit, or save in <strong>Free Practice</strong> is automatically preserved here so you can resume coding anytime or export your workspace as a `.zip` archive.
          </p>
        </div>
        <div>
          <button
            type="button"
            onClick={onStartFreePractice}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F172A] text-amber-300 font-bold text-xs hover:bg-slate-800 transition shadow-sm"
          >
            <Sparkles size={14} />
            <span>Start Coding in Free Practice</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Search & Summary Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by project title, subject code, or language..."
            className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-400"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X size={13} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-500">
          <span>
            Showing <strong className="text-cu-navy">{filteredProjects.length}</strong> of{' '}
            <strong className="text-cu-navy">{projects.length}</strong> saved project
            {projects.length === 1 ? '' : 's'}
          </span>
          <button
            type="button"
            onClick={onStartFreePractice}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-cu-navy font-bold text-xs hover:bg-slate-50 transition"
          >
            <Code2 size={13} />
            <span>New Free Practice</span>
          </button>
        </div>
      </div>

      {/* Filtered Empty State */}
      {filteredProjects.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
          <p className="text-xs font-semibold text-slate-600">
            No saved projects match &ldquo;{searchQuery}&rdquo;.
          </p>
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="px-4 py-1.5 rounded-xl bg-slate-100 text-cu-navy text-xs font-bold hover:bg-slate-200 transition"
          >
            Clear Filter
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredProjects.map((project) => {
            const isConfirmingDelete = confirmDeleteId === project.id;
            const isDeleting = deletingId === project.id;
            const fileCount = project.files.length;

            return (
              <div
                key={project.id}
                className="bg-white rounded-2xl border border-slate-200 hover:border-amber-300 shadow-sm hover:shadow-md transition flex flex-col justify-between p-5 gap-4"
              >
                <div className="space-y-3">
                  {/* Top Badges */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#0F172A] text-amber-300 font-mono font-bold text-[10px] tracking-wide uppercase">
                      {project.languageLabel || project.language}
                    </span>
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200 font-semibold text-[10px]">
                      {project.subjectCode} · {project.topic || 'Free Practice'}
                    </span>
                  </div>

                  {/* Clickable or Inline-Editable Project Title */}
                  <div>
                    {editingId === project.id ? (
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5">
                          <input
                            ref={renameInputRef}
                            type="text"
                            value={editingTitle}
                            onChange={(e) => {
                              setEditingTitle(e.target.value);
                              if (renameError) setRenameError(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleSaveRename(project);
                              } else if (e.key === 'Escape') {
                                e.preventDefault();
                                cancelRename();
                              }
                            }}
                            aria-label="Edit project title"
                            disabled={savingRenameId === project.id}
                            className="flex-1 min-w-0 rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-xs font-serif font-bold text-cu-navy focus:outline-none focus:ring-2 focus:ring-amber-400"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveRename(project)}
                            disabled={savingRenameId === project.id}
                            title="Save project name"
                            aria-label="Save project name"
                            className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition disabled:opacity-50"
                          >
                            <Check size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={cancelRename}
                            disabled={savingRenameId === project.id}
                            title="Cancel rename"
                            aria-label="Cancel rename"
                            className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 transition"
                          >
                            <X size={13} />
                          </button>
                        </div>
                        {renameError && (
                          <p className="text-[10px] font-semibold text-red-600">{renameError}</p>
                        )}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onResumeProject(project)}
                        className="text-left group focus:outline-none"
                      >
                        <h3 className="font-serif font-bold text-base text-cu-navy group-hover:text-amber-700 transition line-clamp-1">
                          {project.projectName}
                        </h3>
                      </button>
                    )}
                    <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                      {project.subjectName || 'Open Coding Workspace'}
                    </p>
                  </div>

                  {/* File Chips Preview */}
                  <div className="flex flex-wrap gap-1.5">
                    {project.files.slice(0, 3).map((file) => (
                      <span
                        key={file.name}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono text-[10px]"
                      >
                        <FileCode size={11} className="text-slate-500" />
                        <span>{file.name}</span>
                      </span>
                    ))}
                    {fileCount > 3 && (
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 font-mono text-[10px]">
                        +{fileCount - 3} more
                      </span>
                    )}
                  </div>

                  {/* File Count & Timestamp */}
                  <div className="text-[11px] text-slate-500 flex items-center gap-1.5 pt-1 border-t border-slate-100">
                    <Clock size={12} className="text-slate-400 shrink-0" />
                    <span className="truncate" title={formatExactTimestamp(project.lastModified)}>
                      {fileCount} {fileCount === 1 ? 'file' : 'files'} · Saved{' '}
                      {formatExactTimestamp(project.lastModified)} ({formatRelativeTimestamp(project.lastModified)})
                    </span>
                  </div>
                </div>

                {/* Inline Delete Confirmation OR Card Action Controls */}
                {isConfirmingDelete ? (
                  <div className="rounded-xl bg-red-50 border border-red-200 p-3 space-y-2">
                    <p className="text-[11px] font-semibold text-red-800">
                      Delete &lsquo;{project.projectName}&rsquo; permanently?
                    </p>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        disabled={isDeleting}
                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 text-[11px] font-bold hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleConfirmDelete(project.id)}
                        disabled={isDeleting}
                        className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-bold hover:bg-red-700 disabled:opacity-50"
                      >
                        {isDeleting ? 'Deleting...' : 'Delete'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onResumeProject(project)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-amber-300 font-bold text-xs transition shadow-sm"
                    >
                      <Play size={12} className="fill-amber-300" />
                      <span>Continue / Resume Work</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => startRename(project)}
                      title="Rename Project"
                      aria-label={`Rename ${project.projectName}`}
                      className="p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-amber-50 hover:border-amber-300 text-slate-700 hover:text-amber-800 transition"
                    >
                      <Pencil size={15} />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownloadZip(project)}
                      title="Download Project ZIP"
                      aria-label={`Download ${project.projectName} ZIP`}
                      className="p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-amber-50 hover:border-amber-300 text-slate-700 hover:text-amber-800 transition"
                    >
                      <Download size={15} className={downloadingId === project.id ? 'animate-bounce text-amber-600' : ''} />
                    </button>

                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(project.id)}
                      title="Delete Project"
                      aria-label={`Delete ${project.projectName}`}
                      className="p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-red-50 hover:border-red-200 text-slate-600 hover:text-red-600 transition"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
