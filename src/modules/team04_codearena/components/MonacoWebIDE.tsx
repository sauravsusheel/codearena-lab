import React, { useState, useEffect, useRef } from 'react';
import { 
  Play, CheckCircle2, Terminal, Sparkles, Clock, ShieldAlert, 
  Laptop, AlertCircle, Layers, Code2, Copy, 
  RotateCcw, Award, Check, Send, Database, FileCode, FilePlus, FolderOpen, Save, SaveAll, Folder, ChevronDown, X, Minus, Square, Maximize2, Minimize2, Search, Settings, PanelLeft, PanelBottom, Download, Upload, Pencil
} from 'lucide-react';
import { CodeProblem, SupportedLanguage, TestCaseResult, CurriculumSubject } from '../types/codearena.types';
import { judgeService } from '../services/judgeService';
import { useAuth } from '../../../context/AuthContext';
import { unifiedAcademicService } from '../../../services/unifiedAcademicService';
import { InteractiveTerminal, TerminalLogEntry } from './InteractiveTerminal';
import {
  CodeExecutionService,
  ExecutionRuntimeMeta,
  InteractiveSession,
  probeExecutionBackendHealth,
} from '../services/codeExecutionService';
import { CODEARENA_API_BASE, codeArenaApi, getCodeArenaAuthHeaders } from '../services/codeArenaApi';
import { SafeHtmlPreview } from './SafeHtmlPreview';
import { CampusEventBus } from '../../../core/resilience/EventBus';
import { PracticeProject, PracticeProjectFile, practiceProjectsService } from '../services/practiceProjectsService';
import { practiceLogsService } from '../services/practiceLogsService';
import { PracticeModeSessionLog } from '../types/codearena.types';

export interface PracticeRunTelemetryEvent {
  kind: 'assignment' | 'playground';
  code: string;
  language: SupportedLanguage;
  passed: boolean;
  errorKind?: 'SYNTAX' | 'RUNTIME' | 'LOGIC' | null;
  timestamp: number;
}

interface MonacoWebIDEProps {
  initialSubjectCode?: string;
  subjectName?: string;
  topic?: string;
  forcedMode?: 'playground' | 'assignment';
  activeProject?: PracticeProject | null;
  onProjectSaved?: (project: PracticeProject) => void;
  onRunCode: (lang: SupportedLanguage, code: string, problemId: string) => Promise<TestCaseResult[]>;
  onPracticeRunTelemetry?: (event: PracticeRunTelemetryEvent) => void;
  onCloseSession?: () => void;
}

// Boilerplate Starter Templates for all supported languages
const PLAYGROUND_BOILERPLATES: Record<SupportedLanguage, string> = {
  python: `# Chanakya University - Multi-Language Python 3.12 Sandbox
name = input("Enter your name: ")
print(f"Hello, {name}! Welcome to Chanakya University Coding Arena.")

num = int(input("Enter a number to calculate its square: "))
print(f"The square of {num} is: {num * num}")

print("Counting down:")
for i in range(num, 0, -1):
    print(f"T-minus {i}...")
print("Liftoff! Practice any Python logic freely here.")
`,
  java: `// Chanakya University - Java 21 LTS (OpenJDK 21)
import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        System.out.println("=== Chanakya University Java 21 Runtime ===");
        Scanner scanner = new Scanner(System.in);
        if (scanner.hasNextLine()) {
            String input = scanner.nextLine();
            System.out.println("Input Received: " + input);
        } else {
            System.out.println("Hello from Java 21 LTS Virtual Threads Sandbox!");
        }
    }
}
`,
  cpp: `// Chanakya University - C++ 20 (GCC 13.2 with POSIX threads)
#include <iostream>
#include <string>
#include <vector>

int main() {
    std::cout << "=== Chanakya University C++ 20 Modern Compiler ===" << std::endl;
    std::string inputLine;
    if (std::getline(std::cin, inputLine) && !inputLine.empty()) {
        std::cout << "Read from stdin: " << inputLine << std::endl;
    } else {
        std::cout << "Hello from C++ 20 on gVisor Sandboxed Container!" << std::endl;
    }
    return 0;
}
`,
  c: `/* Chanakya University - C17 Standard (GCC 13.2) */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int main() {
    printf("=== Chanakya University C17 Standard Runtime ===\\n");
    char input[256];
    if (fgets(input, sizeof(input), stdin) != NULL) {
        input[strcspn(input, "\\r\\n")] = 0;
        printf("Standard Input: %s\\n", input);
    } else {
        printf("Hello from C17 Systems Programming Environment!\\n");
    }
    return 0;
}
`,
  javascript: `// Chanakya University - Node.js 20 LTS (V8 Engine)
const readline = require('readline');

console.log("=== Chanakya University Node.js 20 Environment ===");
console.log("Hello from sandboxed JavaScript / V8 micro-container!");

// Demonstration logic
const numbers = [10, 25, 30, 45, 50];
const doubled = numbers.map(n => n * 2);
console.log("Processed Array:", doubled);
`,
  typescript: `// Chanakya University - TypeScript 5.4 Compiler
interface StudentProfile {
    usn: string;
    name: string;
    cgpa: number;
}

const student: StudentProfile = {
    usn: "1CU23CS001",
    name: "Aarav Sharma",
    cgpa: 9.4
};

console.log("=== Chanakya University TypeScript 5.4 Sandbox ===");
console.log(\`Student Profile: \${student.name} (\${student.usn}) - CGPA: \${student.cgpa}\`);
`,
  go: `// Chanakya University - Go 1.22 Runtime
package main

import (
    "bufio"
    "fmt"
    "os"
)

func main() {
    fmt.Println("=== Chanakya University Go 1.22 Concurrency Sandbox ===")
    scanner := bufio.NewScanner(os.Stdin)
    if scanner.Scan() {
        fmt.Printf("Stdin: %s\\n", scanner.Text())
    } else {
        fmt.Println("Hello from Go 1.22 goroutines engine!")
    }
}
`,
  rust: `// Chanakya University - Rust 1.76 Memory-Safe Sandbox
fn main() {
    println!("=== Chanakya University Rust 1.76 Safe Compiler ===");
    let greeting = String::from("Hello from Rust zero-cost abstractions!");
    println!("{}", greeting);
}
`,
  csharp: `using System;
class Program { static void Main() { Console.WriteLine("Hello from C# / .NET 8!"); } }`,
  html: `<!doctype html>
<html><head><title>CodeArena HTML</title></head><body><h1>Hello CodeArena</h1><p>Build your frontend here.</p></body></html>`,
  css: `body { font-family: Arial, sans-serif; margin: 2rem; }
h1 { color: #1f6f43; }`,
  php: `<?php
$name = trim(fgets(STDIN) ?: 'CodeArena');
echo "Hello, $name from PHP 8.3!\\n";
?>`,
  kotlin: `fun main() {
    println("Hello from Kotlin!")
}`,
  swift: `import Foundation
print("Hello from Swift!")`,
  dart: `void main() {
  print('Hello from Dart!');
}`,
  ruby: `name = STDIN.gets&.chomp || 'CodeArena'
puts "Hello, #{name} from Ruby!"`,
  r: `name <- trimws(paste(readLines(file("stdin"), n = 1, warn = FALSE), collapse = ""))
if (nchar(name) == 0) name <- "CodeArena"
cat(sprintf("Hello, %s from R!\\n", name))`,
  bash: `#!/usr/bin/env bash
name="\${USER_INPUT:-CodeArena}"
echo "Hello, $name from Bash!"`,
  lua: `local name = io.read() or 'CodeArena'
print('Hello, ' .. name .. ' from Lua!')`,
  sql: `-- Chanakya University - SQLite SQL Practice
CREATE TABLE students (
    usn VARCHAR(10) PRIMARY KEY,
    name VARCHAR(50),
    cgpa NUMERIC(3, 2),
    department VARCHAR(50)
);

INSERT INTO students VALUES 
    ('1CU23CS001', 'Aarav Sharma', 9.4, 'Computer Science'),
    ('1CU23CS002', 'Ananya Deshmukh', 9.8, 'Computer Science'),
    ('1CU23CS003', 'Arjun Kumar', 7.8, 'Computer Science');

SELECT usn, name, cgpa FROM students WHERE cgpa >= 8.5 ORDER BY cgpa DESC;
`
};

export const CODEARENA_SUPPORTED_LANGUAGES: { key: SupportedLanguage; label: string }[] = [
  { key: 'python', label: 'Python 3.12' },
  { key: 'java', label: 'Java 21' },
  { key: 'c', label: 'C17' },
  { key: 'cpp', label: 'C++ 20' },
  { key: 'javascript', label: 'JavaScript Node 20' },
  { key: 'html', label: 'HTML5' },
  { key: 'sql', label: 'SQL / SQLite' },
  { key: 'php', label: 'PHP 8.3' },
  { key: 'r', label: 'R' }
];

const SUBJECT_DEFAULT_LANGUAGES: Record<string, SupportedLanguage> = {
  PRG301: 'python',
  OOP202: 'java',
  SYS101: 'cpp',
  PRG101: 'python',
  MAT101: 'python',
};

const defaultFilenameForLang = (language: SupportedLanguage): string => {
  if (language === 'java') return 'Main.java';
  if (language === 'r') return 'main.R';
  if (language === 'html') return 'index.html';
  if (language === 'css') return 'style.css';
  const extMap: Partial<Record<SupportedLanguage, string>> = {
    python: 'py',
    c: 'c',
    cpp: 'cpp',
    javascript: 'js',
    typescript: 'ts',
    sql: 'sql',
    php: 'php',
    go: 'go',
    rust: 'rs',
    bash: 'sh',
  };
  return `main.${extMap[language] || 'txt'}`;
};

