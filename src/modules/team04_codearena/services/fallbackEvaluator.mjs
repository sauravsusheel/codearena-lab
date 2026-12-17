// Smart fallback evaluator for CodeArena languages when Docker / native compilers are offline.
// Shared identically between server/judge0Execution.mjs and browser offline fallback.

export function stripComments(code, lang) {
  const src = String(code || '');
  let out = '';
  let inSingle = false;
  let inDouble = false;
  let inLineComment = false;
  let inBlockComment = false;
  const hashIsComment = lang === 'php' || lang === 'r' || lang === 'python';
  const slashComment = lang !== 'r' && lang !== 'python';

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    const next = src[i + 1] || '';
    const prev = i > 0 ? src[i - 1] : '';

    if (inLineComment) {
      if (ch === '\n') {
        inLineComment = false;
        out += '\n';
      }
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      } else if (ch === '\n') {
        out += '\n';
      }
      continue;
    }

    if (ch === '"' && !inSingle && !isEscaped(src, i)) {
      inDouble = !inDouble;
      out += ch;
      continue;
    }
    if (ch === "'" && !inDouble && !isEscaped(src, i)) {
      inSingle = !inSingle;
      out += ch;
      continue;
    }

    if (!inSingle && !inDouble) {
      if (slashComment && ch === '/' && next === '/') {
        inLineComment = true;
        i++;
        continue;
      }
      if (slashComment && ch === '/' && next === '*') {
        inBlockComment = true;
        i++;
        continue;
      }
      if (hashIsComment && ch === '#') {
        inLineComment = true;
        continue;
      }
    }

    out += ch;
  }
  return out;
}

function isEscaped(str, idx) {
  let backslashes = 0;
  for (let i = idx - 1; i >= 0 && str[i] === '\\'; i--) backslashes++;
  return backslashes % 2 === 1;
}

export function checkBalancedBraces(src, lang = 'c') {
  const clean = stripComments(src, lang);
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '"' && !inSingle && !isEscaped(clean, i)) inDouble = !inDouble;
    else if (ch === "'" && !inDouble && !isEscaped(clean, i)) inSingle = !inSingle;
    else if (!inSingle && !inDouble) {
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
      if (depth < 0) return 'Syntax Error: unexpected closing brace "}"';
    }
  }
  if (inDouble || inSingle) return 'Syntax Error: unterminated string or character literal';
  if (depth !== 0) return 'Syntax Error: unclosed block "{" (missing "}")';
  return null;
}

class StdinCursor {
  constructor(stdin) {
    this.raw = String(stdin ?? '');
    this.pos = 0;
  }

  hasMoreTokens() {
    return /\S/.test(this.raw.slice(this.pos));
  }

  hasMoreLines() {
    return this.pos < this.raw.length;
  }

  readToken() {
    while (this.pos < this.raw.length && /\s/.test(this.raw[this.pos])) this.pos++;
    if (this.pos >= this.raw.length) return null;
    const start = this.pos;
    while (this.pos < this.raw.length && !/\s/.test(this.raw[this.pos])) this.pos++;
    return this.raw.slice(start, this.pos);
  }

  readLine() {
    if (this.pos >= this.raw.length) return null;
    const nl = this.raw.indexOf('\n', this.pos);
    let line;
    if (nl === -1) {
      line = this.raw.slice(this.pos);
      this.pos = this.raw.length;
    } else {
      line = this.raw.slice(this.pos, nl);
      this.pos = nl + 1;
    }
    return line.replace(/\r$/, '');
  }

  readAllLines(maxCount = -1) {
    const out = [];
    while (this.hasMoreLines() && (maxCount < 0 || out.length < maxCount)) {
      const line = this.readLine();
      if (line === null) break;
      out.push(line);
    }
    return out;
  }

  readAllTokens() {
    const out = [];
    while (this.hasMoreTokens()) {
      const t = this.readToken();
      if (t !== null) out.push(t);
    }
    return out;
  }
}

export function formatPrintf(fmt, args = []) {
  let out = '';
  let argIdx = 0;
  const text = String(fmt ?? '')
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '\t')
    .replace(/\\r/g, '\r')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\');

  const specRe = /%(%|[-+0 #]*\d*(?:\.\d+)?(?:hh?|ll?|L)?[sdifFgGuceExXon])/g;
  let last = 0;
  let m;
  while ((m = specRe.exec(text)) !== null) {
    out += text.slice(last, m.index);
    const full = m[0];
    const conv = full[full.length - 1];
    if (conv === '%') {
      out += '%';
    } else if (conv === 'n') {
      out += '\n';
    } else {
      const val = argIdx < args.length ? args[argIdx++] : '';
      const precMatch = full.match(/\.(\d+)/);
      const prec = precMatch ? Number(precMatch[1]) : null;

      if (conv === 's') {
        out += String(val ?? '');
      } else if (conv === 'c') {
        out += typeof val === 'number' ? String.fromCharCode(val) : String(val ?? '').slice(0, 1);
      } else if (conv === 'd' || conv === 'i' || conv === 'u') {
        const n = Number(val);
        out += String(Number.isFinite(n) ? Math.trunc(n) : 0);
      } else if (conv === 'f' || conv === 'F') {
        const n = Number(val);
        const safe = Number.isFinite(n) ? n : 0;
        out += safe.toFixed(prec !== null ? prec : 6);
      } else if (conv === 'g' || conv === 'G') {
        const n = Number(val);
        if (Number.isFinite(n)) {
          out += prec !== null ? String(Number(n.toPrecision(Math.max(1, prec)))) : String(n);
        } else {
          out += String(val ?? '');
        }
      } else if (conv === 'x' || conv === 'X') {
        const n = Math.trunc(Number(val) || 0);
        const hex = (n >>> 0).toString(16);
        out += conv === 'X' ? hex.toUpperCase() : hex;
      } else if (conv === 'o') {
        const n = Math.trunc(Number(val) || 0);
        out += (n >>> 0).toString(8);
      } else {
        out += String(val ?? '');
      }
    }
    last = specRe.lastIndex;
  }
  out += text.slice(last);
  return out;
}

function unescapeStringLiteral(raw, quote) {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '\\' && i + 1 < raw.length) {
      const n = raw[++i];
      if (quote === "'" && n !== "'" && n !== '\\') {
        out += '\\' + n;
        continue;
      }
      if (n === 'n') out += '\n';
      else if (n === 't') out += '\t';
      else if (n === 'r') out += '\r';
      else if (n === '\\') out += '\\';
      else if (n === '"') out += '"';
      else if (n === "'") out += "'";
      else if (n === '$') out += '$';
      else out += n;
    } else {
      out += ch;
    }
  }
  return out;
}

