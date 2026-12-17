import { SupportedLanguage } from '../types/codearena.types';

export interface VirtualWorkspaceFile {
  name: string;
  content: string;
}

export const LANGUAGE_DEFAULT_FILENAMES: Record<string, string> = {
  python: 'main.py',
  java: 'Main.java',
  c: 'main.c',
  cpp: 'main.cpp',
  javascript: 'index.js',
  html: 'index.html',
  css: 'styles.css',
  sql: 'main.sql',
  php: 'main.php',
  r: 'main.R',
};

export interface ShellCommandContext {
  rawInput: string;
  shellCwd: string;
  vfsDirs: string[];
  files: VirtualWorkspaceFile[];
  activeFileName: string;
  activeLanguage: SupportedLanguage;
  activeCode: string;
  defaultStdin: string;
}

export type ShellAction =
  | { type: 'noop' }
  | { type: 'clear' }
  | { type: 'print'; stream: 'stdout' | 'stderr' | 'system'; text: string }
  | { type: 'cd'; nextCwd: string }
  | { type: 'mkdir'; dir: string }
  | { type: 'touch'; fileName: string }
  | { type: 'rm'; fileName: string }
  | {
      type: 'execute';
      language: SupportedLanguage;
      fileName: string;
      code: string;
      stdin: string;
    };