export const MonacoWebIDE: React.FC<MonacoWebIDEProps> = ({
  initialSubjectCode = 'PRG301',
  subjectName,
  topic,
  forcedMode,
  activeProject = null,
  onProjectSaved,
  onRunCode,
  onPracticeRunTelemetry,
  onCloseSession,
}) => {
  const { user } = useAuth();
  const initialLang: SupportedLanguage =
    activeProject?.language || SUBJECT_DEFAULT_LANGUAGES[initialSubjectCode] || 'python';
  const initialFiles: PracticeProjectFile[] =
    activeProject?.files && activeProject.files.length > 0
      ? activeProject.files
      : [{ name: defaultFilenameForLang(initialLang), content: PLAYGROUND_BOILERPLATES[initialLang] }];

  // High-Level IDE Mode: 'playground' (open compiler for any language) vs 'assignment' (instructor assigned lab problem)
  const [ideMode, setIdeMode] = useState<'playground' | 'assignment'>(forcedMode || 'playground');
  const [ideWindowState, setIdeWindowState] = useState<'normal' | 'minimized' | 'maximized' | 'closed'>('normal');
  const [terminalWindowState, setTerminalWindowState] = useState<'normal' | 'minimized' | 'maximized' | 'closed'>('normal');
  const [showExplorerSidebar, setShowExplorerSidebar] = useState<boolean>(true);
  const [vfsDirs, setVfsDirs] = useState<string[]>(['src', 'tests']);
  const [shellCwd, setShellCwd] = useState<string>('~/workspace');
  
  // Curriculum Subjects & Problems
  const [subjects, setSubjects] = useState<CurriculumSubject[]>([]);
  const [selectedSubjectCode, setSelectedSubjectCode] = useState<string>(
    activeProject?.subjectCode || initialSubjectCode
  );
  const [problems, setProblems] = useState<CodeProblem[]>([]);
  const [selectedProblem, setSelectedProblem] = useState<CodeProblem | null>(null);
  
  // Code, Multi-File Workspace & Language State
  const [lang, setLang] = useState<SupportedLanguage>(initialLang);
  const [code, setCode] = useState<string>(initialFiles[0].content);
  const [workspaceFiles, setWorkspaceFiles] = useState<PracticeProjectFile[]>(initialFiles);
  const [projectId, setProjectId] = useState<string>(() => activeProject?.id || `proj_${Date.now()}`);
  const [projectName, setProjectName] = useState<string>(
    () => activeProject?.projectName || `${topic || initialSubjectCode} Sandbox`
  );
  const [isRenamingTitle, setIsRenamingTitle] = useState(false);
  const [draftProjectTitle, setDraftProjectTitle] = useState('');
  const [renamingBusy, setRenamingBusy] = useState(false);
  const renameTitleInputRef = useRef<HTMLInputElement>(null);
  const hasUserEditedRef = useRef<boolean>(Boolean(activeProject));
  const [customStdin, setCustomStdin] = useState<string>('Arjun\n5\n');
  
  // Execution & Output State
  const [running, setRunning] = useState(false);
  const [testResults, setTestResults] = useState<TestCaseResult[] | null>(null);

  // Real Interactive Terminal State
  const [terminalLogs, setTerminalLogs] = useState<TerminalLogEntry[]>([
    {
      id: 'init_1',
      type: 'system',
      text: '=== Chanakya University Interactive Cloud Sandbox (Linux x86_64) ===\n'
    },
    {
      id: 'init_2',
      type: 'system',
      text: 'Runtimes: Python 3.12, OpenJDK 21, GCC 13.2, Node.js 20\nType "run" or click Run in Sandbox to execute. Input requests prompt directly in this terminal!\n'
    }
  ]);
  const [isTerminalRunning, setIsTerminalRunning] = useState(false);
  const [isWaitingForInput, setIsWaitingForInput] = useState(false);
  const [inputPromptText, setInputPromptText] = useState('');
  const [executionMetrics, setExecutionMetrics] = useState<{ timeMs?: number; memoryMb?: number; exitCode?: number } | undefined>();
  const [executionRuntimeMeta, setExecutionRuntimeMeta] = useState<ExecutionRuntimeMeta>({
    executionMode: 'fallback',
    executionLabel: 'Checking Sandbox...',
    fallbackReason: null,
  });
  const [previewMode, setPreviewMode] = useState<'terminal' | 'preview'>('preview');
  const [previewRunKey, setPreviewRunKey] = useState<number>(0);
  const pendingInputResolverRef = useRef<((val: string) => void) | null>(null);
  const isCancelledRef = useRef(false);

  // Instructor Marks Toggle & Submission
  const [isCountedForMarks, setIsCountedForMarks] = useState<boolean>(true);
  const [awardedMarks, setAwardedMarks] = useState<number | null>(null);
  const [submissionReceipt, setSubmissionReceipt] = useState<string | null>(null);

  // Active Coding Time Tracking
  const [sessionSeconds, setSessionSeconds] = useState(185);
  const [isActiveTyping, setIsActiveTyping] = useState(false);
  const [lastKeystrokeTime, setLastKeystrokeTime] = useState<number>(Date.now());
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [draftStatus, setDraftStatus] = useState<'saved' | 'saving' | 'offline'>('saved');
  const [lastSubmissionQuality, setLastSubmissionQuality] = useState<number | null>(null);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [fileName, setFileName] = useState(initialFiles[0].name);
  const isWebPreviewActive = lang === 'html' || lang === 'css' || /\.(html?|css)$/i.test(fileName);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const languageExtension = (language: SupportedLanguage) => ({
    python: 'py', java: 'java', cpp: 'cpp', c: 'c', csharp: 'cs', javascript: 'js', typescript: 'ts', html: 'html', css: 'css', sql: 'sql', php: 'php', go: 'go', rust: 'rs', kotlin: 'kt', swift: 'swift', dart: 'dart', ruby: 'rb', r: 'r', bash: 'sh', lua: 'lua'
  }[language] || 'txt');

  const getLanguageLabel = (language: SupportedLanguage) =>
    CODEARENA_SUPPORTED_LANGUAGES.find((item) => item.key === language)?.label || language.toUpperCase();

  const buildSyncedFiles = (nextCode = code, targetFileName = fileName): PracticeProjectFile[] => {
    const exists = workspaceFiles.some((f) => f.name === targetFileName);
    if (!exists) {
      return [...workspaceFiles, { name: targetFileName, content: nextCode }];
    }
    return workspaceFiles.map((f) => (f.name === targetFileName ? { ...f, content: nextCode } : f));
  };

  const persistFreePracticeProject = async (opts?: {
    id?: string;
    name?: string;
    files?: PracticeProjectFile[];
    language?: SupportedLanguage;
    notifyToast?: string;
  }) => {
    if (ideMode !== 'playground') return;
    const targetLang = opts?.language || lang;
    const matchedSubj = subjects.find((s) => s.code === selectedSubjectCode);
    const resolvedName =
      (opts?.name ?? projectName).trim() ||
      `${selectedSubjectCode}: ${topic || 'Free Practice'}`;
    const filesToSave = opts?.files || buildSyncedFiles();
    const payload: PracticeProject = {
      id: opts?.id || projectId,
      projectName: resolvedName,
      subjectCode: selectedSubjectCode,
      subjectName: subjectName || matchedSubj?.name || 'Programming Lab',
      topic: topic || activeProject?.topic || 'Free Practice',
      language: targetLang,
      languageLabel: getLanguageLabel(targetLang),
      files: filesToSave,
      lastModified: new Date().toISOString(),
    };
    setDraftStatus('saving');
    const saved = await practiceProjectsService.saveProject(payload, user?.id);
    setDraftStatus('saved');
    onProjectSaved?.(saved);
    if (opts?.notifyToast) {
      showToast(opts.notifyToast);
    }
  };

  const updateFileNameForLanguage = (language: SupportedLanguage) => {
    const nextFileName = defaultFilenameForLang(language);
    setFileName(nextFileName);
    return nextFileName;
  };

  const handleSelectWorkspaceFile = (targetName: string) => {
    const updated = buildSyncedFiles();
    setWorkspaceFiles(updated);
    const target = updated.find((f) => f.name === targetName);
    if (target) {
      setFileName(target.name);
      setCode(target.content);
    }
  };

  const handleAddWorkspaceFile = () => {
    const ext = languageExtension(lang);
    const defaultName = `module_${workspaceFiles.length + 1}.${ext}`;
    const requested = window.prompt('Create new workspace file:', defaultName);
    if (!requested?.trim()) return;
    const cleanName = requested.trim().includes('.') ? requested.trim() : `${requested.trim()}.${ext}`;
    const currentSynced = buildSyncedFiles();
    if (currentSynced.some((f) => f.name === cleanName)) {
      handleSelectWorkspaceFile(cleanName);
      return;
    }
    const nextFiles = [...currentSynced, { name: cleanName, content: '' }];
    hasUserEditedRef.current = true;
    setWorkspaceFiles(nextFiles);
    setFileName(cleanName);
    setCode('');
    showToast(`${cleanName} added to workspace`);
    if (ideMode === 'playground') {
      void persistFreePracticeProject({ files: nextFiles });
    }
  };

  const handleRemoveWorkspaceFile = (targetName: string) => {
    if (workspaceFiles.length <= 1) return;
    const nextFiles = workspaceFiles.filter((f) => f.name !== targetName);
    hasUserEditedRef.current = true;
    setWorkspaceFiles(nextFiles);
    if (fileName === targetName) {
      setFileName(nextFiles[0].name);
      setCode(nextFiles[0].content);
    }
    if (ideMode === 'playground') {
      void persistFreePracticeProject({ files: nextFiles });
    }
  };

  const handleNewFile = () => {
    if (ideMode === 'playground') {
      const ext = languageExtension(lang);
      const nextMain = `main.${ext}`;
      const newProjId = `proj_${Date.now()}`;
      const newProjName = `${topic || selectedSubjectCode} Sandbox`;
      setProjectId(newProjId);
      setProjectName(newProjName);
      setWorkspaceFiles([{ name: nextMain, content: '' }]);
      setFileName(nextMain);
      setCode('');
      hasUserEditedRef.current = false;
    } else {
      setCode('');
      setFileName(`main.${languageExtension(lang)}`);
    }
    setTerminalLogs([]);
    setTestResults(null);
    setAwardedMarks(null);
    setSubmissionReceipt(null);
    setOpenMenu(null);
    showToast('New CodeArena file created');
  };

  const handleOpenFile = () => {
    fileInputRef.current?.click();
    setOpenMenu(null);
  };

  const handleFileSelected = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const loadedCode = String(reader.result || '');
      hasUserEditedRef.current = true;
      const nextFiles = buildSyncedFiles(loadedCode, file.name);
      setWorkspaceFiles(nextFiles);
      setCode(loadedCode);
      setFileName(file.name);
      showToast(`${file.name} opened`);
      if (ideMode === 'playground') {
        void persistFreePracticeProject({ files: nextFiles });
      }
    };
    reader.readAsText(file);
    event.target.value = '';
  };

  const handleSaveFile = async () => {
    hasUserEditedRef.current = true;
    const nextFiles = buildSyncedFiles();
    setWorkspaceFiles(nextFiles);
    setOpenMenu(null);
    if (ideMode === 'playground') {
      await persistFreePracticeProject({
        files: nextFiles,
        notifyToast: `Saved "${projectName}" to Recent Projects`,
      });
    } else {
      setDraftStatus('saved');
      showToast(`${fileName} saved`);
    }
  };

  const handleStartHeaderRename = () => {
    setDraftProjectTitle(projectName);
    setIsRenamingTitle(true);
    window.setTimeout(() => {
      renameTitleInputRef.current?.focus();
      renameTitleInputRef.current?.select();
    }, 10);
  };

  const handleCancelHeaderRename = () => {
    setIsRenamingTitle(false);
    setDraftProjectTitle('');
  };

  const handleConfirmHeaderRename = async () => {
    const trimmed = draftProjectTitle.trim();
    if (!trimmed) {
      showToast('Project name cannot be empty.');
      renameTitleInputRef.current?.focus();
      return;
    }
    if (trimmed === projectName) {
      handleCancelHeaderRename();
      return;
    }
    setRenamingBusy(true);
    try {
      setProjectName(trimmed);
      if (ideMode === 'playground') {
        const currentFiles = buildSyncedFiles();
        let renamed: PracticeProject;
        try {
          renamed = await practiceProjectsService.renameProject(projectId, trimmed, user?.id);
        } catch {
          await persistFreePracticeProject({ name: trimmed, files: currentFiles });
          renamed = {
            id: projectId,
            projectName: trimmed,
            subjectCode: selectedSubjectCode,
            subjectName: subjectName || 'Programming Lab',
            topic: topic || 'Free Practice',
            language: lang,
            languageLabel: getLanguageLabel(lang),
            files: currentFiles,
            lastModified: new Date().toISOString(),
          };
        }
        onProjectSaved?.(renamed);
        showToast(`Renamed project to "${trimmed}"`);
      }
      setIsRenamingTitle(false);
      setDraftProjectTitle('');
    } finally {
      setRenamingBusy(false);
    }
  };

  const handleSaveAs = async () => {
    const requested = window.prompt('Save project as:', projectName || fileName);
    if (!requested?.trim()) return;
    const raw = requested.trim();
    const isFileLike = /\.[a-z0-9]{1,6}$/i.test(raw);
    const nextProjectName = isFileLike ? raw.replace(/\.[^.]+$/, '') : raw;
    const nextFileName = isFileLike ? raw : fileName;
    const nextFiles = isFileLike
      ? workspaceFiles.map((f) => (f.name === fileName ? { name: nextFileName, content: code } : f))
      : buildSyncedFiles();
    const nextProjectId = `proj_${Date.now()}`;

    hasUserEditedRef.current = true;
    setProjectId(nextProjectId);
    setProjectName(nextProjectName);
    setFileName(nextFileName);
    setWorkspaceFiles(nextFiles);
    setOpenMenu(null);

    if (ideMode === 'playground') {
      await persistFreePracticeProject({
        id: nextProjectId,
        name: nextProjectName,
        files: nextFiles,
        notifyToast: `Saved "${nextProjectName}" to Recent Projects`,
      });
    } else {
      showToast(`${nextFileName} saved`);
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        handleSaveFile();
      }
      if ((event.ctrlKey || event.metaKey) && event.key === '`') {
        event.preventDefault();
        setTerminalWindowState((prev) => (prev === 'closed' || prev === 'minimized' ? 'normal' : 'closed'));
      }
      if (event.key === 'Escape') {
        if (openMenu) {
          setOpenMenu(null);
        } else if (ideWindowState === 'maximized') {
          setIdeWindowState('normal');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openMenu, ideWindowState, code, fileName, lang]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  useEffect(() => {
    if (!activeProject) return;
    const files =
      activeProject.files && activeProject.files.length > 0
        ? activeProject.files
        : [{ name: `main.${languageExtension(activeProject.language)}`, content: '' }];
    hasUserEditedRef.current = true;
    setProjectId(activeProject.id);
    setProjectName(activeProject.projectName);
    setSelectedSubjectCode(activeProject.subjectCode || initialSubjectCode);
    setLang(activeProject.language || 'python');
    setWorkspaceFiles(files);
    setFileName(files[0].name);
    setCode(files[0].content);
    setTestResults(null);
    setAwardedMarks(null);
    setSubmissionReceipt(null);
  }, [activeProject?.id]);

  useEffect(() => {
    if (activeProject?.projectName && activeProject.projectName !== projectName) {
      setProjectName(activeProject.projectName);
    }
  }, [activeProject?.projectName]);

  // Load subjects and problems
  useEffect(() => {
    judgeService.getSubjects().then(subjs => {
      setSubjects(subjs);
      const currentSubj = subjs.find(s => s.code === selectedSubjectCode) || subjs[0];
      if (currentSubj) {
        const targetLang = (currentSubj.primaryLanguage || 'python') as SupportedLanguage;
        if (!activeProject && !hasUserEditedRef.current && targetLang !== lang) {
          const nextFile = updateFileNameForLanguage(targetLang);
          const boilerplate = PLAYGROUND_BOILERPLATES[targetLang] || PLAYGROUND_BOILERPLATES.python;
          setLang(targetLang);
          setCode(boilerplate);
          setWorkspaceFiles([{ name: nextFile, content: boilerplate }]);
        }
        loadProblemsForSubject(currentSubj.id, targetLang, Boolean(activeProject));
      }
    });
  }, []);

  useEffect(() => {
    if (initialSubjectCode && initialSubjectCode !== selectedSubjectCode && subjects.length > 0 && !activeProject) {
      handleSubjectChange(initialSubjectCode);
    }
  }, [initialSubjectCode, subjects.length]);

  useEffect(() => {
    if (forcedMode && forcedMode !== ideMode) {
      handleSwitchMode(forcedMode);
    }
  }, [forcedMode]);

  const restoreDraft = async (problemId?: string, expectedLang: SupportedLanguage = lang) => {
    try {
      const draft = await codeArenaApi.drafts({ semester: '2026', subjectCode: selectedSubjectCode, problemId, language: expectedLang });
      if (draft?.code && !hasUserEditedRef.current) {
        const looksPython = /\bdef\s+solve\b|\bimport\s+sys\b|print\(f"/.test(draft.code);
        if (expectedLang !== 'python' && looksPython) {
          return;
        }
        setCode(draft.code);
        setDraftStatus('saved');
      }
    } catch { setDraftStatus('offline'); }
  };

  // Live Active Student Session Heartbeat & Practice Time Log Ledger (synced via /api/codearena/telemetry)
  const telemetrySessionIdRef = useRef<string>(`PRAC_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const practiceStartedAtRef = useRef<number>(Date.now());
  const sessionStartedIsoRef = useRef<string>(new Date().toISOString());
  const practiceRunsCountRef = useRef<number>(0);
  const practicePassedRunsRef = useRef<number>(0);
  const practiceTestPassRateRef = useRef<number | null>(null);
  const passedTestsCountRef = useRef<number>(0);
  const totalTestsCountRef = useRef<number>(0);
  const activeTypingSecondsRef = useRef<number>(0);
  const idleSecondsRef = useRef<number>(0);
  const matchedSubjForLog = subjects.find((s) => s.code === selectedSubjectCode);
  const isStudentActor = !user?.role || user.role === 'STUDENT';
  const telemetryLatestRef = useRef({
    lang,
    subjectCode: selectedSubjectCode,
    subjectName: matchedSubjForLog?.name || subjectName || '',
    school: matchedSubjForLog?.school || 'School of Engineering (MCA / CS)',
    topic: selectedProblem?.title || projectName,
    ideMode,
    code,
    activeSeconds: 0,
    usn: (user as any)?.usn || (user as any)?.rollNumber || user?.id || '24MCA003',
    name: user?.name || 'Student',
    isStudent: isStudentActor,
  });
  telemetryLatestRef.current = {
    lang,
    subjectCode: selectedSubjectCode,
    subjectName: matchedSubjForLog?.name || subjectName || '',
    school: matchedSubjForLog?.school || 'School of Engineering (MCA / CS)',
    topic: ideMode === 'assignment' && selectedProblem ? selectedProblem.title : projectName,
    ideMode,
    code,
    activeSeconds: Math.max(activeTypingSecondsRef.current, Math.round((Date.now() - practiceStartedAtRef.current) / 1000) - idleSecondsRef.current),
    usn: (user as any)?.usn || (user as any)?.rollNumber || user?.id || '24MCA003',
    name: user?.name || 'Student',
    isStudent: isStudentActor,
  };

  const buildPracticeLogEntry = (status: 'In Progress' | 'Completed'): PracticeModeSessionLog => {
    const cur = telemetryLatestRef.current;
    const activeSec = Math.max(1, activeTypingSecondsRef.current || cur.activeSeconds);
    const idleSec = Math.max(0, idleSecondsRef.current);
    const totalSec = activeSec + idleSec;
    const activeRatio = totalSec > 0 ? Math.min(100, Math.max(0, Math.round((activeSec / totalSec) * 100))) : 100;
    const practiceMode = cur.ideMode === 'assignment' ? 'AI Practice' : 'Free Practice';
    return {
      id: telemetrySessionIdRef.current,
      studentName: cur.name,
      studentUsn: cur.usn,
      subjectCode: cur.subjectCode,
      subjectName: cur.subjectName,
      school: cur.school,
      practiceMode,
      language: cur.lang,
      topicOrProject: cur.topic,
      stationId: practiceMode === 'AI Practice' ? 'AI Studio' : 'Free Sandbox',
      timeSpentSeconds: activeSec,
      activeSeconds: activeSec,
      idleSeconds: idleSec,
      runsCount: practiceRunsCountRef.current,
      passedTests: passedTestsCountRef.current,
      totalTests: totalTestsCountRef.current,
      testPassRate: practiceTestPassRateRef.current,
      activeTypingRatio: activeRatio,
      status,
      sessionStartedAt: sessionStartedIsoRef.current,
      timestamp: new Date().toISOString(),
    };
  };

  useEffect(() => {
    if (!telemetryLatestRef.current.isStudent) return;
    const sendEndKeepalive = () => {
      try {
        if (practiceRunsCountRef.current > 0 || telemetryLatestRef.current.activeSeconds >= 2) {
          practiceLogsService.saveSessionLogKeepalive(buildPracticeLogEntry('Completed'));
        } else {
          void fetch(`${CODEARENA_API_BASE}/api/codearena/active-sessions/end`, {
            method: 'POST',
            headers: getCodeArenaAuthHeaders(),
            body: JSON.stringify({ sessionId: telemetrySessionIdRef.current }),
            keepalive: true,
          });
        }
      } catch {}
    };

    void practiceLogsService.saveSessionLog(buildPracticeLogEntry('In Progress'));

    const hbTimer = window.setInterval(() => {
      void practiceLogsService.saveSessionLog(buildPracticeLogEntry('In Progress'));
    }, 10_000);

    window.addEventListener('pagehide', sendEndKeepalive);
    window.addEventListener('beforeunload', sendEndKeepalive);
    return () => {
      window.clearInterval(hbTimer);
      window.removeEventListener('pagehide', sendEndKeepalive);
      window.removeEventListener('beforeunload', sendEndKeepalive);
      sendEndKeepalive();
    };
  }, []);

  useEffect(() => {
    if (!telemetryLatestRef.current.isStudent) return;
    void practiceLogsService.saveSessionLog(buildPracticeLogEntry('In Progress'));
  }, [lang, selectedSubjectCode, selectedProblem?.title, projectName, ideMode]);

  useEffect(() => {
    const timer = window.setTimeout(async () => {
      if (!code.trim()) return;
      setDraftStatus('saving');
      try {
        await codeArenaApi.saveDraft({ semester: '2026', subjectCode: selectedSubjectCode, problemId: ideMode === 'assignment' ? selectedProblem?.id : undefined, language: lang, code });
        if (ideMode === 'playground' && hasUserEditedRef.current) {
          await persistFreePracticeProject({ files: buildSyncedFiles(code, fileName) });
        } else {
          setDraftStatus('saved');
        }
      } catch {
        if (ideMode === 'playground' && hasUserEditedRef.current) {
          await persistFreePracticeProject({ files: buildSyncedFiles(code, fileName) });
        } else {
          setDraftStatus('offline');
        }
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [code, selectedSubjectCode, selectedProblem?.id, lang, ideMode, fileName, projectName, topic]);

  const loadProblemsForSubject = async (
    subjectId: string,
    preferredLang: SupportedLanguage,
    skipDraftRestore = false
  ) => {
    const probs = await judgeService.getProblems(subjectId);
    setProblems(probs);
    if (probs.length > 0) {
      setSelectedProblem(probs[0]);
      if (!skipDraftRestore) {
        restoreDraft(ideMode === 'assignment' ? probs[0].id : undefined, preferredLang);
      }
      if (ideMode === 'assignment') {
        setCode(probs[0].starterCodes[preferredLang] || PLAYGROUND_BOILERPLATES[preferredLang] || '');
      }
    }
  };

  const handleSubjectChange = (newCode: string) => {
    setSelectedSubjectCode(newCode);
    const targetSubj = subjects.find(s => s.code === newCode);
    if (targetSubj) {
      const targetLang = (targetSubj.primaryLanguage || 'python') as SupportedLanguage;
      setLang(targetLang);
      const nextFile = updateFileNameForLanguage(targetLang);
      const boilerplate = PLAYGROUND_BOILERPLATES[targetLang] || PLAYGROUND_BOILERPLATES.python;
      hasUserEditedRef.current = false;
      setCode(boilerplate);
      setWorkspaceFiles([{ name: nextFile, content: boilerplate }]);
      loadProblemsForSubject(targetSubj.id, targetLang, ideMode === 'playground');
      setTestResults(null);
      setAwardedMarks(null);
      setSubmissionReceipt(null);
    }
  };

  const handleProblemChange = (probId: string) => {
    const prob = problems.find(p => p.id === probId);
    if (prob) {
      setSelectedProblem(prob);
      setCode(prob.starterCodes[lang] || '');
      setTestResults(null);
      setAwardedMarks(null);
      setSubmissionReceipt(null);
    }
  };

  const handleLangChange = (newLang: SupportedLanguage) => {
    setLang(newLang);
    const nextFile = updateFileNameForLanguage(newLang);
    if (ideMode === 'playground') {
      const boilerplate = PLAYGROUND_BOILERPLATES[newLang];
      setCode(boilerplate);
      setWorkspaceFiles([{ name: nextFile, content: boilerplate }]);
    } else if (selectedProblem) {
      setCode(selectedProblem.starterCodes[newLang] || PLAYGROUND_BOILERPLATES[newLang]);
    }
  };

  const handleResetBoilerplate = () => {
    if (ideMode === 'playground') {
      const boilerplate = PLAYGROUND_BOILERPLATES[lang];
      setCode(boilerplate);
      setWorkspaceFiles((prev) => prev.map((f) => (f.name === fileName ? { ...f, content: boilerplate } : f)));
    } else if (selectedProblem) {
      setCode(selectedProblem.starterCodes[lang] || PLAYGROUND_BOILERPLATES[lang]);
    }
    showToast('Code editor reset to official boilerplate template.');
  };

  // Switch between Playground and Assignment modes
  const handleSwitchMode = (mode: 'playground' | 'assignment') => {
    setIdeMode(mode);
    if (mode === 'playground') {
      setCode(PLAYGROUND_BOILERPLATES[lang]);
    } else if (selectedProblem) {
      setCode(selectedProblem.starterCodes[lang] || PLAYGROUND_BOILERPLATES[lang]);
    }
  };

  // Interactive Terminal Handlers & Streaming Session Ref
  const activeSessionRef = useRef<InteractiveSession | null>(null);

  const handleSendTerminalInput = (inputVal: string) => {
    const appendTerminal = (type: TerminalLogEntry['type'], text: string) => {
      setTerminalLogs((prev) => [
        ...prev,
        { id: `${type}_${Date.now()}_${Math.random()}`, type, text },
      ]);
    };

    if (isTerminalRunning && activeSessionRef.current) {
      appendTerminal('stdin', inputVal);
      activeSessionRef.current.sendInput(inputVal);
      if (isWaitingForInput) {
        setIsWaitingForInput(false);
        setInputPromptText('');
      }
      if (pendingInputResolverRef.current) {
        const resolve = pendingInputResolverRef.current;
        pendingInputResolverRef.current = null;
        resolve(inputVal);
      }
      return;
    }

    if (isWaitingForInput && pendingInputResolverRef.current) {
      appendTerminal('stdin', inputVal);
      setIsWaitingForInput(false);
      setInputPromptText('');
      const resolve = pendingInputResolverRef.current;
      pendingInputResolverRef.current = null;
      resolve(inputVal);
      return;
    }

    const trimmed = inputVal.trim();
    appendTerminal('prompt', `student@codearena:${shellCwd}$ ${trimmed}`);
    if (!trimmed) return;

    // 1. Clear
    if (trimmed === 'clear') {
      setTerminalLogs([]);
      return;
    }

    // 2. Help
    if (trimmed === 'help') {
      appendTerminal(
        'system',
        [
          'Supported Shell & Compiler Commands:',
          '  ls, ls -la               List workspace files & directories',
          '  pwd                      Print working directory',
          '  cat <filename>           Print contents of a file',
          '  touch <filename>         Create an empty file in Explorer',
          '  rm <filename>            Remove a file from Explorer',
          '  mkdir <dir> / cd <dir>   Create or navigate workspace directory',
          '  clear                    Clear terminal output',
          '  python3 <file.py>        Execute Python file',
          '  javac Main.java && java Main   Compile & run Java file',
          '  gcc main.c -o main && ./main   Compile & run C17 file',
          '  g++ main.cpp -o main && ./main Compile & run C++ 20 file',
          '  node <file.js>           Execute Node.js file',
          '  php <file.php>           Execute PHP 8.3 script',
          '  Rscript <file.R>         Execute R script',
          '  run                      Run currently active editor file',
          'Tip: append "<<< <stdin>" to supply inline stdin (e.g. python3 main.py <<< "Arjun 5")',
        ].join('\n') + '\n'
      );
      return;
    }

    // 3. pwd
    if (trimmed === 'pwd') {
      const virtualPwd =
        shellCwd === '~/workspace'
          ? '/home/student/codearena-workspace'
          : `/home/student/codearena-workspace/${shellCwd.replace(/^~\/workspace\/?/, '')}`;
      appendTerminal('stdout', `${virtualPwd}\n`);
      return;
    }

    // 4. ls / ls -la
    if (trimmed === 'ls' || trimmed === 'ls -la' || trimmed === 'ls -l' || trimmed === 'll') {
      const synced = buildSyncedFiles();
      if (trimmed === 'ls') {
        const items = [...vfsDirs.map((d) => `${d}/`), ...synced.map((f) => f.name)];
        appendTerminal('stdout', `${items.join('  ')}\n`);
      } else {
        const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const dirLines = vfsDirs.map((d) => `drwxr-xr-x 2 student student   4096 ${nowStr} ${d}/`);
        const fileLines = synced.map(
          (f) => `-rw-r--r-- 1 student student ${String(f.content.length).padStart(6, ' ')} ${nowStr} ${f.name}`
        );
        appendTerminal('stdout', `total ${dirLines.length + fileLines.length}\n${[...dirLines, ...fileLines].join('\n')}\n`);
      }
      return;
    }

    // 5. mkdir <dir>
    if (trimmed.startsWith('mkdir ')) {
      const dir = trimmed.slice(6).trim().replace(/\/+$/, '');
      if (!dir) {
        appendTerminal('stderr', 'mkdir: missing operand\n');
      } else if (vfsDirs.includes(dir)) {
        appendTerminal('stderr', `mkdir: cannot create directory '${dir}': File exists\n`);
      } else {
        setVfsDirs((prev) => [...prev, dir]);
      }
      return;
    }

    // 6. cd <dir>
    if (trimmed === 'cd' || trimmed.startsWith('cd ')) {
      const target = trimmed.slice(2).trim();
      if (!target || target === '~' || target === '~/workspace' || target === '/') {
        setShellCwd('~/workspace');
      } else if (target === '..') {
        setShellCwd('~/workspace');
      } else {
        const cleanTarget = target.replace(/\/+$/, '');
        if (vfsDirs.includes(cleanTarget)) {
          setShellCwd(`~/workspace/${cleanTarget}`);
        } else {
          appendTerminal('stderr', `bash: cd: ${cleanTarget}: No such directory\n`);
        }
      }
      return;
    }

    // 7. cat <filename>
    if (trimmed.startsWith('cat ')) {
      const target = trimmed.slice(4).trim();
      const found = buildSyncedFiles().find((f) => f.name === target);
      if (!found) {
        appendTerminal('stderr', `cat: ${target}: No such file in workspace\n`);
      } else {
        appendTerminal('stdout', `${found.content}\n`);
      }
      return;
    }

    // 8. touch <filename>
    if (trimmed.startsWith('touch ')) {
      const target = trimmed.slice(6).trim();
      if (!target) {
        appendTerminal('stderr', 'touch: missing file operand\n');
        return;
      }
      const synced = buildSyncedFiles();
      if (!synced.some((f) => f.name === target)) {
        const nextFiles = [...synced, { name: target, content: '' }];
        hasUserEditedRef.current = true;
        setWorkspaceFiles(nextFiles);
        setFileName(target);
        setCode('');
        showToast(`Created ${target}`);
      }
      return;
    }

    // 9. rm <filename>
    if (trimmed.startsWith('rm ')) {
      const target = trimmed.slice(3).trim().replace(/^-f\s+/, '');
      const synced = buildSyncedFiles();
      if (!synced.some((f) => f.name === target)) {
        appendTerminal('stderr', `rm: cannot remove '${target}': No such file\n`);
        return;
      }
      if (synced.length <= 1) {
        appendTerminal('stderr', `rm: cannot remove '${target}': Workspace must keep at least 1 active file\n`);
        return;
      }
      handleRemoveWorkspaceFile(target);
      appendTerminal('system', `Removed ${target}\n`);
      return;
    }

    // 10. Compiler & runtime execution commands (supports `<<< "..."`, `echo "..." | cmd`, `;`, and `&&` chains)
    const normalizedInput = trimmed.replace(/\u00a0/g, ' ').replace(/;+\s*$/, '').trim();
    let execCmd = normalizedInput;
    let inlineStdin = customStdin;

    const hereIdx = normalizedInput.indexOf('<<<');
    if (hereIdx !== -1) {
      execCmd = normalizedInput.slice(0, hereIdx).trim();
      inlineStdin = normalizedInput
        .slice(hereIdx + 3)
        .trim()
        .replace(/^["']([\s\S]*)["']$/, '$1')
        .replace(/\\n/g, '\n');
    } else {
      const pipeEchoMatch = normalizedInput.match(/^echo\s+(?:-e\s+)?(["']?)([\s\S]*?)\1\s*\|\s*([\s\S]+)$/);
      if (pipeEchoMatch) {
        inlineStdin = pipeEchoMatch[2].replace(/\\n/g, '\n');
        execCmd = pipeEchoMatch[3].trim();
      }
    }

    const resolveRunTarget = (): { targetLang: SupportedLanguage; targetFile: string } | null => {
      const segments = execCmd.split(/\s*(?:&&|;)\s*/).map((s) => s.trim()).filter(Boolean);
      const firstSeg = segments[0] || execCmd;
      const allSegs = segments.join(' && ');

      if (execCmd === 'run') {
        return { targetLang: lang, targetFile: fileName };
      }
      if (/^(?:g\+\+|clang\+\+)\b/.test(firstSeg) || /\b(?:g\+\+|clang\+\+)\s+/.test(allSegs)) {
        const cppMatch = allSegs.match(/([A-Za-z0-9_.-]+\.(?:cpp|cc|cxx|C))\b/);
        return { targetLang: 'cpp', targetFile: cppMatch ? cppMatch[1] : fileName };
      }
      if (/^(?:gcc|clang)\b/.test(firstSeg) || /\b(?:gcc|clang)\s+/.test(allSegs)) {
        const cMatch = allSegs.match(/([A-Za-z0-9_.-]+\.c)\b/i);
        return { targetLang: 'c', targetFile: cMatch ? cMatch[1] : fileName };
      }
      if (/^javac\b/.test(firstSeg) || /^java\b/.test(firstSeg) || /\bjavac\s+/.test(allSegs)) {
        const fMatch = allSegs.match(/([A-Za-z0-9_.-]+\.java)\b/);
        const classMatch = allSegs.match(/\bjava\s+(?:-[^\s]+\s+)*([A-Za-z_][A-Za-z0-9_]*)\b/);
        const resolved = fMatch ? fMatch[1] : classMatch ? `${classMatch[1]}.java` : fileName;
        return { targetLang: 'java', targetFile: resolved };
      }
      if (/^(?:python3?|py)\s+/.test(firstSeg) || /^(?:python3?|py)$/.test(firstSeg)) {
        const pyMatch = allSegs.match(/([A-Za-z0-9_.-]+\.py)\b/);
        return { targetLang: 'python', targetFile: pyMatch ? pyMatch[1] : fileName };
      }
      if (/^(?:node|nodejs)\b/.test(firstSeg)) {
        const jsMatch = allSegs.match(/([A-Za-z0-9_.-]+\.(?:js|mjs|cjs))\b/);
        return { targetLang: 'javascript', targetFile: jsMatch ? jsMatch[1] : fileName };
      }
      if (/^php\b/.test(firstSeg)) {
        const phpMatch = allSegs.match(/([A-Za-z0-9_.-]+\.php)\b/i);
        return { targetLang: 'php', targetFile: phpMatch ? phpMatch[1] : fileName };
      }
      if (/^(?:rscript|r)\b/i.test(firstSeg)) {
        const rMatch = allSegs.match(/([A-Za-z0-9_.-]+\.r)\b/i);
        return { targetLang: 'r', targetFile: rMatch ? rMatch[1] : fileName };
      }
      if (/^sqlite3?\b/.test(firstSeg)) {
        const sqlMatch = allSegs.match(/([A-Za-z0-9_.-]+\.sql)\b/i);
        return { targetLang: 'sql', targetFile: sqlMatch ? sqlMatch[1] : fileName };
      }
      if (/^(?:open|html)\b/.test(firstSeg) || /\.html?\b/i.test(firstSeg)) {
        const htmlMatch = allSegs.match(/([A-Za-z0-9_.-]+\.html?)\b/i);
        return { targetLang: 'html', targetFile: htmlMatch ? htmlMatch[1] : fileName };
      }
      if (/^(?:\.[\\/])?(?:main|a\.out)(?:\.exe)?$/i.test(firstSeg)) {
        return { targetLang: lang === 'cpp' ? 'cpp' : 'c', targetFile: fileName };
      }
      return null;
    };

    const matchRun = resolveRunTarget();
    if (matchRun) {
      const synced = buildSyncedFiles();
      const targetObj =
        synced.find((f) => f.name.toLowerCase() === matchRun.targetFile.toLowerCase()) ||
        synced.find((f) => f.name === fileName) ||
        synced[0];
      void handleExecutePlayground({
        overrideLang: matchRun.targetLang,
        overrideCode: targetObj?.content ?? code,
        overrideStdin: inlineStdin,
        skipPromptEcho: true,
      });
      return;
    }

    appendTerminal(
      'stderr',
      `bash: ${trimmed}: command not found. Type 'help' to list supported commands.\n`
    );
  };

  const handleStopExecution = () => {
    isCancelledRef.current = true;
    if (activeSessionRef.current) {
      activeSessionRef.current.stop();
      activeSessionRef.current = null;
    }
    if (pendingInputResolverRef.current) {
      pendingInputResolverRef.current('');
      pendingInputResolverRef.current = null;
    }
    setIsWaitingForInput(false);
    setIsTerminalRunning(false);
    setRunning(false);
    setTerminalLogs(prev => [
      ...prev,
      { id: `stop_${Date.now()}`, type: 'stderr', text: '^C\n[Process terminated by user SIGINT]\n' }
    ]);
  };

  // Run in Open Playground / Terminal
  const handleExecutePlayground = async (opts?: {
    overrideLang?: SupportedLanguage;
    overrideCode?: string;
    overrideStdin?: string;
    skipPromptEcho?: boolean;
  }) => {
    if (activeSessionRef.current) {
      await activeSessionRef.current.stop();
      activeSessionRef.current = null;
    }

    const activeLang = opts?.overrideLang || lang;
    const activeCode = opts?.overrideCode !== undefined ? opts.overrideCode : code;
    const activeStdin = opts?.overrideStdin !== undefined ? opts.overrideStdin : customStdin;

    if (activeLang === 'html' || activeLang === 'css' || /\.(html?|css)$/i.test(fileName)) {
      setPreviewMode('preview');
      setPreviewRunKey((prev) => prev + 1);
    }

    setRunning(true);
    setIsTerminalRunning(true);
    isCancelledRef.current = false;

    const runCmd =
      activeLang === 'python'
        ? `python3 ${fileName}`
        : activeLang === 'javascript'
        ? `node ${fileName}`
        : activeLang === 'java'
        ? `javac ${fileName} && java Main`
        : activeLang === 'c'
        ? `gcc ${fileName} -o main && ./main`
        : activeLang === 'cpp'
        ? `g++ ${fileName} -o main && ./main`
        : activeLang === 'php'
        ? `php ${fileName}`
        : activeLang === 'r'
        ? `Rscript ${fileName}`
        : activeLang === 'sql'
        ? `sqlite3 < ${fileName}`
        : `./run ${fileName}`;

    if (!opts?.skipPromptEcho) {
      setTerminalLogs(prev => [
        ...prev,
        { id: `run_${Date.now()}`, type: 'prompt', text: `student@codearena:${shellCwd}$ ${runCmd}` }
      ]);
    }

    const handleOutput = (chunk: string, isError: boolean = false) => {
      if (isCancelledRef.current) return;
      setTerminalLogs(prev => [
        ...prev,
        { id: `out_${Date.now()}_${Math.random()}`, type: isError ? 'stderr' : 'stdout', text: chunk }
      ]);
    };

    const handlePromptInput = async (promptMsg: string): Promise<string> => {
      if (isCancelledRef.current) return '';
      setIsWaitingForInput(true);
      setInputPromptText(promptMsg);
      return new Promise<string>((resolve) => {
        pendingInputResolverRef.current = resolve;
      });
    };

    const handleExit = (exitCode: number, timeMs: number, meta?: ExecutionRuntimeMeta) => {
      setRunning(false);
      setIsTerminalRunning(false);
      setIsWaitingForInput(false);
      activeSessionRef.current = null;
      setExecutionMetrics({ timeMs, exitCode });
      if (meta) {
        setExecutionRuntimeMeta(meta);
      }
      practiceRunsCountRef.current += 1;
      if (exitCode === 0) practicePassedRunsRef.current += 1;
      if (ideMode === 'assignment') {
        passedTestsCountRef.current += exitCode === 0 ? 1 : 0;
        totalTestsCountRef.current += 1;
        practiceTestPassRateRef.current = Math.round((passedTestsCountRef.current / totalTestsCountRef.current) * 100);
      } else {
        // Free Practice scratchpad runs have 0 test cases; keep null (N/A) so they don't skew accuracy
        practiceTestPassRateRef.current = null;
      }
      if (telemetryLatestRef.current.isStudent) {
        void practiceLogsService.saveSessionLog(buildPracticeLogEntry('In Progress'));
      }
      onPracticeRunTelemetry?.({
        kind: 'playground',
        code: activeCode,
        language: activeLang,
        passed: exitCode === 0,
        errorKind: exitCode === 0 ? null : 'RUNTIME',
        timestamp: Date.now(),
      });
      setTerminalLogs(prev => [
        ...prev,
        {
          id: `done_${Date.now()}`,
          type: 'system',
          text: `[Process completed with exit code ${exitCode} in ${timeMs}ms]\n`
        }
      ]);
    };

    try {
      const session = await CodeExecutionService.startInteractiveSession(
        activeLang,
        activeCode,
        activeStdin,
        handleOutput,
        handlePromptInput,
        handleExit
      );
      activeSessionRef.current = session;
    } catch (e: any) {
      handleOutput(`Execution Error: ${e.message || String(e)}\n`, true);
      handleExit(1, 0);
    }
  };

  // Run in Assignment / Test Suite Mode
  const handleExecuteAssignment = async () => {
    if (!selectedProblem) return;
    setRunning(true);
    setIsTerminalRunning(true);

    setTerminalLogs(prev => [
      ...prev,
      { id: `test_init_${Date.now()}`, type: 'prompt', text: `chanakya@sandbox:~$ ./cu_test_runner --problem=${selectedProblem.id} --lang=${lang}` },
      { id: `test_msg_${Date.now()}`, type: 'system', text: `[Ephemeral gVisor Container Sandboxed Runner]\nEvaluating code against test cases...\n` }
    ]);

    try {
      const results = await onRunCode(lang, code, selectedProblem.id);
      setTestResults(results);

      // Stream each test case verdict to terminal
      for (const r of results) {
        const tcId = r.id || (r as any).testCaseId || `tc_${r.testCaseNumber || 1}_${Date.now()}`;
        const tcNum = r.testCaseNumber || 1;
        const verdict = r.verdict || (r as any).status || (r.passed ? 'ACCEPTED' : 'FAILED');
        const timeMs = r.executionTimeMs ?? (r as any).timeMs ?? (r as any).durationMs ?? (r as any).executionTime ?? 0;
        const isPassed = Boolean(r.passed ?? (verdict === 'ACCEPTED' || (verdict as string) === 'PASSED'));

        setTerminalLogs(prev => [
          ...prev,
          {
            id: `tc_stream_${tcId}_${Date.now()}`,
            type: isPassed ? 'stdout' : 'stderr',
            text: `  Case #${tcNum} [${r.isHidden ? 'Hidden Evaluation' : 'Sample Case'}] -> ${verdict} (${timeMs}ms)\n`
          }
        ]);
      }

      // Compute Marks if counted for marks
      const passedCount = results.filter(r => Boolean(r.passed ?? (r.verdict === 'ACCEPTED' || (r as any).status === 'PASSED' || (r as any).status === 'ACCEPTED'))).length;
      const totalCases = results.length || 1;
      const allPassed = passedCount === totalCases;
      practiceRunsCountRef.current += 1;
      passedTestsCountRef.current += passedCount;
      totalTestsCountRef.current += totalCases;
      practiceTestPassRateRef.current = Math.round((passedCount / totalCases) * 100);
      if (telemetryLatestRef.current.isStudent) {
        void practiceLogsService.saveSessionLog(buildPracticeLogEntry('In Progress'));
      }
      const failedCase = results.find(r => !Boolean(r.passed ?? (r.verdict === 'ACCEPTED' || (r as any).status === 'PASSED' || (r as any).status === 'ACCEPTED')));
      const errText = String(failedCase?.errorMessage || (failedCase as any)?.stderr || '').toLowerCase();
      const inferredErrorKind: 'SYNTAX' | 'RUNTIME' | 'LOGIC' | null = allPassed
        ? null
        : errText.includes('syntax') || errText.includes('parse') || errText.includes('indent')
        ? 'SYNTAX'
        : errText.includes('error') || errText.includes('exception') || errText.includes('traceback')
        ? 'RUNTIME'
        : 'LOGIC';
      onPracticeRunTelemetry?.({
        kind: 'assignment',
        code,
        language: lang,
        passed: allPassed,
        errorKind: inferredErrorKind,
        timestamp: Date.now(),
      });
      let calculatedMarks = Math.round((passedCount / totalCases) * 10 * 10) / 10;

      if (isCountedForMarks) {
        try {
          const submission = await judgeService.submitCode(selectedProblem.id, lang, code);
          if (submission && typeof submission.marks === 'number' && submission.marks > 0) {
            calculatedMarks = submission.marks;
          }
          setSubmissionReceipt(submission?.submissionId || `CU-SUB-${Date.now()}`);
          setLastSubmissionQuality(submission?.quality?.score ?? null);
        } catch {
          setSubmissionReceipt(`CU-SUB-${Date.now()}`);
        }
        setAwardedMarks(calculatedMarks);
        setTerminalLogs(prev => [
          ...prev,
          {
            id: `tc_summary_${Date.now()}`,
            type: allPassed ? 'stdout' : 'stderr',
            text: `\n[VERDICT]: ${passedCount}/${totalCases} Test Cases Passed. Marks Awarded: ${calculatedMarks} / 10\n`
          }
        ]);
      } else {
        setTerminalLogs(prev => [
          ...prev,
          {
            id: `tc_summary_${Date.now()}`,
            type: allPassed ? 'stdout' : 'stderr',
            text: `\n[VERDICT]: ${passedCount}/${totalCases} Test Cases Passed (Practice Mode).\n`
          }
        ]);
      }
    } finally {
      setRunning(false);
      setIsTerminalRunning(false);
    }
  };

  const handleSubmitToGradebook = () => {
    if (awardedMarks === null) return;
    
    unifiedAcademicService.recordLabSubmission({
      id: submissionReceipt || `CU-SUB-${Date.now()}`,
      usn: user?.employeeId || '1CU23CS001',
      studentName: user?.name || 'Aarav Sharma',
      courseCode: selectedSubjectCode === 'PRG301' ? 'CS301' : selectedSubjectCode,
      problemTitle: selectedProblem?.title || 'Lab Problem',
      awardedMarks: awardedMarks || 10,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });

    showToast(`Submission ${submissionReceipt} officially recorded! ${awardedMarks}/10 marks dispatched to FA-2 Continuous Lab Evaluation.`);
  };

  // Keystroke timer
  const handleCodeChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    hasUserEditedRef.current = true;
    setCode(val);
    setWorkspaceFiles((prev) => {
      const exists = prev.some((f) => f.name === fileName);
      if (!exists) return [...prev, { name: fileName, content: val }];
      return prev.map((f) => (f.name === fileName ? { ...f, content: val } : f));
    });
    setLastKeystrokeTime(Date.now());
  };

  // Active Coding Timer (paused when session is closed)
  useEffect(() => {
    if (ideWindowState === 'closed') return;

    const timer = setInterval(() => {
      const now = Date.now();
      const isTypingRecently = now - lastKeystrokeTime < 60000;
      setIsActiveTyping(isTypingRecently);
      if (isTypingRecently) {
        activeTypingSecondsRef.current += 1;
      } else {
        idleSecondsRef.current += 1;
      }

      setSessionSeconds(prev => prev + 1);
    }, 1000);

    return () => clearInterval(timer);
  }, [lastKeystrokeTime, selectedSubjectCode, user, ideWindowState]);

  const formatTime = (secs: number) => {
    const hrs = Math.floor(secs / 3600);
    const mins = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  useEffect(() => {
    CampusEventBus.publish('CODEARENA_CHATBOT_LOCK', 'codearena', {
      locked: ideWindowState !== 'closed',
    });
    return () => {
      CampusEventBus.publish('CODEARENA_CHATBOT_LOCK', 'codearena', { locked: false });
    };
  }, [ideWindowState]);

  const handleCloseIdeSession = () => {
    handleStopExecution();
    if (telemetryLatestRef.current.isStudent) {
      void practiceLogsService.saveSessionLog(buildPracticeLogEntry('Completed'));
    }
    void codeArenaApi.endActiveSession({ sessionId: telemetrySessionIdRef.current }).catch(() => {});
    setOpenMenu(null);
    if (onCloseSession) {
      onCloseSession();
    } else {
      setIdeWindowState('closed');
      showToast('Coding session ended.');
    }
  };

  const currentLangLabel = CODEARENA_SUPPORTED_LANGUAGES.find(l => l.key === lang)?.label || lang.toUpperCase();
  const terminalQuickStatus = isWaitingForInput
    ? 'Awaiting Input'
    : isTerminalRunning
    ? 'Running'
    : executionMetrics?.exitCode !== undefined
    ? `Exit ${executionMetrics.exitCode}`
    : 'Ready';

  useEffect(() => {
    let mounted = true;
    void probeExecutionBackendHealth().then((status) => {
      if (!mounted) return;
      if (status.dockerEnabled) {
        setExecutionRuntimeMeta({
          executionMode: 'docker',
          executionLabel: 'Docker Sandbox (Live)',
          fallbackReason: null,
        });
      } else {
        setExecutionRuntimeMeta({
          executionMode: 'fallback',
          executionLabel: status.reachable ? 'Server Mock Fallback' : 'Client Mock Fallback',
          fallbackReason: status.reachable ? 'Docker Daemon Offline' : 'Backend Unreachable',
        });
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const lineCount = Math.max(1, code.split('\n').length);
  const lineNumbers = Array.from({ length: lineCount }, (_, i) => i + 1);

  const menuItems: Record<string, Array<{ label: string; action: () => void; shortcut?: string; icon?: React.ReactNode }>> = {
    File: [
      { label: 'New File', action: handleNewFile, shortcut: 'Ctrl+N', icon: <FilePlus size={13} /> },
      { label: 'Open File', action: handleOpenFile, shortcut: 'Ctrl+O', icon: <FolderOpen size={13} /> },
      { label: 'Open Folder', action: handleOpenFile, icon: <Folder size={13} /> },
      { label: 'Autosave', action: () => { setDraftStatus('saving'); showToast('Cloud autosave is enabled'); setOpenMenu(null); }, icon: <SaveAll size={13} /> },
      { label: 'Save', action: handleSaveFile, shortcut: 'Ctrl+S', icon: <Save size={13} /> },
      { label: 'Save As…', action: handleSaveAs, icon: <Download size={13} /> },
    ],
    View: [
      {
        label: showExplorerSidebar ? 'Hide Primary Side Bar' : 'Show Primary Side Bar',
        action: () => {
          setShowExplorerSidebar((prev) => !prev);
          setOpenMenu(null);
        },
        icon: <PanelLeft size={13} />,
      },
      {
        label: terminalWindowState === 'closed' || terminalWindowState === 'minimized' ? 'Show Bottom Terminal' : 'Hide Bottom Terminal',
        action: () => {
          setTerminalWindowState((prev) => (prev === 'closed' || prev === 'minimized' ? 'normal' : 'closed'));
          setOpenMenu(null);
        },
        shortcut: 'Ctrl+`',
        icon: <PanelBottom size={13} />,
      },
      {
        label: ideWindowState === 'maximized' ? 'Exit Full Screen' : 'Maximize IDE',
        action: () => {
          setIdeWindowState(prev => (prev === 'maximized' ? 'normal' : 'maximized'));
          setOpenMenu(null);
        },
        icon: <Maximize2 size={13} />,
      },
    ],
    Run: [
      { label: 'Run Code', action: () => { if (terminalWindowState === 'closed' || terminalWindowState === 'minimized') setTerminalWindowState('normal'); handleExecutePlayground(); setOpenMenu(null); }, shortcut: 'Ctrl+Enter', icon: <Play size={13} /> },
      { label: 'Submit & Run Tests', action: () => { if (terminalWindowState === 'closed' || terminalWindowState === 'minimized') setTerminalWindowState('normal'); handleExecuteAssignment(); setOpenMenu(null); }, icon: <CheckCircle2 size={13} /> },
    ],
    Terminal: [
      { label: terminalWindowState === 'closed' ? 'Open Terminal' : 'Restore Terminal', action: () => { setTerminalWindowState('normal'); setOpenMenu(null); }, icon: <Terminal size={13} /> },
      { label: 'Clear Terminal', action: () => { setTerminalLogs([]); setOpenMenu(null); }, icon: <X size={13} /> },
      { label: 'Copy Terminal Output', action: () => { navigator.clipboard?.writeText(terminalLogs.map(l => l.text).join('')); setOpenMenu(null); showToast('Terminal output copied'); }, icon: <Copy size={13} /> },
    ],
    Help: [
      { label: 'Keyboard Shortcuts', action: () => { showToast('Ctrl+S Save • Ctrl+Enter Run • Esc Exit Fullscreen'); setOpenMenu(null); }, icon: <Settings size={13} /> },
      { label: 'CodeArena Sandbox', action: () => { showToast('Server-authoritative sandbox execution enabled'); setOpenMenu(null); }, icon: <ShieldAlert size={13} /> },
    ]
  };

  return (
    <div className="space-y-4">
      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-[60] flex items-center gap-2 px-4 py-3 rounded-xl bg-cu-navy text-white text-xs font-semibold shadow-2xl border border-cu-gold">
          <CheckCircle2 size={16} className="text-emerald-400" />
          <span>{toastMsg}</span>
        </div>
      )}

      <input ref={fileInputRef} type="file" accept=".py,.java,.cpp,.c,.js,.ts,.go,.rs,.sql,.txt" onChange={handleFileSelected} className="hidden" />

      {/* Closed Session Summary State */}
      {ideWindowState === 'closed' ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-bold">
              Session Ended
            </div>
            <h3 className="font-serif font-bold text-lg text-cu-navy">CodeArena Lab Station Closed</h3>
            <p className="text-xs text-slate-500">
              Active file <span className="font-mono font-semibold text-slate-700">{fileName}</span> ({currentLangLabel}) and terminal logs are preserved. Elapsed time: {formatTime(sessionSeconds)}.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIdeWindowState('normal')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0a1e3b] text-amber-300 font-bold text-xs hover:bg-[#112d57] transition shrink-0"
          >
            <Maximize2 size={14} />
            <span>Restore / Expand IDE</span>
          </button>
        </div>
      ) : (
        <div className={ideWindowState === 'maximized' ? 'fixed inset-0 z-50 bg-slate-950/95 p-2 sm:p-4 flex flex-col transition-all duration-200' : 'transition-all duration-200'}>
          {/* Screenshot-matched CodeArena Lab Station IDE */}
          <section className={`rounded-[14px] overflow-hidden border border-[#b9c0c9] bg-[#f4f5f7] shadow-2xl transition-all duration-200 ${ideWindowState === 'maximized' ? 'flex-1 flex flex-col h-full min-h-0' : ''}`}>
            {/* Desktop-style application title / menu bar */}
            <div className="h-9 bg-[#e9ebee] border-b border-[#c4c8ce] flex items-center px-3 text-[12px] text-[#20252b] select-none shrink-0">
              <div className="font-semibold mr-5 text-[#26313d] truncate">CodeArena Lab Station</div>
              {ideWindowState !== 'minimized' && (
                <div className="flex items-center gap-0.5">
                  {Object.keys(menuItems).map(menu => (
                    <div key={menu} className="relative">
                      <button
                        type="button"
                        onClick={() => setOpenMenu(openMenu === menu ? null : menu)}
                        className={`px-2.5 py-1 rounded-[3px] hover:bg-white/80 ${openMenu === menu ? 'bg-white shadow-sm' : ''}`}
                      >{menu}</button>
                      {openMenu === menu && (
                        <div className="absolute left-0 top-7 z-50 min-w-[205px] rounded-md border border-[#c5c9cf] bg-white shadow-xl py-1">
                          {menuItems[menu].map(item => (
                            <button type="button" key={item.label} onClick={item.action} className="w-full flex items-center gap-2 px-3 py-2 text-left text-[11px] hover:bg-[#edf3fb] text-[#303842]">
                              <span className="w-4 text-[#52606d]">{item.icon}</span>
                              <span className="flex-1">{item.label}</span>
                              {item.shortcut && <span className="text-[9px] text-slate-400">{item.shortcut}</span>}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
              <div className="ml-auto flex items-center gap-1 text-[10px] text-slate-600">
                <span className="hidden sm:inline mr-1">{draftStatus === 'saved' ? 'Autosaved' : draftStatus === 'saving' ? 'Saving…' : 'Database unavailable'}</span>
                <span className="w-2 h-2 rounded-full bg-emerald-500 mr-2" title="CodeArena connected" />
                {/* VS Code-style Layout Toolbar */}
                <button
                  type="button"
                  onClick={() => setShowExplorerSidebar((prev) => !prev)}
                  title={showExplorerSidebar ? 'Hide Primary Side Bar (Explorer)' : 'Show Primary Side Bar (Explorer)'}
                  aria-label="Toggle Primary Side Bar"
                  className={`p-1.5 rounded transition ${showExplorerSidebar ? 'bg-[#d8dee6] text-slate-900' : 'hover:bg-slate-300/70 text-slate-600'}`}
                >
                  <PanelLeft size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => setTerminalWindowState((prev) => (prev === 'closed' || prev === 'minimized' ? 'normal' : 'closed'))}
                  title="Toggle Bottom Panel / Terminal (Ctrl+`)"
                  aria-label="Toggle Bottom Panel"
                  className={`p-1.5 rounded transition ${terminalWindowState === 'normal' || terminalWindowState === 'maximized' ? 'bg-[#d8dee6] text-slate-900' : 'hover:bg-slate-300/70 text-slate-600'}`}
                >
                  <PanelBottom size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => setIdeWindowState((prev) => (prev === 'maximized' ? 'normal' : 'maximized'))}
                  title={ideWindowState === 'maximized' ? 'Restore IDE Viewport' : 'Maximize IDE Viewport'}
                  aria-label="Maximize or Restore IDE"
                  className="p-1.5 rounded hover:bg-slate-300/70 text-slate-600 hover:text-slate-900 transition"
                >
                  {ideWindowState === 'maximized' ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                </button>
                <button
                  type="button"
                  onClick={() => setIdeWindowState((prev) => (prev === 'minimized' ? 'normal' : 'minimized'))}
                  title={ideWindowState === 'minimized' ? 'Restore IDE' : 'Minimize IDE to Dock Bar'}
                  aria-label="Minimize IDE to Dock Bar"
                  className="p-1.5 rounded hover:bg-slate-300/70 text-slate-600 hover:text-slate-900 transition"
                >
                  <Minus size={13} />
                </button>
                <button
                  type="button"
                  onClick={handleCloseIdeSession}
                  title="Close IDE Session"
                  aria-label="Close IDE Session"
                  className="p-1.5 rounded hover:bg-rose-500 hover:text-white text-slate-600 transition"
                >
                  <X size={13} />
                </button>
              </div>
            </div>

            {/* Minimized Compact Summary Bar */}
            {ideWindowState === 'minimized' ? (
              <div className="bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 font-mono font-bold text-cu-navy bg-slate-100 px-2.5 py-1 rounded-lg">
                    <FileCode size={13} className="text-[#2f6f9f]" />
                    {fileName}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-sky-50 text-sky-800 border border-sky-200 font-semibold">
                    {currentLangLabel}
                  </span>
                  <span className="text-slate-500 font-medium">
                    ☁ {draftStatus === 'saved' ? 'Cloud autosave active' : draftStatus === 'saving' ? 'Saving to cloud…' : 'Offline draft'}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-slate-600">
                    <Clock size={12} className="text-amber-600" />
                    {formatTime(sessionSeconds)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setIdeWindowState('normal')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0a1e3b] text-amber-300 font-bold text-xs hover:bg-[#112d57] transition"
                >
                  <Maximize2 size={12} />
                  <span>Restore IDE</span>
                </button>
              </div>
            ) : (
              <>
                {/* Toolbar */}
                <div className="h-10 bg-white border-b border-[#cfd4da] flex items-center px-2.5 gap-2 shrink-0">
                  <button type="button" onClick={handleNewFile} title="New file" className="p-1.5 rounded hover:bg-slate-100 text-slate-600"><FilePlus size={15} /></button>
                  <button type="button" onClick={handleOpenFile} title="Open file" className="p-1.5 rounded hover:bg-slate-100 text-slate-600"><FolderOpen size={15} /></button>
                  <button type="button" onClick={handleSaveFile} title="Save" className="p-1.5 rounded hover:bg-slate-100 text-slate-600"><Save size={15} /></button>
                  <div className="h-5 w-px bg-slate-200" />
                  <button type="button" onClick={handleResetBoilerplate} title="Reset code" className="p-1.5 rounded hover:bg-slate-100 text-slate-600"><RotateCcw size={14} /></button>
                  <div className="h-5 w-px bg-slate-200" />
                  {ideMode === 'playground' ? (
                    isRenamingTitle ? (
                      <div className="flex items-center gap-1 min-w-0">
                        <input
                          ref={renameTitleInputRef}
                          type="text"
                          value={draftProjectTitle}
                          onChange={(e) => setDraftProjectTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleConfirmHeaderRename();
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              handleCancelHeaderRename();
                            }
                          }}
                          disabled={renamingBusy}
                          aria-label="Rename active project"
                          className="h-7 w-44 sm:w-56 border border-amber-400 rounded px-2 text-[11px] font-bold text-cu-navy bg-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                        />
                        <button
                          type="button"
                          onClick={() => void handleConfirmHeaderRename()}
                          disabled={renamingBusy}
                          title="Save project name"
                          aria-label="Save project name"
                          className="p-1 rounded bg-emerald-600 text-white hover:bg-emerald-700 transition disabled:opacity-50"
                        >
                          <Check size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={handleCancelHeaderRename}
                          disabled={renamingBusy}
                          title="Cancel rename"
                          aria-label="Cancel rename"
                          className="p-1 rounded border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 transition"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 min-w-0">
                        <button
                          type="button"
                          onClick={handleStartHeaderRename}
                          title="Click to rename project"
                          className="text-[11px] font-bold text-cu-navy hover:text-amber-700 truncate max-w-[180px] sm:max-w-[260px] px-1.5 py-0.5 rounded hover:bg-amber-50 transition"
                        >
                          {projectName}
                        </button>
                        <button
                          type="button"
                          onClick={handleStartHeaderRename}
                          title="Rename Project"
                          aria-label="Rename active project"
                          className="p-1 rounded hover:bg-amber-50 text-slate-500 hover:text-amber-700 transition"
                        >
                          <Pencil size={12} />
                        </button>
                      </div>
                    )
                  ) : (
                    <span className="text-[11px] font-semibold text-slate-500">Practice Area</span>
                  )}
                  <div className="ml-auto flex items-center gap-2">
                    <span
                      data-testid="ide-execution-mode-badge"
                      title={executionRuntimeMeta.fallbackReason || executionRuntimeMeta.executionLabel}
                      className={`hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        executionRuntimeMeta.executionMode === 'docker'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : executionRuntimeMeta.executionMode === 'sandbox-iframe'
                          ? 'bg-sky-50 text-sky-700 border-sky-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          executionRuntimeMeta.executionMode === 'docker'
                            ? 'bg-emerald-500'
                            : executionRuntimeMeta.executionMode === 'sandbox-iframe'
                            ? 'bg-sky-500'
                            : 'bg-amber-500'
                        }`}
                      />
                      <span>
                        {executionRuntimeMeta.executionLabel}
                        {executionRuntimeMeta.fallbackReason ? ` (${executionRuntimeMeta.fallbackReason})` : ''}
                      </span>
                    </span>
                    <select value={lang} onChange={e => handleLangChange(e.target.value as SupportedLanguage)} className="h-7 min-w-[145px] border border-slate-300 rounded bg-white px-2 text-[11px] font-semibold text-slate-700 focus:outline-none">
                      {CODEARENA_SUPPORTED_LANGUAGES.map(item => (
                        <option key={item.key} value={item.key}>{item.label}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        if (terminalWindowState === 'closed' || terminalWindowState === 'minimized') {
                          setTerminalWindowState('normal');
                        }
                        handleExecutePlayground();
                      }}
                      disabled={running}
                      className="inline-flex items-center gap-1.5 h-7 px-3 rounded bg-[#1f6f43] hover:bg-[#185b36] disabled:opacity-50 text-white text-[11px] font-bold shadow-sm"
                    >
                      <Play size={11} className="fill-white" /> {running ? 'Running…' : 'Run'}
                    </button>
                  </div>
                </div>

                {/* VS Code Layout: Collapsible Left Explorer + Right Stack (Editor top + Terminal bottom) */}
                <div
                  className={`flex flex-col lg:flex-row transition-all duration-200 ${
                    ideWindowState === 'maximized' ? 'flex-1 min-h-0' : 'min-h-[620px]'
                  }`}
                >
                  {/* Primary Side Bar / Explorer */}
                  {showExplorerSidebar && (
                    <aside className="w-full lg:w-[205px] shrink-0 bg-[#eef0f2] border-b lg:border-b-0 lg:border-r border-[#c7ccd2] p-2.5 text-[11px] overflow-y-auto">
                      <div className="flex items-center justify-between px-1 py-1.5 mb-1 text-[10px] font-bold tracking-wide text-slate-600 uppercase">
                        <span>Explorer</span><Search size={12} />
                      </div>
                      <div className="rounded border border-[#d4d8dd] bg-white overflow-hidden">
                        <div className="px-2.5 py-2 bg-[#f7f8f9] border-b border-[#e1e4e8] font-semibold text-slate-700 flex items-center justify-between gap-1.5">
                          <span className="flex items-center gap-1.5 truncate">
                            <Folder size={13} /> CodeArena
                          </span>
                          {ideMode === 'playground' && (
                            <button
                              type="button"
                              onClick={handleAddWorkspaceFile}
                              title="Add workspace file"
                              className="p-0.5 rounded hover:bg-slate-200 text-slate-600"
                            >
                              <FilePlus size={12} />
                            </button>
                          )}
                        </div>
                        <div className="p-1.5 space-y-1">
                          {workspaceFiles.map((wf) => {
                            const isActiveFile = wf.name === fileName;
                            return (
                              <div
                                key={wf.name}
                                className={`flex items-center justify-between rounded px-2 py-1.5 ${
                                  isActiveFile
                                    ? 'bg-[#dfeaf8] text-[#163e69] font-semibold'
                                    : 'text-slate-700 hover:bg-slate-100'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => handleSelectWorkspaceFile(wf.name)}
                                  className="flex items-center gap-2 text-left truncate flex-1"
                                >
                                  <FileCode size={13} className="shrink-0" />
                                  <span className="truncate">{wf.name}</span>
                                </button>
                                {ideMode === 'playground' && workspaceFiles.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveWorkspaceFile(wf.name)}
                                    title={`Remove ${wf.name}`}
                                    className="ml-1 text-slate-400 hover:text-red-600"
                                  >
                                    <X size={11} />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="mt-3 rounded border border-[#d4d8dd] bg-white p-2.5 space-y-2.5">
                        <div className="font-bold text-slate-700">Lab Controls</div>
                        <button type="button" onClick={handleNewFile} className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-slate-100 text-left"><FilePlus size={13} /> New file</button>
                        <button type="button" onClick={handleOpenFile} className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-slate-100 text-left"><Upload size={13} /> Open file</button>
                        <button type="button" onClick={handleSaveFile} className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-slate-100 text-left"><Save size={13} /> Save</button>
                        <button type="button" onClick={handleSaveAs} className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-slate-100 text-left"><Download size={13} /> Save as</button>
                        <div className="pt-1 border-t border-slate-100 text-[10px] text-slate-500">☁ {draftStatus === 'saved' ? 'Cloud autosave active' : draftStatus === 'saving' ? 'Saving to cloud…' : 'Offline draft'}</div>
                      </div>

                      <div className="mt-3 rounded border border-[#d4d8dd] bg-white p-2.5 space-y-2 text-[10px]">
                        <div className="font-bold text-slate-700">Runtime</div>
                        <div className="flex items-center justify-between"><span>{currentLangLabel}</span><span className="text-emerald-700 font-semibold">Ready</span></div>
                        <div className="text-slate-400">Sandbox execution enabled</div>
                        {ideMode === 'playground' && !isWebPreviewActive && (
                          <div className="pt-1.5 border-t border-slate-100 space-y-1">
                            <label className="block font-semibold text-slate-600">Standard Input (stdin)</label>
                            <textarea
                              value={customStdin}
                              onChange={(e) => setCustomStdin(e.target.value)}
                              rows={2}
                              spellCheck={false}
                              placeholder="Enter stdin values..."
                              className="w-full rounded border border-slate-300 bg-slate-50 px-2 py-1 font-mono text-[10px] text-slate-800 focus:border-sky-500 focus:outline-none resize-y"
                            />
                          </div>
                        )}
                      </div>
                    </aside>
                  )}

                  {/* Main Stack: Editor on Top + Collapsible Bottom Terminal Panel */}
                  <div className="flex-1 min-w-0 flex flex-col min-h-0">
                    {terminalWindowState !== 'maximized' && (
                      <main className="min-w-0 flex-1 bg-[#fbfbfc] flex flex-col min-h-0">
                        <div className="h-8 bg-[#f1f2f4] border-b border-[#d7dbe0] flex items-center px-3 gap-2 text-[11px] shrink-0">
                          <FileCode size={13} className="text-[#2f6f9f]" />
                          <span className="font-semibold text-slate-700">{fileName}</span>
                          <span className="text-slate-400">— {currentLangLabel}</span>
                          <span className="ml-auto text-[9px] text-slate-400">UTF-8 • LF</span>
                        </div>
                        <div className="flex-1 overflow-auto bg-white">
                          <div className="min-h-full flex font-mono text-[12px] leading-[20px]">
                            <div className="w-12 shrink-0 select-none text-right pr-3 pt-3 text-slate-400 bg-[#f6f7f8] border-r border-[#e5e7ea]">
                              {lineNumbers.map(n => <div key={n} className="h-[20px]">{n}</div>)}
                            </div>
                            <textarea
                              value={code}
                              onChange={handleCodeChange}
                              onKeyDown={e => {
                                if (e.key === 'Tab') { e.preventDefault(); const target = e.currentTarget; const start = target.selectionStart; const end = target.selectionEnd; const next = code.slice(0, start) + '    ' + code.slice(end); hasUserEditedRef.current = true; setCode(next); setWorkspaceFiles((prev) => prev.map((f) => (f.name === fileName ? { ...f, content: next } : f))); requestAnimationFrame(() => { target.selectionStart = target.selectionEnd = start + 4; }); }
                                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); if (terminalWindowState === 'closed' || terminalWindowState === 'minimized') setTerminalWindowState('normal'); handleExecutePlayground(); }
                              }}
                              spellCheck={false}
                              className="flex-1 min-h-[340px] w-full resize-none border-0 outline-none bg-white text-[#24303c] p-3 font-mono text-[12px] leading-[20px] whitespace-pre overflow-auto"
                              placeholder="Write your code here..."
                            />
                          </div>
                        </div>
                        <div className="h-7 border-t border-[#d8dce1] bg-[#f1f2f4] px-3 flex items-center gap-4 text-[9px] text-slate-500 shrink-0">
                          <span>Ln {lineCount}, Col 1</span><span>Spaces: 4</span><span>Language: {currentLangLabel}</span>
                          {(terminalWindowState === 'closed' || terminalWindowState === 'minimized') && (
                            <button
                              type="button"
                              onClick={() => setTerminalWindowState('normal')}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0a1e3b] text-amber-300 font-bold hover:bg-[#112d57] transition"
                            >
                              <Terminal size={10} />
                              <span>Open Terminal (Ctrl+`)</span>
                            </button>
                          )}
                          <span className="ml-auto">{isActiveTyping ? '● Editing' : 'Ready'}</span>
                        </div>
                      </main>
                    )}

                    {/* Bottom Interactive Terminal Panel */}
                    {(terminalWindowState === 'normal' || terminalWindowState === 'maximized') && (
                      <section
                        className={`bg-[#101722] border-t border-[#2b3747] flex flex-col min-h-0 ${
                          terminalWindowState === 'maximized' ? 'flex-1 min-h-[480px]' : 'h-[260px]'
                        }`}
                      >
                        <div className="h-9 bg-[#182231] border-b border-[#2b3747] px-3 flex items-center justify-between text-[11px] text-slate-200 shrink-0">
                          <div className="flex items-center gap-2.5 font-semibold">
                            <Terminal size={13} className="text-emerald-400" />
                            <span>{isWebPreviewActive ? 'TERMINAL & WEB PREVIEW' : 'TERMINAL'}</span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-slate-800 text-emerald-300 border border-slate-700">
                              {terminalQuickStatus}
                            </span>
                            <span
                              title={executionRuntimeMeta.fallbackReason || executionRuntimeMeta.executionLabel}
                              className={`px-2 py-0.5 rounded-full text-[10px] font-mono border ${
                                executionRuntimeMeta.executionMode === 'docker'
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                                  : executionRuntimeMeta.executionMode === 'sandbox-iframe'
                                  ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
                                  : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                              }`}
                            >
                              {executionRuntimeMeta.executionLabel}
                              {executionRuntimeMeta.fallbackReason ? ` · ${executionRuntimeMeta.fallbackReason}` : ''}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            {isWebPreviewActive && (
                              <div className="flex items-center gap-1 bg-[#101722] p-0.5 rounded border border-[#2b3747] text-[10px]">
                                <button
                                  type="button"
                                  onClick={() => setPreviewMode('preview')}
                                  className={`px-2 py-0.5 rounded font-medium transition ${previewMode === 'preview' ? 'bg-[#0284c7] text-white' : 'text-slate-400 hover:text-slate-200'}`}
                                >
                                  Safe Preview
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPreviewMode('terminal')}
                                  className={`px-2 py-0.5 rounded font-medium transition ${previewMode === 'terminal' ? 'bg-[#0284c7] text-white' : 'text-slate-400 hover:text-slate-200'}`}
                                >
                                  Terminal
                                </button>
                              </div>
                            )}
                            <div className="flex items-center gap-1 text-slate-400">
                              <button
                                type="button"
                                onClick={() => setTerminalWindowState((prev) => (prev === 'maximized' ? 'normal' : 'maximized'))}
                                title={terminalWindowState === 'maximized' ? 'Restore Panel Size' : 'Maximize Panel'}
                                aria-label="Maximize Terminal"
                                className="p-1 rounded hover:bg-slate-700 hover:text-white transition"
                              >
                                {terminalWindowState === 'maximized' ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
                              </button>
                              <button
                                type="button"
                                onClick={() => setTerminalWindowState('closed')}
                                title="Hide Bottom Panel (Ctrl+`)"
                                aria-label="Close Terminal"
                                className="p-1 rounded hover:bg-rose-500 hover:text-white transition"
                              >
                                <X size={12} />
                              </button>
                            </div>
                          </div>
                        </div>
                        <div className="flex-1 min-h-0 flex flex-col">
                          {isWebPreviewActive && previewMode === 'preview' ? (
                            <div className="w-full h-full flex-1 min-h-0 p-2 bg-white text-black flex flex-col overflow-auto">
                              <SafeHtmlPreview key={previewRunKey} sourceCode={code} />
                            </div>
                          ) : (
                            <InteractiveTerminal
                              logs={terminalLogs}
                              isRunning={isTerminalRunning}
                              isWaitingForInput={isWaitingForInput}
                              inputPromptText={inputPromptText}
                              onSendInput={handleSendTerminalInput}
                              onRunCode={() => handleExecutePlayground()}
                              onStopCode={handleStopExecution}
                              onClear={() => setTerminalLogs([])}
                              activeLanguage={lang}
                              cwd={shellCwd}
                              executionMetrics={executionMetrics}
                              embedded
                            />
                          )}
                        </div>
                      </section>
                    )}
                  </div>
                </div>

                {/* Minimal Practice Footer: Session Timer & Submit & Run */}
                <div className="bg-[#f0f2f4] border-t border-[#c7ccd2] px-3 py-2 flex items-center justify-between gap-4 text-xs shrink-0">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-mono font-semibold text-slate-700">
                    <Clock size={12} className="text-amber-600" />
                    <span>{formatTime(sessionSeconds)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (terminalWindowState === 'closed' || terminalWindowState === 'minimized') {
                        setTerminalWindowState('normal');
                      }
                      if (selectedProblem) {
                        handleExecuteAssignment();
                      } else {
                        handleExecutePlayground();
                      }
                    }}
                    disabled={running}
                    className="inline-flex items-center gap-1.5 h-8 px-4 rounded-lg bg-[#0a1e3b] hover:bg-[#112d57] text-white text-xs font-bold shadow-sm transition disabled:opacity-40"
                  >
                    <Play size={12} className="fill-white" />
                    <span>{running ? 'Running…' : 'Submit & Run'}</span>
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {ideMode === 'assignment' && testResults && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 pb-3">
            <div className="flex items-center gap-2"><span className="font-bold text-xs text-slate-900">Test Evaluation Verdict:</span>{testResults.every(r => r.passed) ? <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-300"><CheckCircle2 size={13} /> ACCEPTED</span> : <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-800 bg-rose-50 px-2.5 py-0.5 rounded-full border border-rose-300"><AlertCircle size={13} /> PARTIAL / REJECTED</span>}</div>
            {isCountedForMarks && awardedMarks !== null && <div className="flex items-center gap-3"><span className="text-xs font-bold text-cu-navy bg-amber-50 px-2.5 py-1 rounded-xl border border-amber-200">Awarded: {awardedMarks} / 10 Marks</span><button onClick={handleSubmitToGradebook} className="px-3 py-1 rounded-xl bg-cu-navy text-white text-xs font-bold flex items-center gap-1.5"><Send size={12} /> Submit to Gradebook</button></div>}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">{testResults.map(tr => <div key={tr.id} className={`p-2.5 rounded-xl border font-mono ${tr.passed ? 'bg-emerald-50/50 border-emerald-200 text-emerald-900' : 'bg-rose-50/50 border-rose-200 text-rose-900'}`}><div className="flex items-center justify-between font-bold"><span>Case #{tr.testCaseNumber}</span><span>{tr.passed ? 'PASS' : 'FAIL'}</span></div><div className="text-[10px] text-slate-500 mt-1">{tr.executionTimeMs}ms • {Math.round(tr.memoryKb / 1024)}MB</div></div>)}</div>
          {lastSubmissionQuality !== null && <div className="text-[11px] text-slate-600">Code quality score: <strong>{lastSubmissionQuality}/100</strong></div>}
          {submissionReceipt && <div className="text-[11px] text-gray-500 font-mono text-right">Submission Receipt: <span className="font-bold text-cu-navy">{submissionReceipt}</span></div>}
        </div>
      )}
    </div>
  );
};

export default MonacoWebIDE;