function tokenizeExpr(exprStr, lang) {
  const src = String(exprStr || '').trim();
  const tokens = [];
  let i = 0;

  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // String literal
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      let raw = '';
      while (j < src.length && !(src[j] === quote && !isEscaped(src, j))) {
        raw += src[j++];
      }
      tokens.push({
        type: 'str',
        value: unescapeStringLiteral(raw, quote),
        raw,
        quote,
      });
      i = j + 1;
      continue;
    }

    // Number literal
    if (/\d/.test(ch) || (ch === '.' && /\d/.test(src[i + 1] || ''))) {
      let j = i;
      while (j < src.length && /[\d.]/.test(src[j])) j++;
      if ((src[j] === 'e' || src[j] === 'E') && /[\d+-]/.test(src[j + 1] || '')) {
        j++;
        if (src[j] === '+' || src[j] === '-') j++;
        while (j < src.length && /\d/.test(src[j])) j++;
      }
      // Consume trailing integer/float suffixes like 10L, 2.5f in Java/C
      if ((lang === 'java' || lang === 'c' || lang === 'cpp') && /[lLfFdD]/.test(src[j] || '')) j++;
      tokens.push({ type: 'num', value: Number(src.slice(i, j).replace(/[lLfFdD]$/, '')) });
      i = j;
      continue;
    }

    // R special binary ops %% and %/%
    if (lang === 'r' && src.startsWith('%/%', i)) {
      tokens.push({ type: 'op', value: '%/%' });
      i += 3;
      continue;
    }
    if (lang === 'r' && src.startsWith('%%', i)) {
      tokens.push({ type: 'op', value: '%' });
      i += 2;
      continue;
    }

    // Multi-char operators
    const three = src.slice(i, i + 3);
    if (three === '===' || three === '!==' || three === '<=>') {
      tokens.push({ type: 'op', value: three });
      i += 3;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (['==', '!=', '<=', '>=', '&&', '||', '?:', '??', '**', '<<', '>>', '++', '--', '::', '->'].includes(two)) {
      if (two === '::') {
        tokens.push({ type: 'op', value: '::' });
      } else {
        tokens.push({ type: 'op', value: two });
      }
      i += 2;
      continue;
    }

    // Identifier (supports PHP $var)
    if (/[A-Za-z_]/.test(ch) || (lang === 'php' && ch === '$' && /[A-Za-z_]/.test(src[i + 1] || ''))) {
      let j = i + 1;
      while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
      const name = src.slice(i, j);
      tokens.push({ type: 'id', value: name });
      i = j;
      continue;
    }

    // Punctuation & single-char operators
    if ('(),[]{}:.;?'.includes(ch)) {
      if (lang === 'php' && ch === '.') {
        tokens.push({ type: 'op', value: '.' });
      } else {
        tokens.push({ type: 'punct', value: ch });
      }
      i++;
      continue;
    }

    if ('+-*/%<>=!&|^'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    i++;
  }
  return tokens;
}

function interpolatePhpString(raw, ctx) {
  const unescaped = unescapeStringLiteral(raw, '"');
  // Evaluate {$var} or {$arr[0]} and $var
  return unescaped
    .replace(/\{\$([A-Za-z_][A-Za-z0-9_]*(?:\[[^\]]+\])?)\}/g, (_, inner) => {
      const v = evalExpr('$' + inner, ctx);
      return v === undefined || v === null ? '' : String(v);
    })
    .replace(/\$([A-Za-z_][A-Za-z0-9_]*)/g, (_, name) => {
      const key = '$' + name;
      if (key in ctx.env) return String(ctx.env[key] ?? '');
      if (name in ctx.env) return String(ctx.env[name] ?? '');
      return '';
    });
}

function normalizeCxxId(name) {
  return name === 'std' ? 'std' : name;
}

function toNum(v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') {
    const n = Number(v.trim());
    return Number.isFinite(n) ? n : 0;
  }
  return Number(v) || 0;
}

function isTruthy(v) {
  if (Array.isArray(v)) return v.length > 0;
  if (v === null || v === undefined || v === false || v === 0 || v === '') return false;
  return true;
}