export function resolveShellCommand(ctx: ShellCommandContext): ShellAction {
  const trimmed = ctx.rawInput.trim();
  if (!trimmed) return { type: 'noop' };

  if (trimmed === 'clear') return { type: 'clear' };

  if (trimmed === 'help') {
    return {
      type: 'print',
      stream: 'system',
      text:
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
          'Tip: append "<<< <stdin>" to supply inline stdin (e.g. python3 main.py <<< "7")',
        ].join('\n') + '\n',
    };
  }

  if (trimmed === 'pwd') {
    const virtualPwd =
      ctx.shellCwd === '~/workspace'
        ? '/home/student/codearena-workspace'
        : `/home/student/codearena-workspace/${ctx.shellCwd.replace(/^~\/workspace\/?/, '')}`;
    return { type: 'print', stream: 'stdout', text: `${virtualPwd}\n` };
  }

  if (trimmed === 'ls' || trimmed === 'ls -la' || trimmed === 'ls -l' || trimmed === 'll') {
    if (trimmed === 'ls') {
      const items = [...ctx.vfsDirs.map((d) => `${d}/`), ...ctx.files.map((f) => f.name)];
      return { type: 'print', stream: 'stdout', text: `${items.join('  ')}\n` };
    }
    const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const dirLines = ctx.vfsDirs.map((d) => `drwxr-xr-x 2 student student   4096 ${nowStr} ${d}/`);
    const fileLines = ctx.files.map(
      (f) => `-rw-r--r-- 1 student student ${String(f.content.length).padStart(6, ' ')} ${nowStr} ${f.name}`
    );
    return {
      type: 'print',
      stream: 'stdout',
      text: `total ${dirLines.length + fileLines.length}\n${[...dirLines, ...fileLines].join('\n')}\n`,
    };
  }

  if (trimmed.startsWith('mkdir ')) {
    const dir = trimmed.slice(6).trim().replace(/\/+$/, '');
    if (!dir) return { type: 'print', stream: 'stderr', text: 'mkdir: missing operand\n' };
    if (ctx.vfsDirs.includes(dir)) {
      return { type: 'print', stream: 'stderr', text: `mkdir: cannot create directory '${dir}': File exists\n` };
    }
    return { type: 'mkdir', dir };
  }

  if (trimmed === 'cd' || trimmed.startsWith('cd ')) {
    const target = trimmed.slice(2).trim();
    if (!target || target === '~' || target === '~/workspace' || target === '/' || target === '..') {
      return { type: 'cd', nextCwd: '~/workspace' };
    }
    const cleanTarget = target.replace(/\/+$/, '');
    if (ctx.vfsDirs.includes(cleanTarget)) {
      return { type: 'cd', nextCwd: `~/workspace/${cleanTarget}` };
    }
    return { type: 'print', stream: 'stderr', text: `bash: cd: ${cleanTarget}: No such directory\n` };
  }

  if (trimmed.startsWith('cat ')) {
    const target = trimmed.slice(4).trim();
    const found = ctx.files.find((f) => f.name.toLowerCase() === target.toLowerCase());
    if (!found) {
      return { type: 'print', stream: 'stderr', text: `cat: ${target}: No such file in workspace\n` };
    }
    return { type: 'print', stream: 'stdout', text: `${found.content}\n` };
  }

  if (trimmed.startsWith('touch ')) {
    const target = trimmed.slice(6).trim();
    if (!target) return { type: 'print', stream: 'stderr', text: 'touch: missing file operand\n' };
    return { type: 'touch', fileName: target };
  }

  if (trimmed.startsWith('rm ')) {
    const target = trimmed.slice(3).trim().replace(/^-f\s+/, '');
    if (!ctx.files.some((f) => f.name === target)) {
      return { type: 'print', stream: 'stderr', text: `rm: cannot remove '${target}': No such file\n` };
    }
    if (ctx.files.length <= 1) {
      return {
        type: 'print',
        stream: 'stderr',
        text: `rm: cannot remove '${target}': Workspace must keep at least 1 active file\n`,
      };
    }
    return { type: 'rm', fileName: target };
  }

  // Runtime execution commands (supports `<<< "..."`, `echo "..." | cmd`, `;`, `&&`)
  const normalizedInput = trimmed.replace(/\u00a0/g, ' ').replace(/;+\s*$/, '').trim();
  let execCmd = normalizedInput;
  let inlineStdin = ctx.defaultStdin;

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

  const segments = execCmd.split(/\s*(?:&&|;)\s*/).map((s) => s.trim()).filter(Boolean);
  const firstSeg = segments[0] || execCmd;
  const allSegs = segments.join(' && ');

  let matchRun: { targetLang: SupportedLanguage; targetFile: string } | null = null;

  if (execCmd === 'run') {
    matchRun = { targetLang: ctx.activeLanguage, targetFile: ctx.activeFileName };
  } else if (/^(?:g\+\+|clang\+\+)\b/.test(firstSeg) || /\b(?:g\+\+|clang\+\+)\s+/.test(allSegs)) {
    const cppMatch = allSegs.match(/([A-Za-z0-9_.-]+\.(?:cpp|cc|cxx|C))\b/);
    matchRun = { targetLang: 'cpp', targetFile: cppMatch ? cppMatch[1] : ctx.activeFileName };
  } else if (/^(?:gcc|clang)\b/.test(firstSeg) || /\b(?:gcc|clang)\s+/.test(allSegs)) {
    const cMatch = allSegs.match(/([A-Za-z0-9_.-]+\.c)\b/i);
    matchRun = { targetLang: 'c', targetFile: cMatch ? cMatch[1] : ctx.activeFileName };
  } else if (/^javac\b/.test(firstSeg) || /^java\b/.test(firstSeg) || /\bjavac\s+/.test(allSegs)) {
    const fMatch = allSegs.match(/([A-Za-z0-9_.-]+\.java)\b/);
    const classMatch = allSegs.match(/\bjava\s+(?:-[^\s]+\s+)*([A-Za-z_][A-Za-z0-9_]*)\b/);
    const resolved = fMatch ? fMatch[1] : classMatch ? `${classMatch[1]}.java` : ctx.activeFileName;
    matchRun = { targetLang: 'java', targetFile: resolved };
  } else if (/^(?:python3?|py)\s+/.test(firstSeg) || /^(?:python3?|py)$/.test(firstSeg)) {
    const pyMatch = allSegs.match(/([A-Za-z0-9_.-]+\.py)\b/);
    matchRun = { targetLang: 'python', targetFile: pyMatch ? pyMatch[1] : ctx.activeFileName };
  } else if (/^(?:node|nodejs)\b/.test(firstSeg)) {
    const jsMatch = allSegs.match(/([A-Za-z0-9_.-]+\.(?:js|mjs|cjs))\b/);
    matchRun = { targetLang: 'javascript', targetFile: jsMatch ? jsMatch[1] : ctx.activeFileName };
  } else if (/^php\b/.test(firstSeg)) {
    const phpMatch = allSegs.match(/([A-Za-z0-9_.-]+\.php)\b/i);
    matchRun = { targetLang: 'php', targetFile: phpMatch ? phpMatch[1] : ctx.activeFileName };
  } else if (/^(?:rscript|r)\b/i.test(firstSeg)) {
    const rMatch = allSegs.match(/([A-Za-z0-9_.-]+\.r)\b/i);
    matchRun = { targetLang: 'r', targetFile: rMatch ? rMatch[1] : ctx.activeFileName };
  } else if (/^sqlite3?\b/.test(firstSeg)) {
    const sqlMatch = allSegs.match(/([A-Za-z0-9_.-]+\.sql)\b/i);
    matchRun = { targetLang: 'sql', targetFile: sqlMatch ? sqlMatch[1] : ctx.activeFileName };
  } else if (/^(?:open|html)\b/.test(firstSeg) || /\.html?\b/i.test(firstSeg)) {
    const htmlMatch = allSegs.match(/([A-Za-z0-9_.-]+\.html?)\b/i);
    matchRun = { targetLang: 'html', targetFile: htmlMatch ? htmlMatch[1] : ctx.activeFileName };
  } else if (/^(?:\.[\\/])?(?:main|a\.out)(?:\.exe)?$/i.test(firstSeg)) {
    matchRun = {
      targetLang: ctx.activeLanguage === 'cpp' ? 'cpp' : 'c',
      targetFile: ctx.activeFileName,
    };
  }

  if (matchRun) {
    const targetObj =
      ctx.files.find((f) => f.name.toLowerCase() === matchRun!.targetFile.toLowerCase()) ||
      ctx.files.find((f) => f.name === ctx.activeFileName) ||
      ctx.files[0];
    return {
      type: 'execute',
      language: matchRun.targetLang,
      fileName: targetObj?.name || matchRun.targetFile,
      code: targetObj?.content ?? ctx.activeCode,
      stdin: inlineStdin,
    };
  }

  return {
    type: 'print',
    stream: 'stderr',
    text: `bash: ${trimmed}: command not found. Type 'help' to list supported commands.\n`,
  };
}