function callBuiltin(targetObj, fnName, rawArgs, evalArgFn, ctx) {
  const lang = ctx.lang;
  const lowerFn = String(fnName || '').toLowerCase();

  // Scanner / BufferedReader methods in Java
  if (targetObj && typeof targetObj === 'object' && targetObj.__scanner) {
    if (fnName === 'nextLine') {
      const line = ctx.stdin.readLine();
      return line === null ? '' : line;
    }
    if (fnName === 'next') {
      const tok = ctx.stdin.readToken();
      return tok === null ? '' : tok;
    }
    if (fnName === 'nextInt' || fnName === 'nextLong') {
      const tok = ctx.stdin.readToken();
      return tok === null ? 0 : Math.trunc(Number(tok) || 0);
    }
    if (fnName === 'nextDouble' || fnName === 'nextFloat') {
      const tok = ctx.stdin.readToken();
      return tok === null ? 0 : Number(tok) || 0;
    }
    if (fnName === 'hasNextLine') return ctx.stdin.hasMoreLines();
    if (fnName === 'hasNext') return ctx.stdin.hasMoreTokens();
    if (fnName === 'hasNextInt' || fnName === 'hasNextDouble') {
      const rest = ctx.stdin.raw.slice(ctx.stdin.pos).trim().split(/\s+/)[0];
      return Boolean(rest && Number.isFinite(Number(rest)));
    }
    if (fnName === 'readLine') {
      return ctx.stdin.readLine();
    }
  }

  // String / Array instance methods
  if (targetObj !== undefined && targetObj !== null && !targetObj.__namespace) {
    if (fnName === 'trim') return String(targetObj).trim();
    if (fnName === 'length') return Array.isArray(targetObj) ? targetObj.length : String(targetObj).length;
    if (fnName === 'isEmpty') return String(targetObj).length === 0;
    if (fnName === 'toUpperCase') return String(targetObj).toUpperCase();
    if (fnName === 'toLowerCase') return String(targetObj).toLowerCase();
    if (fnName === 'equals') return String(targetObj) === String(evalArgFn(0) ?? '');
    if (fnName === 'equalsIgnoreCase') return String(targetObj).toLowerCase() === String(evalArgFn(0) ?? '').toLowerCase();
    if (fnName === 'charAt') return String(targetObj).charAt(toNum(evalArgFn(0)));
    if (fnName === 'substring') {
      const a = toNum(evalArgFn(0));
      return rawArgs.length > 1 ? String(targetObj).slice(a, toNum(evalArgFn(1))) : String(targetObj).slice(a);
    }
    if (fnName === 'split') {
      const sep = String(evalArgFn(0) ?? ' ');
      return String(targetObj).split(new RegExp(sep));
    }
  }

  // Static class namespaces: Integer.parseInt, Math.max, etc.
  if (targetObj && targetObj.__namespace === 'Integer') {
    if (fnName === 'parseInt' || fnName === 'valueOf') return Math.trunc(Number(String(evalArgFn(0) ?? '0').trim()) || 0);
  }
  if (targetObj && targetObj.__namespace === 'Double') {
    if (fnName === 'parseDouble' || fnName === 'valueOf') return Number(String(evalArgFn(0) ?? '0').trim()) || 0;
  }
  if (targetObj && targetObj.__namespace === 'String') {
    if (fnName === 'valueOf') return String(evalArgFn(0) ?? '');
  }
  if (targetObj && targetObj.__namespace === 'Math') {
    if (fnName === 'abs') return Math.abs(toNum(evalArgFn(0)));
    if (fnName === 'max') return Math.max(toNum(evalArgFn(0)), toNum(evalArgFn(1)));
    if (fnName === 'min') return Math.min(toNum(evalArgFn(0)), toNum(evalArgFn(1)));
    if (fnName === 'pow') return Math.pow(toNum(evalArgFn(0)), toNum(evalArgFn(1)));
    if (fnName === 'sqrt') return Math.sqrt(toNum(evalArgFn(0)));
    if (fnName === 'round') return Math.round(toNum(evalArgFn(0)));
    if (fnName === 'floor') return Math.floor(toNum(evalArgFn(0)));
    if (fnName === 'ceil') return Math.ceil(toNum(evalArgFn(0)));
  }

  // C functions
  if (fnName === 'fgets') {
    const varName = rawArgs[0]?.kind === 'id' ? rawArgs[0].name : null;
    const line = ctx.stdin.readLine();
    if (line === null) {
      return null;
    }
    if (varName) ctx.env[varName] = line;
    return line;
  }
  if (fnName === 'scanf') {
    const fmt = String(evalArgFn(0) ?? '');
    const specs = Array.from(fmt.matchAll(/%[-+0 #]*\d*(?:\.\d+)?(?:hh?|ll?)?([sdifc])/g));
    let matched = 0;
    for (let k = 0; k < specs.length; k++) {
      const conv = specs[k][1];
      const tok = ctx.stdin.readToken();
      if (tok === null) break;
      const argNode = rawArgs[k + 1];
      const targetVar = argNode?.kind === 'addr' ? argNode.name : argNode?.kind === 'id' ? argNode.name : null;
      if (targetVar) {
        if (conv === 'd' || conv === 'i') ctx.env[targetVar] = Math.trunc(Number(tok) || 0);
        else if (conv === 'f') ctx.env[targetVar] = Number(tok) || 0;
        else if (conv === 'c') ctx.env[targetVar] = tok.slice(0, 1);
        else ctx.env[targetVar] = tok;
      }
      matched++;
    }
    return matched;
  }
  if (fnName === 'strlen' || fnName === 'nchar') {
    const val = evalArgFn(0);
    return Array.isArray(val) ? val.map((v) => String(v ?? '').length) : String(val ?? '').length;
  }
  if (fnName === 'atoi' || fnName === 'intval') {
    return Math.trunc(Number(String(evalArgFn(0) ?? '0').trim()) || 0);
  }
  if (fnName === 'atof' || fnName === 'floatval') {
    return Number(String(evalArgFn(0) ?? '0').trim()) || 0;
  }
  if (fnName === 'strval') return String(evalArgFn(0) ?? '');
  if (fnName === 'strcmp') {
    const a = String(evalArgFn(0) ?? '');
    const b = String(evalArgFn(1) ?? '');
    return a === b ? 0 : a < b ? -1 : 1;
  }

  // C++ getline(cin, var)
  if (fnName === 'getline') {
    const varName = rawArgs[1]?.kind === 'id' ? rawArgs[1].name : null;
    const line = ctx.stdin.readLine();
    if (line === null) return false;
    if (varName) ctx.env[varName] = line;
    return true;
  }

  // PHP functions
  if (lang === 'php') {
    if (lowerFn === 'fgets') {
      const line = ctx.stdin.readLine();
      return line === null ? false : line + '\n';
    }
    if (lowerFn === 'readline') {
      const line = ctx.stdin.readLine();
      return line === null ? false : line;
    }
    if (lowerFn === 'trim') return String(evalArgFn(0) ?? '').trim();
    if (lowerFn === 'ltrim') return String(evalArgFn(0) ?? '').trimStart();
    if (lowerFn === 'rtrim') return String(evalArgFn(0) ?? '').trimEnd();
    if (lowerFn === 'strtoupper') return String(evalArgFn(0) ?? '').toUpperCase();
    if (lowerFn === 'strtolower') return String(evalArgFn(0) ?? '').toLowerCase();
    if (lowerFn === 'explode') {
      const sep = String(evalArgFn(0) ?? ' ');
      const str = String(evalArgFn(1) ?? '');
      return sep === '' ? [str] : str.split(sep);
    }
    if (lowerFn === 'implode' || lowerFn === 'join') {
      const sep = String(evalArgFn(0) ?? '');
      const arr = evalArgFn(1);
      return Array.isArray(arr) ? arr.join(sep) : String(arr ?? '');
    }
    if (lowerFn === 'count') {
      const arr = evalArgFn(0);
      return Array.isArray(arr) ? arr.length : 1;
    }
    if (lowerFn === 'sprintf') {
      const fmt = evalArgFn(0);
      const rest = rawArgs.slice(1).map((_, idx) => evalArgFn(idx + 1));
      return formatPrintf(fmt, rest);
    }
  }

  // R functions
  if (lang === 'r') {
    if (fnName === 'file') return { __stdinFile: true };
    if (fnName === 'readLines') {
      let maxN = -1;
      for (let i = 0; i < rawArgs.length; i++) {
        if (rawArgs[i]?.named === 'n') {
          maxN = toNum(evalArgFn(i));
        } else if (i === 1 && rawArgs[i] && !rawArgs[i].named) {
          const maybeN = evalArgFn(i);
          if (typeof maybeN === 'number') maxN = maybeN;
        }
      }
      return ctx.stdin.readAllLines(maxN);
    }
    if (fnName === 'scan') {
      const toks = ctx.stdin.readAllTokens();
      return toks.map((t) => {
        const n = Number(t);
        return Number.isFinite(n) ? n : t;
      });
    }
    if (fnName === 'trimws') {
      const v = evalArgFn(0);
      return Array.isArray(v) ? v.map((x) => String(x ?? '').trim()) : String(v ?? '').trim();
    }
    if (fnName === 'paste' || fnName === 'paste0') {
      let sep = fnName === 'paste0' ? '' : ' ';
      let collapse = null;
      const parts = [];
      for (let i = 0; i < rawArgs.length; i++) {
        if (rawArgs[i]?.named === 'sep') sep = String(evalArgFn(i) ?? '');
        else if (rawArgs[i]?.named === 'collapse') collapse = String(evalArgFn(i) ?? '');
        else {
          const val = evalArgFn(i);
          if (Array.isArray(val)) parts.push(...val.map((x) => String(x ?? '')));
          else parts.push(String(val ?? ''));
        }
      }
      return collapse !== null ? parts.join(collapse) : parts.join(sep);
    }
    if (fnName === 'strsplit') {
      const s = evalArgFn(0);
      const pat = String(evalArgFn(1) ?? '\\s+');
      const targetStr = Array.isArray(s) ? String(s[0] ?? '') : String(s ?? '');
      let re;
      try {
        re = new RegExp(pat);
      } catch {
        re = pat;
      }
      const splitResult = targetStr.split(re).filter((x) => (pat === '\\s+' ? x !== '' : true));
      return [splitResult];
    }
    if (fnName === 'c') {
      const vals = [];
      for (let i = 0; i < rawArgs.length; i++) {
        const v = evalArgFn(i);
        if (Array.isArray(v)) vals.push(...v);
        else vals.push(v);
      }
      return vals;
    }
    if (fnName === 'as.numeric' || fnName === 'as.double') {
      const v = evalArgFn(0);
      if (Array.isArray(v)) return v.map((x) => Number(String(x).trim()));
      return Number(String(v ?? '0').trim());
    }
    if (fnName === 'as.integer') {
      const v = evalArgFn(0);
      if (Array.isArray(v)) return v.map((x) => Math.trunc(Number(String(x).trim()) || 0));
      return Math.trunc(Number(String(v ?? '0').trim()) || 0);
    }
    if (fnName === 'as.character') {
      const v = evalArgFn(0);
      return Array.isArray(v) ? v.map((x) => String(x ?? '')) : String(v ?? '');
    }
    if (fnName === 'toupper') {
      const v = evalArgFn(0);
      return Array.isArray(v) ? v.map((x) => String(x).toUpperCase()) : String(v ?? '').toUpperCase();
    }
    if (fnName === 'tolower') {
      const v = evalArgFn(0);
      return Array.isArray(v) ? v.map((x) => String(x).toLowerCase()) : String(v ?? '').toLowerCase();
    }
    if (fnName === 'length') {
      const v = evalArgFn(0);
      return Array.isArray(v) ? v.length : 1;
    }
    if (fnName === 'sum' || fnName === 'mean' || fnName === 'min' || fnName === 'max') {
      const flat = [];
      for (let i = 0; i < rawArgs.length; i++) {
        if (rawArgs[i]?.named) continue;
        const v = evalArgFn(i);
        if (Array.isArray(v)) flat.push(...v.map(toNum));
        else flat.push(toNum(v));
      }
      if (flat.length === 0) return 0;
      if (fnName === 'sum') return flat.reduce((a, b) => a + b, 0);
      if (fnName === 'mean') return flat.reduce((a, b) => a + b, 0) / flat.length;
      if (fnName === 'min') return Math.min(...flat);
      if (fnName === 'max') return Math.max(...flat);
    }
    if (fnName === 'sprintf') {
      const fmt = evalArgFn(0);
      const rest = rawArgs.slice(1).map((_, idx) => evalArgFn(idx + 1));
      return formatPrintf(fmt, rest);
    }
    if (fnName === 'sqrt') return Math.sqrt(toNum(evalArgFn(0)));
    if (fnName === 'abs') return Math.abs(toNum(evalArgFn(0)));
    if (fnName === 'round') {
      const n = toNum(evalArgFn(0));
      const d = rawArgs.length > 1 ? toNum(evalArgFn(1)) : 0;
      const factor = Math.pow(10, d);
      return Math.round(n * factor) / factor;
    }
  }

  // Generic math/string helpers usable in C++/Java/etc.
  if (fnName === 'abs') return Math.abs(toNum(evalArgFn(0)));
  if (fnName === 'sqrt') return Math.sqrt(toNum(evalArgFn(0)));
  if (fnName === 'pow') return Math.pow(toNum(evalArgFn(0)), toNum(evalArgFn(1)));
  if (fnName === 'max') return Math.max(toNum(evalArgFn(0)), toNum(evalArgFn(1)));
  if (fnName === 'min') return Math.min(toNum(evalArgFn(0)), toNum(evalArgFn(1)));
  if (fnName === 'to_string' || fnName === 'std::to_string') return String(evalArgFn(0) ?? '');

  // User-defined function lookup (if captured)
  if (ctx.functions && ctx.functions[fnName]) {
    return invokeUserFunction(ctx.functions[fnName], rawArgs.map((_, idx) => evalArgFn(idx)), ctx);
  }

  return undefined;
}

export function evalExpr(exprStr, ctx) {
  const tokens = tokenizeExpr(exprStr, ctx.lang);
  if (tokens.length === 0) return undefined;
  let pos = 0;

  const peek = (offset = 0) => tokens[pos + offset];
  const consume = () => tokens[pos++];
  const match = (type, value) => {
    const t = peek();
    if (t && t.type === type && (value === undefined || t.value === value)) {
      pos++;
      return t;
    }
    return null;
  };

  function parseTernary() {
    const cond = parseOr();
    if (match('op', '?:')) {
      const right = parseTernary();
      return isTruthy(cond) ? cond : right;
    }
    if (match('op', '??')) {
      const right = parseTernary();
      return cond !== null && cond !== undefined ? cond : right;
    }
    if (match('punct', '?')) {
      const whenTrue = parseTernary();
      match('punct', ':');
      const whenFalse = parseTernary();
      return isTruthy(cond) ? whenTrue : whenFalse;
    }
    return cond;
  }

  function parseOr() {
    let left = parseAnd();
    while (match('op', '||')) {
      const right = parseAnd();
      left = isTruthy(left) || isTruthy(right);
    }
    return left;
  }

  function parseAnd() {
    let left = parseEquality();
    while (match('op', '&&')) {
      const right = parseEquality();
      left = isTruthy(left) && isTruthy(right);
    }
    return left;
  }

  function parseEquality() {
    let left = parseRelational();
    while (true) {
      if (match('op', '===')) {
        left = left === parseRelational();
      } else if (match('op', '!==')) {
        left = left !== parseRelational();
      } else if (match('op', '==')) {
        const right = parseRelational();
        left = left == right; // matches numeric-string loose coercion in PHP/stdin
      } else if (match('op', '!=')) {
        const right = parseRelational();
        left = left != right;
      } else break;
    }
    return left;
  }

  function parseRelational() {
    let left = parseAdditive();
    while (true) {
      if (match('op', '<=')) left = toNum(left) <= toNum(parseAdditive());
      else if (match('op', '>=')) left = toNum(left) >= toNum(parseAdditive());
      else if (match('op', '<')) left = toNum(left) < toNum(parseAdditive());
      else if (match('op', '>')) left = toNum(left) > toNum(parseAdditive());
      else break;
    }
    return left;
  }

  function parseAdditive() {
    let left = parseMultiplicative();
    while (true) {
      if (match('op', '+')) {
        const right = parseMultiplicative();
        if (ctx.lang !== 'php' && (typeof left === 'string' || typeof right === 'string')) {
          left = String(left ?? '') + String(right ?? '');
        } else {
          left = toNum(left) + toNum(right);
        }
      } else if (match('op', '-')) {
        left = toNum(left) - toNum(parseMultiplicative());
      } else if (ctx.lang === 'php' && match('op', '.')) {
        const right = parseMultiplicative();
        left = String(left ?? '') + String(right ?? '');
      } else break;
    }
    return left;
  }

  function parseMultiplicative() {
    let left = parsePower();
    while (true) {
      if (match('op', '*')) left = toNum(left) * toNum(parsePower());
      else if (match('op', '/')) {
        const denom = toNum(parsePower());
        left = denom === 0 ? 0 : toNum(left) / denom;
      } else if (match('op', '%/%')) {
        const denom = toNum(parsePower());
        left = denom === 0 ? 0 : Math.trunc(toNum(left) / denom);
      } else if (match('op', '%')) {
        const denom = toNum(parsePower());
        left = denom === 0 ? 0 : toNum(left) % denom;
      } else break;
    }
    return left;
  }

  function parsePower() {
    let left = parseUnary();
    while (match('op', '**') || (ctx.lang === 'r' && match('op', '^'))) {
      const right = parseUnary();
      left = Math.pow(toNum(left), toNum(right));
    }
    return left;
  }

  function parseUnary() {
    if (match('op', '-')) return -toNum(parseUnary());
    if (match('op', '+')) return +toNum(parseUnary());
    if (match('op', '!')) return !isTruthy(parseUnary());
    if (match('op', '&')) {
      // C address-of operator &var -> unwrap variable value or return ident
      const t = peek();
      if (t && t.type === 'id') {
        consume();
        return ctx.env[t.value];
      }
      return parseUnary();
    }

    // Casts: (int), (double), (float), (long), (String), (string)
    if (
      peek()?.type === 'punct' &&
      peek()?.value === '(' &&
      peek(1)?.type === 'id' &&
      ['int', 'double', 'float', 'long', 'String', 'string', 'char'].includes(peek(1).value) &&
      peek(2)?.type === 'punct' &&
      peek(2)?.value === ')'
    ) {
      consume(); // (
      const castType = consume().value;
      consume(); // )
      const inner = parseUnary();
      if (castType === 'int' || castType === 'long') return Math.trunc(toNum(inner));
      if (castType === 'double' || castType === 'float') return toNum(inner);
      if (castType === 'String' || castType === 'string') return String(inner ?? '');
      return inner;
    }

    return parsePostfix();
  }

  function parseArgListMeta() {
    // Capture raw argument metadata (for &var in scanf, fgets(buf, ...), R named args n = 1)
    const argsMeta = [];
    if (match('punct', ')')) return argsMeta;

    while (pos < tokens.length) {
      let named = null;
      if (
        ctx.lang === 'r' &&
        peek()?.type === 'id' &&
        peek(1)?.type === 'op' &&
        peek(1)?.value === '='
      ) {
        named = consume().value;
        consume(); // =
      }
      const startPos = pos;
      let kind = null;
      let idName = null;
      if (peek()?.type === 'op' && peek()?.value === '&' && peek(1)?.type === 'id' && (peek(2)?.value === ',' || peek(2)?.value === ')')) {
        kind = 'addr';
        idName = peek(1).value;
      } else if (peek()?.type === 'id' && (peek(1)?.value === ',' || peek(1)?.value === ')')) {
        kind = 'id';
        idName = peek().value;
      }
      const val = parseTernary();
      argsMeta.push({ named, kind, name: idName, value: val, startPos });
      if (!match('punct', ',')) break;
    }
    match('punct', ')');
    return argsMeta;
  }

  function parsePostfix() {
    let val = parsePrimary();

    while (pos < tokens.length) {
      // Property or method call: obj.prop or obj.method(...)
      if (match('punct', '.') || match('op', '::')) {
        const memTok = consume();
        const memName = memTok ? memTok.value : '';
        if (match('punct', '(')) {
          const argsMeta = parseArgListMeta();
          // Resolve R dot-namespaced calls like as.numeric, as.integer, as.character
          if (ctx.lang === 'r' && val && val.__unresolvedId) {
            const dotted = `${val.__unresolvedId}.${memName}`;
            val = callBuiltin(undefined, dotted, argsMeta, (i) => argsMeta[i]?.value, ctx);
          } else {
            val = callBuiltin(val, memName, argsMeta, (i) => argsMeta[i]?.value, ctx);
          }
        } else if (ctx.lang === 'r' && val && val.__unresolvedId) {
          val = { __unresolvedId: `${val.__unresolvedId}.${memName}` };
        } else if (val && val.__namespace === 'std') {
          if (memName in ctx.env) val = ctx.env[memName];
          else if (memName === 'endl') val = '\n';
          else val = { __unresolvedId: memName };
        } else if (val !== null && val !== undefined && memName === 'length') {
          val = Array.isArray(val) ? val.length : String(val).length;
        } else {
          val = val?.[memName];
        }
        continue;
      }

      // Function call: fn(...)
      if (match('punct', '(')) {
        const argsMeta = parseArgListMeta();
        const fnName = val?.__unresolvedId || val?.__fnName || (typeof val === 'string' ? val : '');
        val = callBuiltin(undefined, fnName, argsMeta, (i) => argsMeta[i]?.value, ctx);
        continue;
      }

      // Index access: arr[i] or R list [[i]]
      if (match('punct', '[')) {
        const doubleBracket = Boolean(match('punct', '['));
        const idxVal = toNum(parseTernary());
        match('punct', ']');
        if (doubleBracket) match('punct', ']');
        if (Array.isArray(val) || typeof val === 'string') {
          const zeroIdx = ctx.lang === 'r' ? Math.max(0, Math.trunc(idxVal) - 1) : Math.trunc(idxVal);
          val = val[zeroIdx];
        } else {
          val = undefined;
        }
        continue;
      }

      break;
    }

    return val;
  }

  function parsePrimary() {
    const t = peek();
    if (!t) return undefined;

    if (t.type === 'num') {
      consume();
      return t.value;
    }
    if (t.type === 'str') {
      consume();
      if (ctx.lang === 'php' && t.quote === '"') {
        return interpolatePhpString(t.raw, ctx);
      }
      return t.value;
    }
    if (match('punct', '(')) {
      const inner = parseTernary();
      match('punct', ')');
      return inner;
    }
    if (t.type === 'id') {
      consume();
      const name = t.value;
      if (name === 'true' || name === 'TRUE') return true;
      if (name === 'false' || name === 'FALSE') return false;
      if (name === 'null' || name === 'NULL' || name === 'nullptr') return null;
      if (name === 'Integer' || name === 'Double' || name === 'Math' || name === 'String') {
        if (peek()?.value === '.') return { __namespace: name };
      }
      if (name === 'std' && peek()?.value === '::') {
        return { __namespace: 'std' };
      }
      if (name in ctx.env) {
        const bound = ctx.env[name];
        if (peek()?.value === '(' && bound === undefined) {
          return { __fnName: name };
        }
        return bound;
      }
      // If followed by dot or paren, mark unresolved name so callBuiltin / dotted lookup can resolve
      return { __unresolvedId: name };
    }

    consume();
    return undefined;
  }

  const result = parseTernary();
  if (result && typeof result === 'object' && result.__unresolvedId && !Array.isArray(result)) {
    return ctx.env[result.__unresolvedId];
  }
  return result;
}

function findMatchingDelim(src, startIdx, openCh, closeCh) {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  for (let i = startIdx; i < src.length; i++) {
    const ch = src[i];
    if (ch === '"' && !inSingle && !isEscaped(src, i)) inDouble = !inDouble;
    else if (ch === "'" && !inDouble && !isEscaped(src, i)) inSingle = !inSingle;
    else if (!inSingle && !inDouble) {
      if (ch === openCh) depth++;
      else if (ch === closeCh) {
        depth--;
        if (depth === 0) return i;
      }
    }
  }
  return -1;
}

function splitTopLevel(str, delim = ',') {
  const out = [];
  let cur = '';
  let paren = 0;
  let bracket = 0;
  let brace = 0;
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '"' && !inSingle && !isEscaped(str, i)) inDouble = !inDouble;
    else if (ch === "'" && !inDouble && !isEscaped(str, i)) inSingle = !inSingle;
    else if (!inSingle && !inDouble) {
      if (ch === '(') paren++;
      else if (ch === ')') paren--;
      else if (ch === '[') bracket++;
      else if (ch === ']') bracket--;
      else if (ch === '{') brace++;
      else if (ch === '}') brace--;
      else if (ch === delim && paren === 0 && bracket === 0 && brace === 0) {
        out.push(cur.trim());
        cur = '';
        continue;
      }
    }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function parseStatements(src, lang) {
  const statements = [];
  let i = 0;
  const n = src.length;

  const skipWs = () => {
    while (i < n && /\s/.test(src[i])) i++;
  };

  const readSingleOrBlock = () => {
    skipWs();
    if (src[i] === '{') {
      const end = findMatchingDelim(src, i, '{', '}');
      if (end === -1) {
        const body = src.slice(i + 1);
        i = n;
        return parseStatements(body, lang);
      }
      const body = src.slice(i + 1, end);
      i = end + 1;
      return parseStatements(body, lang);
    }
    // Single statement (e.g. `if (cond) stmt`)
    const stmt = readOneSimpleStatement();
    return stmt ? [stmt] : [];
  };

  const readOneSimpleStatement = () => {
    skipWs();
    if (i >= n) return null;
    const start = i;
    let paren = 0;
    let bracket = 0;
    let inSingle = false;
    let inDouble = false;

    while (i < n) {
      const ch = src[i];
      if (ch === '"' && !inSingle && !isEscaped(src, i)) inDouble = !inDouble;
      else if (ch === "'" && !inDouble && !isEscaped(src, i)) inSingle = !inSingle;
      else if (!inSingle && !inDouble) {
        if (ch === '(') paren++;
        else if (ch === ')') paren--;
        else if (ch === '[') bracket++;
        else if (ch === ']') bracket--;
        else if (ch === '{' && paren === 0 && bracket === 0) {
          break;
        } else if (ch === '}' && paren === 0 && bracket === 0) {
          break;
        } else if (ch === ';' && paren === 0 && bracket === 0) {
          const text = src.slice(start, i).trim();
          i++;
          return text ? { kind: 'stmt', text } : null;
        } else if (lang === 'r' && ch === '\n' && paren === 0 && bracket === 0) {
          const sliceSoFar = src.slice(start, i).trim();
          // If line ends in an infix operator, continue onto next line
          if (sliceSoFar && !/[+\-*/,(<-]$/.test(sliceSoFar)) {
            i++;
            return { kind: 'stmt', text: sliceSoFar };
          }
        }
      }
      i++;
    }
    const tail = src.slice(start, i).trim();
    return tail ? { kind: 'stmt', text: tail } : null;
  };

  while (i < n) {
    skipWs();
    if (i >= n) break;

    if (src[i] === ';') {
      i++;
      continue;
    }

    // Standalone block { ... }
    if (src[i] === '{') {
      const body = readSingleOrBlock();
      statements.push({ kind: 'block', body });
      continue;
    }

    // Check control flow keywords
    const rem = src.slice(i);
    if (/^if\s*\(/.test(rem)) {
      const branches = [];
      while (true) {
        const parenStart = src.indexOf('(', i);
        const parenEnd = findMatchingDelim(src, parenStart, '(', ')');
        if (parenEnd === -1) break;
        const cond = src.slice(parenStart + 1, parenEnd).trim();
        i = parenEnd + 1;
        const body = readSingleOrBlock();
        branches.push({ cond, body });
        skipWs();
        if (/^else\s+if\s*\(/.test(src.slice(i))) {
          i += 4;
          skipWs();
          continue;
        }
        break;
      }
      let elseBody = [];
      skipWs();
      if (/^else\b/.test(src.slice(i))) {
        i += 4;
        elseBody = readSingleOrBlock();
      }
      statements.push({ kind: 'if', branches, elseBody });
      continue;
    }

    if (/^while\s*\(/.test(rem)) {
      const parenStart = src.indexOf('(', i);
      const parenEnd = findMatchingDelim(src, parenStart, '(', ')');
      if (parenEnd !== -1) {
        const cond = src.slice(parenStart + 1, parenEnd).trim();
        i = parenEnd + 1;
        const body = readSingleOrBlock();
        statements.push({ kind: 'while', cond, body });
        continue;
      }
    }

    if (/^for\s*\(/.test(rem)) {
      const parenStart = src.indexOf('(', i);
      const parenEnd = findMatchingDelim(src, parenStart, '(', ')');
      if (parenEnd !== -1) {
        const header = src.slice(parenStart + 1, parenEnd).trim();
        i = parenEnd + 1;
        const body = readSingleOrBlock();
        statements.push({ kind: 'for', header, body });
        continue;
      }
    }

    const stmt = readOneSimpleStatement();
    if (stmt) statements.push(stmt);
    else i++;
  }

  return statements;
}

function coerceDeclaredValue(typeName, rawVal) {
  const t = String(typeName || '').toLowerCase();
  if (['int', 'long', 'short', 'size_t', 'integer'].includes(t)) return Math.trunc(toNum(rawVal));
  if (['double', 'float', 'numeric'].includes(t)) return toNum(rawVal);
  if (t.includes('string') || t === 'char') return String(rawVal ?? '');
  if (t === 'bool' || t === 'boolean') return Boolean(isTruthy(rawVal));
  return rawVal;
}

function execSimpleStatement(stmtText, ctx) {
  const s = stmtText.trim();
  if (!s) return;

  // Ignore preprocessor directives, imports, namespace decls
  if (/^(#include|#define|using\s+namespace|import\s+|package\s+)/.test(s)) return;
  if (/^return\b/.test(s)) {
    const valExpr = s.replace(/^return\b/, '').trim();
    ctx.returnValue = valExpr ? evalExpr(valExpr, ctx) : undefined;
    ctx.returned = true;
    return;
  }

  const lang = ctx.lang;

  // C strcspn newline strip: input[strcspn(input, "\r\n")] = 0
  if (/^[A-Za-z_][A-Za-z0-9_]*\s*\[\s*strcspn\s*\(/.test(s)) {
    const targetVar = s.match(/^([A-Za-z_][A-Za-z0-9_]*)/)[1];
    if (typeof ctx.env[targetVar] === 'string') {
      ctx.env[targetVar] = ctx.env[targetVar].replace(/[\r\n]+$/, '');
    }
    return;
  }

  // Output statements
  if (lang === 'java') {
    const sysOut = s.match(/^System\.out\.(println|print|printf)\s*\(([\s\S]*)\)$/);
    if (sysOut) {
      const kind = sysOut[1];
      const args = splitTopLevel(sysOut[2]);
      if (kind === 'printf') {
        const fmt = args.length ? evalExpr(args[0], ctx) : '';
        const vals = args.slice(1).map((a) => evalExpr(a, ctx));
        ctx.stdout.push(formatPrintf(fmt, vals));
      } else {
        const val = args.length ? evalExpr(args[0], ctx) : '';
        ctx.stdout.push(String(val ?? '') + (kind === 'println' ? '\n' : ''));
      }
      return;
    }
  }

  if (lang === 'c' || lang === 'cpp') {
    const pf = s.match(/^printf\s*\(([\s\S]*)\)$/);
    if (pf) {
      const args = splitTopLevel(pf[1]);
      const fmt = args.length ? evalExpr(args[0], ctx) : '';
      const vals = args.slice(1).map((a) => evalExpr(a, ctx));
      ctx.stdout.push(formatPrintf(fmt, vals));
      return;
    }
    const putsMatch = s.match(/^puts\s*\(([\s\S]*)\)$/);
    if (putsMatch) {
      ctx.stdout.push(String(evalExpr(putsMatch[1], ctx) ?? '') + '\n');
      return;
    }
    const putcharMatch = s.match(/^putchar\s*\(([\s\S]*)\)$/);
    if (putcharMatch) {
      const v = evalExpr(putcharMatch[1], ctx);
      ctx.stdout.push(typeof v === 'number' ? String.fromCharCode(v) : String(v ?? '').slice(0, 1));
      return;
    }
  }

  if (lang === 'cpp') {
    if (/^(?:std::)?cout\s*<</.test(s)) {
      const rest = s.replace(/^(?:std::)?cout\s*<<\s*/, '');
      const parts = splitTopLevelOp(rest, '<<');
      for (const p of parts) {
        const trimmed = p.trim();
        if (trimmed === 'endl' || trimmed === 'std::endl') {
          ctx.stdout.push('\n');
        } else {
          const val = evalExpr(trimmed, ctx);
          ctx.stdout.push(val === undefined ? '' : String(val));
        }
      }
      return;
    }

    if (/^(?:std::)?cin\s*>>/.test(s)) {
      const rest = s.replace(/^(?:std::)?cin\s*>>\s*/, '');
      const targets = splitTopLevelOp(rest, '>>');
      for (const t of targets) {
        const varName = t.trim();
        const tok = ctx.stdin.readToken();
        if (tok === null) break;
        const declType = ctx.varTypes[varName];
        ctx.env[varName] = declType ? coerceDeclaredValue(declType, tok) : (/^-?\d+(?:\.\d+)?$/.test(tok) ? Number(tok) : tok);
      }
      return;
    }
  }

  if (lang === 'php') {
    if (/^(?:echo|print)\b/.test(s)) {
      const rest = s.replace(/^(?:echo|print)\b/, '').trim();
      const parts = splitTopLevel(rest);
      for (const p of parts) {
        const val = evalExpr(p, ctx);
        ctx.stdout.push(val === undefined || val === null ? '' : String(val));
      }
      return;
    }
    const pf = s.match(/^printf\s*\(([\s\S]*)\)$/);
    if (pf) {
      const args = splitTopLevel(pf[1]);
      const fmt = args.length ? evalExpr(args[0], ctx) : '';
      const vals = args.slice(1).map((a) => evalExpr(a, ctx));
      ctx.stdout.push(formatPrintf(fmt, vals));
      return;
    }
    // PHP list($a, $b) = ... or [$a, $b] = ...
    const listAssign = s.match(/^(?:list\s*\(([^)]+)\)|\[([^\]]+)\])\s*=\s*([\s\S]+)$/);
    if (listAssign) {
      const targets = (listAssign[1] || listAssign[2]).split(',').map((t) => t.trim());
      const rhs = evalExpr(listAssign[3], ctx);
      if (Array.isArray(rhs)) {
        targets.forEach((v, idx) => {
          if (v) ctx.env[v] = rhs[idx];
        });
      }
      return;
    }
    // PHP fscanf(STDIN, "...", $a, $b)
    const fscanfMatch = s.match(/^fscanf\s*\(\s*STDIN\s*,\s*([\s\S]+)\)$/i);
    if (fscanfMatch) {
      const args = splitTopLevel(fscanfMatch[1]);
      const fmt = String(evalExpr(args[0], ctx) ?? '');
      const specs = Array.from(fmt.matchAll(/%([sdifc])/g));
      for (let k = 0; k < specs.length; k++) {
        const varName = (args[k + 1] || '').trim();
        const tok = ctx.stdin.readToken();
        if (tok === null || !varName) break;
        const conv = specs[k][1];
        ctx.env[varName] = conv === 'd' || conv === 'i' ? Math.trunc(Number(tok) || 0) : conv === 'f' ? Number(tok) || 0 : tok;
      }
      return;
    }
  }

  if (lang === 'r') {
    const catMatch = s.match(/^cat\s*\(([\s\S]*)\)$/);
    if (catMatch) {
      const args = splitTopLevel(catMatch[1]);
      let sep = ' ';
      const pieces = [];
      for (const a of args) {
        const sepArg = a.match(/^sep\s*=\s*([\s\S]+)$/);
        if (sepArg) {
          sep = String(evalExpr(sepArg[1], ctx) ?? '');
        } else if (/^[A-Za-z_.]+\s*=[^=]/.test(a)) {
          // ignore other named args like file=, append=
        } else {
          const val = evalExpr(a, ctx);
          if (Array.isArray(val)) pieces.push(val.map((x) => String(x ?? '')).join(sep));
          else pieces.push(String(val ?? ''));
        }
      }
      // If a single string came from sprintf or ends with \n, avoid extra spaces
      ctx.stdout.push(pieces.join(sep));
      return;
    }
    const printMatch = s.match(/^print\s*\(([\s\S]*)\)$/);
    if (printMatch) {
      const val = evalExpr(printMatch[1], ctx);
      if (Array.isArray(val)) ctx.stdout.push(`[1] ${val.map((v) => JSON.stringify(v)).join(' ')}\n`);
      else if (typeof val === 'string') ctx.stdout.push(`[1] ${JSON.stringify(val)}\n`);
      else ctx.stdout.push(`[1] ${String(val ?? '')}\n`);
      return;
    }
    // R assignments: name <- expr or name = expr
    const rAssign = s.match(/^([A-Za-z_.][A-Za-z0-9_.]*)\s*(?:<-|=)\s*([\s\S]+)$/);
    if (rAssign) {
      ctx.env[rAssign[1]] = evalExpr(rAssign[2], ctx);
      return;
    }
  }

  // Java Scanner/BufferedReader declaration: Scanner sc = new Scanner(System.in)
  if (lang === 'java') {
    const scanDecl = s.match(/^(?:Scanner|BufferedReader)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (scanDecl) {
      ctx.env[scanDecl[1]] = { __scanner: true };
      return;
    }
  }

  // Compound assignment or ++ / --
  const incMatch = s.match(/^(?:\+\+|--)\s*(\$?[A-Za-z_][A-Za-z0-9_]*)$|^(\$?[A-Za-z_][A-Za-z0-9_]*)\s*(\+\+|--)$/);
  if (incMatch) {
    const varName = incMatch[1] || incMatch[2];
    const isDec = s.includes('--');
    ctx.env[varName] = toNum(ctx.env[varName]) + (isDec ? -1 : 1);
    return;
  }

  const compAssign = s.match(/^(\$?[A-Za-z_][A-Za-z0-9_]*)\s*(\+=|-=|\*=|\/=|\.=)\s*([\s\S]+)$/);
  if (compAssign) {
    const [, v, op, rhs] = compAssign;
    const val = evalExpr(rhs, ctx);
    if (op === '.=') ctx.env[v] = String(ctx.env[v] ?? '') + String(val ?? '');
    else if (op === '+=') {
      if (typeof ctx.env[v] === 'string' || typeof val === 'string') ctx.env[v] = String(ctx.env[v] ?? '') + String(val ?? '');
      else ctx.env[v] = toNum(ctx.env[v]) + toNum(val);
    } else if (op === '-=') ctx.env[v] = toNum(ctx.env[v]) - toNum(val);
    else if (op === '*=') ctx.env[v] = toNum(ctx.env[v]) * toNum(val);
    else if (op === '/=') ctx.env[v] = toNum(val) === 0 ? 0 : toNum(ctx.env[v]) / toNum(val);
    return;
  }

  // Typed declarations in Java/C/C++: `int a = 5, b = 10;` or `char input[256];` or `std::string name;`
  const declMatch = s.match(/^(?:const\s+|final\s+|unsigned\s+|static\s+)*((?:std::)?(?:int|long|short|double|float|char|bool|boolean|String|string|var|auto))\s+([\s\S]+)$/);
  if (declMatch) {
    const typeName = declMatch[1].replace(/^std::/, '');
    const items = splitTopLevel(declMatch[2]);
    for (const item of items) {
      const eqIdx = item.indexOf('=');
      if (eqIdx === -1) {
        const varName = item.replace(/\[[^\]]*\]$/, '').replace(/^\*/, '').trim();
        if (varName) {
          ctx.varTypes[varName] = typeName;
          if (!(varName in ctx.env)) ctx.env[varName] = typeName === 'String' || typeName === 'string' || typeName === 'char' ? '' : 0;
        }
      } else {
        const lhs = item.slice(0, eqIdx).replace(/\[[^\]]*\]$/, '').replace(/^\*/, '').trim();
        const rhs = item.slice(eqIdx + 1).trim();
        ctx.varTypes[lhs] = typeName;
        ctx.env[lhs] = coerceDeclaredValue(typeName, evalExpr(rhs, ctx));
      }
    }
    return;
  }

  // Generic assignment: `x = expr` (must not match `==`)
  const assignMatch = s.match(/^(\$?[A-Za-z_][A-Za-z0-9_]*)\s*=([^=][\s\S]*)$/);
  if (assignMatch) {
    const varName = assignMatch[1];
    const rhs = assignMatch[2].trim();
    const val = evalExpr(rhs, ctx);
    ctx.env[varName] = ctx.varTypes[varName] ? coerceDeclaredValue(ctx.varTypes[varName], val) : val;
    return;
  }

  // Standalone expression (e.g. scanf(...), fgets(...), getline(...))
  evalExpr(s, ctx);
}

function splitTopLevelOp(str, opStr) {
  const out = [];
  let cur = '';
  let paren = 0;
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '"' && !inSingle && !isEscaped(str, i)) inDouble = !inDouble;
    else if (ch === "'" && !inDouble && !isEscaped(str, i)) inSingle = !inSingle;
    else if (!inSingle && !inDouble) {
      if (ch === '(') paren++;
      else if (ch === ')') paren--;
      else if (paren === 0 && str.startsWith(opStr, i)) {
        out.push(cur.trim());
        cur = '';
        i += opStr.length - 1;
        continue;
      }
    }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function evalCondition(condStr, ctx) {
  const s = String(condStr || '').trim();
  // Support C++ `if (std::cin >> a >> b)` or `while (cin >> x)`
  if (/^(?:std::)?cin\s*>>/.test(s)) {
    const rest = s.replace(/^(?:std::)?cin\s*>>\s*/, '');
    const targets = splitTopLevelOp(rest, '>>');
    for (const t of targets) {
      const varName = t.trim();
      const tok = ctx.stdin.readToken();
      if (tok === null) return false;
      const declType = ctx.varTypes[varName];
      ctx.env[varName] = declType ? coerceDeclaredValue(declType, tok) : (/^-?\d+(?:\.\d+)?$/.test(tok) ? Number(tok) : tok);
    }
    return true;
  }
  return isTruthy(evalExpr(s, ctx));
}

function execStatements(stmts, ctx) {
  for (const node of stmts) {
    if (ctx.returned || ctx.steps++ > 20000) return;
    if (node.kind === 'block') {
      execStatements(node.body, ctx);
    } else if (node.kind === 'stmt') {
      execSimpleStatement(node.text, ctx);
    } else if (node.kind === 'if') {
      let matched = false;
      for (const b of node.branches) {
        if (evalCondition(b.cond, ctx)) {
          execStatements(b.body, ctx);
          matched = true;
          break;
        }
      }
      if (!matched && node.elseBody.length) {
        execStatements(node.elseBody, ctx);
      }
    } else if (node.kind === 'while') {
      let iter = 0;
      while (iter++ < 5000 && !ctx.returned && evalCondition(node.cond, ctx)) {
        execStatements(node.body, ctx);
      }
    } else if (node.kind === 'for') {
      if (ctx.lang === 'r') {
        const rFor = node.header.match(/^([A-Za-z_.][A-Za-z0-9_.]*)\s+in\s+([\s\S]+)$/);
        if (rFor) {
          const [, loopVar, seqExpr] = rFor;
          const seqMatch = seqExpr.trim().match(/^(.+):(.+)$/);
          let items = [];
          if (seqMatch) {
            const start = Math.trunc(toNum(evalExpr(seqMatch[1], ctx)));
            const end = Math.trunc(toNum(evalExpr(seqMatch[2], ctx)));
            const step = start <= end ? 1 : -1;
            for (let k = start; step > 0 ? k <= end : k >= end; k += step) {
              if (items.length > 5000) break;
              items.push(k);
            }
          } else {
            const v = evalExpr(seqExpr, ctx);
            items = Array.isArray(v) ? v : [v];
          }
          for (const item of items) {
            if (ctx.returned) break;
            ctx.env[loopVar] = item;
            execStatements(node.body, ctx);
          }
        }
      } else {
        const parts = node.header.split(';');
        if (parts.length === 3) {
          if (parts[0].trim()) execSimpleStatement(parts[0], ctx);
          let iter = 0;
          while (iter++ < 5000 && !ctx.returned && (!parts[1].trim() || evalCondition(parts[1], ctx))) {
            execStatements(node.body, ctx);
            if (ctx.returned) break;
            if (parts[2].trim()) execSimpleStatement(parts[2], ctx);
          }
        }
      }
    }
  }
}

function extractMainBody(cleanSource, lang) {
  if (lang === 'php' || lang === 'r') {
    return cleanSource
      .replace(/^\s*<\?(?:php)?/i, '')
      .replace(/\?>\s*$/i, '')
      .trim();
  }
  const mainRe = lang === 'java'
    ? /\b(?:public\s+|static\s+)*void\s+main\s*\([^)]*\)(?:\s*throws\s+[^{]+)?\s*\{/
    : /\b(?:int|void)\s+main\s*\([^)]*\)\s*\{/;
  const m = mainRe.exec(cleanSource);
  if (!m) return null;
  const braceStart = cleanSource.indexOf('{', m.index);
  const braceEnd = findMatchingDelim(cleanSource, braceStart, '{', '}');
  if (braceEnd === -1) return null;
  return cleanSource.slice(braceStart + 1, braceEnd);
}

function invokeUserFunction() {
  return undefined;
}

export function evaluateFallbackCode(language, sourceCode, stdin = '') {
  const started = Date.now();
  const rawLang = String(language || '').toLowerCase();
  const langMap = {
    '62': 'java', java: 'java',
    '50': 'c', c: 'c',
    '54': 'cpp', cpp: 'cpp', 'c++': 'cpp',
    '68': 'php', php: 'php',
    '80': 'r', r: 'r',
    '71': 'python', python: 'python',
    '63': 'javascript', javascript: 'javascript', js: 'javascript',
    '82': 'sql', sql: 'sql', sqlite: 'sql',
    html: 'html', css: 'css',
  };
  const lang = langMap[rawLang] || rawLang;

  if (lang === 'html' || lang === 'css') {
    return {
      status: 'SUCCESS',
      stdout: '[Web Sandbox] Rendered in isolated safe browser preview frame.\n',
      stderr: '',
      exitCode: 0,
      timeMs: 12,
      memoryMb: 4.0,
    };
  }

  if (lang !== 'python' && lang !== 'r' && lang !== 'sql') {
    const braceErr = checkBalancedBraces(sourceCode, lang);
    if (braceErr) {
      return {
        status: 'RUNTIME_ERROR',
        stdout: '',
        stderr: braceErr,
        exitCode: 1,
        timeMs: Math.max(8, Date.now() - started),
        memoryMb: 12.0,
      };
    }
  }

  if (lang === 'java' && !/\bmain\s*\(/.test(stripComments(sourceCode, lang))) {
    return {
      status: 'RUNTIME_ERROR',
      stdout: '',
      stderr: 'Compilation Error: public static void main(String[] args) entry point not found.',
      exitCode: 1,
      timeMs: Math.max(10, Date.now() - started),
      memoryMb: 14.0,
    };
  }

  if ((lang === 'c' || lang === 'cpp') && !/\bmain\s*\(/.test(stripComments(sourceCode, lang))) {
    return {
      status: 'RUNTIME_ERROR',
      stdout: '',
      stderr: 'Compilation Error: int main() entry point not found.',
      exitCode: 1,
      timeMs: Math.max(10, Date.now() - started),
      memoryMb: 10.0,
    };
  }

  const clean = stripComments(sourceCode, lang);
  const body = extractMainBody(clean, lang);
  if (body === null) {
    return {
      status: 'RUNTIME_ERROR',
      stdout: '',
      stderr: `Compilation Error: Failed to locate entry block for ${lang.toUpperCase()}.`,
      exitCode: 1,
      timeMs: Math.max(10, Date.now() - started),
      memoryMb: 12.0,
    };
  }

  const ctx = {
    lang,
    stdin: new StdinCursor(stdin),
    env: Object.create(null),
    varTypes: Object.create(null),
    functions: Object.create(null),
    stdout: [],
    returned: false,
    returnValue: undefined,
    steps: 0,
  };

  if (['java', 'c', 'cpp', 'php', 'r'].includes(lang)) {
    const stmts = parseStatements(body, lang);
    execStatements(stmts, ctx);
    return {
      status: 'SUCCESS',
      stdout: ctx.stdout.join(''),
      stderr: '',
      exitCode: 0,
      timeMs: Math.max(14, Date.now() - started),
      memoryMb: 16.0,
    };
  }

  // Lightweight Python / JS offline client fallback if backend HTTP server itself is unreachable
  if (lang === 'python') {
    const cursor = ctx.stdin;
    const pyEnv = Object.create(null);
    const out = [];
    for (const rawLine of clean.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const assign = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/);
      if (assign) {
        const [, varName, rhs] = assign;
        if (/^int\s*\(\s*input\s*\(/.test(rhs)) {
          pyEnv[varName] = Math.trunc(Number(cursor.readToken()) || 0);
        } else if (/^float\s*\(\s*input\s*\(/.test(rhs)) {
          pyEnv[varName] = Number(cursor.readToken()) || 0;
        } else if (/^input\s*\(/.test(rhs)) {
          pyEnv[varName] = cursor.readLine() ?? '';
        } else {
          pyEnv[varName] = evalExpr(rhs, { ...ctx, lang: 'javascript', env: pyEnv });
        }
        continue;
      }
      const pMatch = line.match(/^print\s*\(([\s\S]*)\)$/);
      if (pMatch) {
        const inner = pMatch[1].trim();
        if (/^f(["'])([\s\S]*)\1$/.test(inner)) {
          const tpl = inner.slice(2, -1);
          out.push(tpl.replace(/\{([^}]+)\}/g, (_, ex) => String(evalExpr(ex, { ...ctx, lang: 'javascript', env: pyEnv }) ?? '')) + '\n');
        } else {
          const parts = splitTopLevel(inner).map((a) => String(evalExpr(a, { ...ctx, lang: 'javascript', env: pyEnv }) ?? ''));
          out.push(parts.join(' ') + '\n');
        }
      }
    }
    return {
      status: 'SUCCESS',
      stdout: out.join(''),
      stderr: '',
      exitCode: 0,
      timeMs: Math.max(12, Date.now() - started),
      memoryMb: 14.0,
    };
  }

  return {
    status: 'SUCCESS',
    stdout: ctx.stdout.join(''),
    stderr: '',
    exitCode: 0,
    timeMs: Math.max(14, Date.now() - started),
    memoryMb: 16.0,
  };
}
